import {
  Fragment,
  useEffect,
  useRef,
  type CSSProperties,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { GripHorizontal, GripVertical, Pencil, Plus, X } from 'lucide-react';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { EmptyState } from '@/shared/ui/empty/EmptyState';

import type { QuestionCreateItem } from '@/entities/recruitment/model/dto';
import type { QuestionsState } from '@/entities/recruitment/model/useQuestions';
import type { RecruitmentsState } from '@/entities/recruitment/model/useRecruitments';
import {
  QUESTION_TYPES,
  type Question,
  type QuestionCategory,
  type QuestionType,
  type Recruitment,
} from '@/entities/recruitment/model/types';
import { alertApiError } from '@/shared/lib/alertApiError';
import { CreateButton } from '@/shared/ui/CreateButton';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { FormField } from '@/shared/ui/field/FormField';
import { CARD_TAG, EDIT_BADGE, EDIT_SELECT_BUTTON, FIELD_INPUT } from '@/shared/ui/systemStyles';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { ROW_CLASS, TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';

import {
  categoryLabelOf,
  CATEGORY_ORDER,
  nextOrderNum,
  reorderQuestionChanges,
} from '../model/recruitmentView';
import { finishOnEnter } from './finishOnEnter';
import { dropIndexOf, useDragReorder } from '../model/useDragReorder';
import { RecruitingDialog } from './RecruitingDialog';

const TYPE_LABEL: Record<QuestionType, string> = {
  TEXT: '글 작성형',
  TABLE: '표 형식',
};
const REQUIRED_OPTIONS = [
  { value: 'REQUIRED', label: '필수' },
  { value: 'OPTIONAL', label: '선택' },
] as const;
const MULTIPLE_OPTIONS = [
  { value: 'SINGLE', label: '단일 선택' },
  { value: 'MULTIPLE', label: '복수 선택' },
] as const;
/** 백엔드 application_question.label 열 길이. */
const LABEL_MAX_LENGTH = 20;

/** 목록 맨 아래에 칸을 하나 더하는 가로로 긴 "+" 버튼. FAQ 편집 화면의 카테고리별 추가 칸과 같은 모양이다. */
const ADD_ROW_BTN =
  'flex h-7 w-full cursor-pointer items-center justify-center rounded-sm bg-slate-100 text-slate-400 transition hover:bg-slate-200 hover:text-slate-600 active:scale-[0.98] motion-reduce:active:scale-100';

/** 불러오는 중·빈 목록 안내. 모집 공고·프로젝트 화면의 빈 목록 안내와 같은 상자·글씨다. */
const NOTICE_BOX = `${TABLE_BOX} py-12 text-center text-sm text-[#4b4d52]`;
/** 여러 줄 입력칸. 한 줄 입력칸(FIELD_INPUT)에 높이만 풀어 준다. */
const FIELD_TEXTAREA = `${FIELD_INPUT} h-auto resize-none py-2 leading-relaxed`;

type CategoryFilter = 'ALL' | QuestionCategory;

/** 등록·수정 창의 입력값. questionId가 null이면 새 문항이다. */
interface QuestionDraft {
  questionId: number | null;
  /** 수정 전 분류·순서 번호. 분류를 바꾸면 새 분류의 마지막 번호로 옮긴다. */
  original: { category: QuestionCategory; orderNum: number } | null;
  label: string;
  category: QuestionCategory;
  type: QuestionType;
  content: string;
  description: string;
  limitLength: string;
  multiple: boolean;
  columns: string[];
  rows: string[];
  isRequired: boolean;
}

function draftOf(question: Question): QuestionDraft {
  return {
    questionId: question.question_id,
    original: { category: question.category, orderNum: question.order_num },
    label: question.label,
    category: question.category,
    type: question.type,
    content: question.content,
    description: question.description ?? '',
    limitLength: question.type === 'TEXT' ? String(question.limit_length) : '800',
    // 표 형식이면 저장된 선택 방식을 쓰고, 아니면 표로 바꿀 때의 기본값(복수 선택)을 둔다.
    multiple: question.type === 'TABLE' ? question.metadata.multiple === true : true,
    // 표 형식이면 저장된 칸을 그대로 쓰고, 아니면 표로 바꿀 때 바로 쓸 기본 3 × 3 빈 칸을 둔다.
    columns: question.type === 'TABLE' ? [...(question.metadata.columns ?? [])] : emptyTableNames(),
    rows: question.type === 'TABLE' ? [...(question.metadata.rows ?? [])] : emptyTableNames(),
    isRequired: question.is_required,
  };
}

/** 표 구성의 기본 칸 수. 새로 표를 만들면 항목 3 × 선택지 3의 빈 칸으로 시작한다. */
const DEFAULT_TABLE_NAMES = 3;

/** 기본 칸 수만큼의 빈 칸. 빈 칸은 저장할 때 빠진다(itemOf). */
const emptyTableNames = () => Array<string>(DEFAULT_TABLE_NAMES).fill('');

const newDraft = (category: QuestionCategory): QuestionDraft => ({
  questionId: null,
  original: null,
  label: '',
  category,
  type: 'TEXT',
  content: '',
  description: '',
  limitLength: '800',
  // 표 형식의 선택 방식 기본값은 복수 선택이다.
  multiple: true,
  // 표 형식의 기본 크기는 항목 3 × 선택지 3이다.
  columns: emptyTableNames(),
  rows: emptyTableNames(),
  isRequired: true,
});

/** 칸 아래에 보일 오류 문구. 칸 이름이 바로 위에 있어 문구에는 칸 이름을 넣지 않는다. */
type QuestionErrors = Partial<
  Record<'label' | 'content' | 'limitLength' | 'rows' | 'columns', string>
>;

/** 오류가 났을 때 포커스를 옮길 칸. 화면 위에서 아래 순서이고, 앞쪽 선택자부터 찾는다: 표는 첫 칸, 칸이 하나도 없으면 추가 버튼. */
const QUESTION_FIELD_SELECTORS: [keyof QuestionErrors, string[]][] = [
  ['label', ['#question-label']],
  ['content', ['#question-content']],
  ['limitLength', ['#question-limit']],
  ['rows', ['#question-row-0', 'button[aria-label="항목 추가"]']],
  ['columns', ['#question-column-0', 'button[aria-label="선택지 추가"]']],
];

/**
 * 입력값을 검사한다. 필수 칸은 백엔드 요청 검사(QuestionItemRequest)를 따른다:
 * label·content는 @NotBlank, 글자 수 제한은 TEXT일 때, 행·열(metadata)은 TABLE일 때 필수다.
 * 공식 사이트 지원서(table-question)는 행마다 한 줄을 그려 열 중에서 고르게 하므로, 행과 열이 모두 하나 이상 있어야 한다.
 * 라벨·순서 번호 중복은 서버가 막는다.
 */
function draftErrors(draft: QuestionDraft): QuestionErrors {
  const errors: QuestionErrors = {};
  if (!draft.label.trim()) errors.label = '라벨을 입력해 주세요.';
  if (!draft.content.trim()) errors.content = '내용을 입력해 주세요.';
  if (draft.type === 'TEXT') {
    const limit = draft.limitLength.trim();
    if (!limit) errors.limitLength = '글자 수를 입력해 주세요.';
    else if (!/^\d+$/.test(limit)) errors.limitLength = '숫자만 입력해 주세요.';
    else if (Number(limit) === 0) errors.limitLength = '1 이상으로 입력해 주세요.';
  } else {
    const noRows = draft.rows.every((row) => !row.trim());
    const noColumns = draft.columns.every((column) => !column.trim());
    // 표 하나에 오류 줄이 하나라, 둘 다 비었으면 한 문구로 알린다.
    if (noRows && noColumns) {
      errors.rows = '항목과 선택지를 하나 이상 입력해 주세요.';
      errors.columns = errors.rows;
    } else if (noRows) errors.rows = '항목을 하나 이상 입력해 주세요.';
    else if (noColumns) errors.columns = '선택지를 하나 이상 입력해 주세요.';
  }
  return errors;
}

/** 입력값을 서버로 보낼 문항 값으로 바꾼다. 유형에 맞는 값만 채운다. */
function itemOf(draft: QuestionDraft, orderNum: number): QuestionCreateItem {
  const description = draft.description.trim();
  return {
    label: draft.label.trim(),
    category: draft.category,
    type: draft.type,
    content: draft.content.trim(),
    ...(description ? { description } : {}),
    ...(draft.type === 'TEXT'
      ? { limit_length: Number(draft.limitLength.trim()) }
      : {
          metadata: {
            multiple: draft.multiple,
            columns: draft.columns.map((column) => column.trim()).filter(Boolean),
            rows: draft.rows.map((row) => row.trim()).filter(Boolean),
          },
        }),
    order_num: orderNum,
    is_required: draft.isRequired,
  };
}

const inputClass = (error: string | undefined) =>
  `${FIELD_INPUT} ${error ? 'border-red-600!' : ''}`;

/**
 * 두 값 중 하나를 고르는 칸. 입력칸·드롭다운과 같은 높이·테두리로 두어 한 줄에 나란히 놓는다.
 * 출결 화면의 묶음 토글(SegmentedToggle)과 같은 방식으로 고른 값을 aria-pressed로 알린다.
 */
function ChoiceField<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex h-10 w-full rounded-sm border border-slate-200 bg-slate-50 p-0.5"
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(option.value)}
            className={`flex-1 cursor-pointer rounded-[3px] text-sm whitespace-nowrap transition-colors ${
              isSelected
                ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 표 구성 편집기의 높이(고정): 선택지 줄 + 항목 4줄(줄마다 최소 h-14, 카드 미리보기 표의 줄 높이 49px와 같다)과 줄 사이 선(1px), 위아래 테두리(1px).
 * 항목 수와 상관없이 표 크기는 그대로다. 4줄보다 적으면 줄이 나눠 가지며 높아지고, 많으면 표 안에서 세로로 스크롤한다.
 * 그래서 항목을 더해도 창이 커지지 않고, "+"도 움직이지 않는다.
 */
/**
 * 표 구성 칸(열)의 최소 너비. 가운데 "선택지 입력"·"항목 입력"(약 64px)과 양옆의 손잡이(왼쪽)·×(오른쪽, 약 19px)가
 * 겹치지 않을 만큼 둔다. 칸이 이보다 좁아질 만큼 선택지가 많으면 표 안에서 가로로 스크롤한다.
 */
const TABLE_COLUMN_MIN = '8rem';

const TABLE_HEIGHT = 'calc(5 * 14 * var(--spacing) + 6px)';

/** ○(단일 선택)·□(복수 선택) 표시. 카드 미리보기와 수정 창 표 구성에서 같이 쓴다. 누를 수 없는 모양만이다. */
function ChoiceMark({ isMultiple }: { isMultiple: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-3.5 border border-slate-300 bg-white align-middle ${isMultiple ? 'rounded-[3px]' : 'rounded-full'}`}
    />
  );
}

/** 열·행 고르기·옮기기 손잡이의 id. 키보드로 옮기거나 지운 뒤 같은 자리 손잡이로 포커스를 돌릴 때 찾는다. */
const handleId = (kind: TableAxis, index: number) => `question-${kind}-handle-${index}`;

type TableAxis = 'column' | 'row';

/** 누르기와 끌기를 가르는 최소 이동 거리(px). */
const DRAG_THRESHOLD = 4;

/**
 * 표 편집기의 이름 칸. 카드 미리보기 표와 같은 모양으로, 선택지(머리 줄)는 회색 바탕, 항목은 흰 바탕이고 글자는 가운데 굵게 둔다.
 * 칸 전체가 입력칸이고, 마우스를 올리거나 포커스가 있을 때 오른쪽에 ×가 떠서 그 줄·칸을 지운다.
 * handle 자리에는 열·행 손잡이를 둔다. 고른 열·행(isSelected)은 바탕을 한 단계 진하게 칠한다.
 */
/** 수정 창의 표 구성 오류 문구 id. 표의 열·행 입력칸이 오류일 때 이 문구를 가리킨다. */
const TABLE_ERROR_ID = 'question-table-error';

function TableNameInput({
  id,
  name,
  label,
  placeholder,
  isHead = false,
  isSelected = false,
  hasError,
  errorId,
  handle,
  style,
  className = '',
  onChange,
  onRemove,
}: {
  id: string;
  name: string;
  label: string;
  placeholder: string;
  isHead?: boolean;
  isSelected?: boolean;
  hasError: boolean;
  /** 표 구성 오류 문구의 id. 오류일 때 입력칸과 잇는다. */
  errorId: string;
  handle: ReactNode;
  /** 손잡이로 끄는 동안의 위치(transform)와 움직임(transition). */
  style?: CSSProperties;
  className?: string;
  onChange: (name: string) => void;
  onRemove: () => void;
}) {
  const background = isHead
    ? isSelected
      ? 'bg-slate-200'
      : 'bg-slate-100'
    : isSelected
      ? 'bg-slate-50'
      : 'bg-white';
  return (
    <div
      // 테두리는 글자를 고치는 동안(입력칸 포커스)과 오류일 때만 그린다. 손잡이·×에 포커스가 있을 때는 그리지 않는다.
      // 포커스 테두리는 다른 입력칸과 같은 1px slate-400이다(src/app/styles/index.css, docs/05-design-system.md 6-5절).
      // 포커스·오류 테두리는 칸 가장자리가 아니라 칸 안쪽에 둥근 상자(after, rounded-sm)로 그린다.
      // 칸 가장자리에 그리면 표 상자 모서리(rounded-md) 칸에서 각진 테두리가 둥근 모서리와 어긋나 보인다.
      style={style}
      className={`group/name relative min-h-14 min-w-0 outline outline-slate-200 ${className} after:pointer-events-none after:absolute after:inset-1 after:rounded-sm after:transition-shadow after:content-[''] has-[input:focus]:after:shadow-[inset_0_0_0_1px_var(--color-slate-400)] ${background} ${
        hasError ? 'after:shadow-[inset_0_0_0_1px_var(--color-red-500)]' : ''
      }`}
    >
      <input
        id={id}
        value={name}
        onChange={(event) => onChange(event.target.value)}
        // Enter를 누르면 입력을 끝낸다(한글 조합 중이면 조합이 끝난 뒤).
        {...finishOnEnter}
        aria-label={label}
        aria-invalid={hasError}
        aria-describedby={hasError ? errorId : undefined}
        placeholder={placeholder}
        // 좌우 여백은 좁게(8.75px) 둔다. 칸 최소 너비(TABLE_COLUMN_MIN, 112px)에서는 "선택지 입력"(약 64px) 양옆에
        // 손잡이·× 자리가 남아, 마우스를 올려도 글자와 겹치지 않는다. ×·손잡이 자리를 비워 두면 칸이 좁을 때 "선택지 입력"이 잘린다.
        // ×와 손잡이는 마우스를 올렸을 때만 떠서 글자 위에 겹치고, 글자를 고치는 동안에는 감춘다.
        // 칸을 눌러 커서가 보이면 입력 안내("항목 입력" 등)는 감춘다. 가운데 커서와 안내 글자가 겹쳐 보이지 않게 한다.
        className="size-full bg-transparent px-2.5 text-center text-sm font-semibold text-[#4b4d52] outline-none placeholder:font-normal placeholder:text-slate-400 focus:placeholder:text-transparent"
      />
      {handle}
      <button
        type="button"
        onClick={(event) => {
          // 누른 뒤 포커스를 놓아, 지운 자리에 들어온 칸에 ×가 남아 보이지 않게 한다.
          event.currentTarget.blur();
          onRemove();
        }}
        aria-label={`${label} 삭제`}
        // "+"와 같은 모양(14px 가는 선, 연한 회색 → 마우스를 올리면 진한 회색)으로, 칸 오른쪽 끝에서 띄워 둔다.
        // 칸에 마우스를 올렸을 때와 키보드로 ×에 왔을 때만 보이고, 글자를 고치는 동안(입력칸 포커스)에는 감춘다.
        // 칸 경계에서 × 모양까지의 거리(약 7px)를 손잡이 점(top-0.5·left-0.5)과 같게 맞춘다.
        className="absolute top-1/2 right-0.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-slate-400 opacity-0 transition hover:text-slate-600 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-slate-600 group-hover/name:opacity-100 group-has-[input:focus]/name:hidden"
      >
        <X size={14} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * 열·행 손잡이. 선택지 칸은 위 가운데, 항목 칸은 왼쪽 가운데에 둔다. 카드 손잡이처럼 바탕·테두리 없이 14px 점 아이콘만 두고, 마우스를 올리면(slate-600) 고르거나 키보드로 오면(slate-700) 진해진다. 칸에 마우스를 올리거나 고른 동안 보인다.
 * 끌면 그 열·행을 옮기고, 누르면 고른다. 고른 채 Delete·Backspace로 지우고, 화살표 키로 한 칸씩 옮긴다.
 */
function TableHandle({
  kind,
  index,
  label,
  isSelected,
  onPointerDown,
  onKeyDown,
  onBlur,
}: {
  kind: TableAxis;
  index: number;
  label: string;
  isSelected: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onBlur: () => void;
}) {
  const isColumn = kind === 'column';
  return (
    <span
      // 글자를 고치는 동안(입력칸 포커스)에는 ×처럼 감춘다.
      className={`absolute z-10 group-has-[input:focus]/name:hidden ${isColumn ? 'top-0.5 left-1/2 -translate-x-1/2' : 'top-1/2 left-0.5 -translate-y-1/2'}`}
    >
      <button
        id={handleId(kind, index)}
        type="button"
        aria-label={`${label} 고르기, 옮기기`}
        aria-pressed={isSelected}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className={`flex cursor-grab touch-none items-center justify-center outline-none transition ${
          isColumn ? 'h-4 w-8' : 'h-8 w-4'
        } ${
          isSelected
            ? 'text-slate-700 opacity-100'
            : 'text-slate-400 opacity-0 group-hover/name:opacity-100 hover:text-slate-600 focus-visible:text-slate-700 focus-visible:opacity-100'
        }`}
      >
        {isColumn ? (
          <GripHorizontal size={14} strokeWidth={2} aria-hidden="true" />
        ) : (
          <GripVertical size={14} strokeWidth={2} aria-hidden="true" />
        )}
      </button>
    </span>
  );
}

/**
 * 표 형식 문항의 항목(행)·선택지(열)를 표 하나에서 고친다. 공식 사이트 지원서(table-question)와 같게
 * 위 줄 칸이 선택지, 왼쪽 칸이 항목이고, 가운데에는 지원자가 고를 ○(단일 선택)·□(복수 선택)를 그린다.
 * 모양은 카드 미리보기 표(공용 표 스타일: TABLE_BOX·TH_CLASS·TD_CLASS)와 같다. 칸 사이 선은 칸마다 1px 바깥 선(outline)을 두르고
 * 칸 사이를 1px 띄워(gap-px) 두 칸의 선이 겹쳐 한 줄이 되게 그린다. 표 바탕은 흰색이라, 끌어서 옮기는 칸은
 * 제 선을 가진 채 따로 움직이고 비운 자리는 흰 바탕으로 남는다.
 * 노션 표처럼 동작한다:
 *   · 선택지 오른쪽과 항목 아래의 "+"는 표에 마우스를 올리거나 표 안에 포커스가 있을 때만 보이고, 누르면 칸 하나를 더한다.
 *   · 열·행 손잡이를 끌어 순서를 바꾸고, 눌러 고른 뒤 Delete로 지운다.
 * 선택지가 많으면 표만 가로로, 항목이 4줄을 넘으면 표만 세로로 스크롤한다.
 */
function TableEditor({
  rows,
  columns,
  isMultiple,
  rowsError,
  columnsError,
  onChangeRows,
  onChangeColumns,
}: {
  rows: string[];
  columns: string[];
  isMultiple: boolean;
  rowsError?: string;
  columnsError?: string;
  onChangeRows: (rows: string[]) => void;
  onChangeColumns: (columns: string[]) => void;
}) {
  const replace = (names: string[], index: number, name: string) =>
    names.map((item, i) => (i === index ? name : item));
  /**
   * 칸을 지운다. 표 크기는 그대로이고, 남은 칸이 그 자리를 나눠 가지며 넓어진다(높아진다).
   * 마지막 하나는 지우지 않고 비운다. 선택지가 0개가 되면 표의 열 틀(grid-template-columns)이 깨지고,
   * 다시 넣을 빈 칸도 사라지기 때문이다.
   */
  const remove = (names: string[], index: number) =>
    names.length === 1 ? [''] : names.filter((_, i) => i !== index);
  const move = (names: string[], from: number, to: number) => {
    const next = [...names];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
  };
  const namesOf = (kind: TableAxis) => (kind === 'column' ? columns : rows);
  const changeOf = (kind: TableAxis) => (kind === 'column' ? onChangeColumns : onChangeRows);

  // 끄는 동안에는 창(window)에서 마우스 움직임을 받는다. 그때 쓰는 값은 늘 최신 화면 값이어야 하므로 ref로 넘긴다.
  const latest = useRef({ columns, rows, onChangeColumns, onChangeRows });
  latest.current = { columns, rows, onChangeColumns, onChangeRows };

  const [selected, setSelected] = useState<{ kind: TableAxis; index: number } | null>(null);
  /** 끄는 중이면 그 끌기의 정리 함수. 끄는 중에 창이 닫히면 리스너만 풀고 순서는 바꾸지 않는다. */
  const stopDragRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDragRef.current?.(), []);
  /** 손잡이로 끄는 중인 열·행. from은 처음 자리, toIndex는 놓으면 들어갈 자리, delta는 움직인 거리, step은 한 칸 크기(칸 + 선). */
  const [moveDrag, setMoveDrag] = useState<{
    kind: TableAxis;
    from: number;
    toIndex: number;
    delta: number;
    step: number;
  } | null>(null);
  const isSelected = (kind: TableAxis, index: number) =>
    selected?.kind === kind && selected.index === index;

  const scrollRef = useRef<HTMLDivElement>(null);
  const addRowRef = useRef<HTMLButtonElement>(null);
  /** 새 칸이 보이게 표를 끝까지 스크롤하고, "+"가 창 본문 아래에 걸쳐 잘려 있었다면 다 보이게 본문을 올린다. */
  const revealEnd = (kind: TableAxis) => {
    const box = scrollRef.current;
    if (box && kind === 'column') box.scrollLeft = box.scrollWidth;
    if (box && kind === 'row') box.scrollTop = box.scrollHeight;
    const button = addRowRef.current;
    // 창 본문: 공용 팝업 틀(Dialog)이 바닥글이 있을 때 본문만 스크롤하게 둔 상자.
    const body = button?.closest<HTMLElement>('[data-dialog-body]');
    if (kind === 'row' && button && body) {
      const hidden = button.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom;
      if (hidden > 0) body.scrollTop += hidden + 4;
    }
  };
  /** 칸 하나를 더한다. 새 칸에 포커스(커서)는 주지 않고, 새 칸이 보이게 표만 스크롤한다. */
  const addOne = (kind: TableAxis) => {
    const names = namesOf(kind);
    changeOf(kind)([...names, '']);
    requestAnimationFrame(() => revealEnd(kind));
  };

  /** 끄는 동안 글자가 잡히지 않게 하고 마우스 모양을 바꾼다. 끝나면 되돌린다. */
  const lockPage = (cursor: string) => {
    const { style } = document.body;
    const previous = { cursor: style.cursor, userSelect: style.userSelect };
    style.cursor = cursor;
    style.userSelect = 'none';
    return () => {
      style.cursor = previous.cursor;
      style.userSelect = previous.userSelect;
    };
  };

  /** 손잡이 칸(열이면 선택지 칸, 행이면 항목 칸)의 화면 위치. 끄는 위치가 몇 번째 칸 위인지 잴 때 쓴다. */
  const cellRects = (kind: TableAxis) =>
    (kind === 'column' ? latest.current.columns : latest.current.rows).map((_, i) =>
      document.getElementById(`question-${kind}-${i}`)?.parentElement?.getBoundingClientRect(),
    );
  const focusHandle = (kind: TableAxis, index: number) =>
    requestAnimationFrame(() => document.getElementById(handleId(kind, index))?.focus());

  /**
   * 손잡이를 누르거나 끈다. 조금만 움직이고 놓으면 그 열·행을 고른다.
   * 끌기는 카드 목록의 순서 바꾸기(공용 useDragReorder)와 같게 동작한다: 끄는 열·행은 마우스를 따라 움직이고,
   * 지나간 열·행은 그 너비(높이)만큼 반대로 비켜나며, 놓을 때 순서를 바꾼다. 자리를 바꾸는 기준도 같다(dropIndexOf).
   * 위치는 표 상자 안쪽 좌표(스크롤 포함)로 재서, 끄는 중에 표 끝에서 스크롤해도 어긋나지 않는다.
   */
  const startMoveDrag = (
    kind: TableAxis,
    index: number,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    const box = scrollRef.current;
    // 이미 끄는 중이면(두 손가락 등) 새 끌기를 시작하지 않는다. 정리 함수(stopDragRef)는 하나만 들고 있다.
    if (event.button !== 0 || !box || stopDragRef.current) return;
    const isColumn = kind === 'column';
    const boxRect = box.getBoundingClientRect();
    /** 화면 좌표를 표 상자 안쪽 좌표(스크롤 포함)로 바꾼다. */
    const toContent = (client: number) =>
      isColumn ? client - boxRect.left + box.scrollLeft : client - boxRect.top + box.scrollTop;
    const cells = cellRects(kind).map((rect) => ({
      top: toContent(isColumn ? (rect?.left ?? 0) : (rect?.top ?? 0)),
      height: isColumn ? (rect?.width ?? 0) : (rect?.height ?? 0),
    }));
    const origin = cells[index];
    const first = cells[0];
    const last = cells[cells.length - 1];
    if (!origin || !first || !last) return;
    const second = cells[1];
    const gap = second ? second.top - (first.top + first.height) : 1;
    const rest = cells.filter((_, i) => i !== index);
    const minDelta = first.top - origin.top;
    const maxDelta = last.top + last.height - (origin.top + origin.height);
    const startX = event.clientX;
    const startY = event.clientY;
    const startPoint = toContent(isColumn ? event.clientX : event.clientY);
    let toIndex = index;
    let moved = false;
    let unlock: (() => void) | null = null;
    const handleMove = (moveEvent: PointerEvent) => {
      if (
        !moved &&
        Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < DRAG_THRESHOLD
      ) {
        return;
      }
      if (!moved) {
        moved = true;
        unlock = lockPage('grabbing');
        setSelected({ kind, index });
      }
      const client = isColumn ? moveEvent.clientX : moveEvent.clientY;
      // 표 끝에 가까우면 그쪽으로 스크롤한다. 위쪽은 붙어 있는 선택지 줄(약 49px) 아래에서부터 잰다.
      if (isColumn) {
        if (client > boxRect.right - 24) box.scrollLeft += 12;
        else if (client < boxRect.left + 24) box.scrollLeft -= 12;
      } else if (client > boxRect.bottom - 24) box.scrollTop += 12;
      else if (client < boxRect.top + 49 + 24) box.scrollTop -= 12;
      const delta = Math.min(Math.max(toContent(client) - startPoint, minDelta), maxDelta);
      const top = origin.top + delta;
      toIndex = dropIndexOf(rest, index, top, top + origin.height);
      setMoveDrag({ kind, from: index, toIndex, delta, step: origin.height + gap });
    };
    /** 리스너와 페이지 잠금을 푼다. 놓지 않고 끝난 경우(취소·창 닫힘)는 이것만 하고 순서는 그대로 둔다. */
    const stop = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      unlock?.();
      stopDragRef.current = null;
    };
    const handleCancel = () => {
      stop();
      setMoveDrag(null);
    };
    const handleUp = () => {
      stop();
      if (moved && toIndex !== index) {
        const names = isColumn ? latest.current.columns : latest.current.rows;
        const next = move(names, index, toIndex);
        if (isColumn) latest.current.onChangeColumns(next);
        else latest.current.onChangeRows(next);
      }
      setMoveDrag(null);
      if (moved) {
        // 끌어서 옮긴 뒤에는 강조를 바로 푼다. 손잡이 포커스도 놓아, 옮긴 자리 손잡이가 진하게 남지 않게 한다.
        setSelected(null);
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        return;
      }
      // 끌지 않고 누르기만 했으면 그 열·행을 고른다(Delete로 지울 수 있게).
      focusHandle(kind, index);
      requestAnimationFrame(() => setSelected({ kind, index }));
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    stopDragRef.current = stop;
  };

  /**
   * 끄는 동안 칸 위치. 끄는 열·행의 칸은 마우스를 따라 옮기고(다른 칸 위에 보이게 z-index를 올린다),
   * 지나간 열·행의 칸은 한 칸(step)만큼 반대로 비켜 둔다. 카드 목록(useDragReorder의 itemStyle)과 같은 규칙이다.
   */
  const shiftOf = (kind: TableAxis, index: number): CSSProperties | undefined => {
    const drag = moveDrag;
    if (!drag || drag.kind !== kind) return undefined;
    const axis = kind === 'column' ? 'X' : 'Y';
    // 선택지 줄 위로는 올라가지 않게, 끄는 칸은 붙어 있는 선택지 줄(z-20)보다 낮게 둔다.
    if (index === drag.from)
      return { transform: `translate${axis}(${drag.delta}px)`, position: 'relative', zIndex: 10 };
    const at = index > drag.from ? index - 1 : index;
    let shift = 0;
    if (drag.toIndex > drag.from && at >= drag.from && at < drag.toIndex) shift = -drag.step;
    if (drag.toIndex < drag.from && at >= drag.toIndex && at < drag.from) shift = drag.step;
    return { transform: `translate${axis}(${shift}px)` };
  };
  /** 비켜나는 칸만 부드럽게 움직이고, 끄는 칸은 마우스를 바로 따라간다. */
  const shiftClass = (kind: TableAxis, index: number) =>
    moveDrag?.kind === kind && index !== moveDrag.from
      ? 'transition-transform duration-150 ease-out motion-reduce:transition-none'
      : '';

  /** 손잡이 키보드: 화살표로 한 칸 옮기기, Delete·Backspace로 지우기, Escape로 고르기 풀기. */
  const handleKey = (
    kind: TableAxis,
    index: number,
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    // 손잡이를 누른 채 키를 누르면 무시한다. 놓을 때 누른 순간의 자리(index)로 옮기므로 그 사이에 칸이 바뀌면 안 된다.
    if (stopDragRef.current) return;
    const names = namesOf(kind);
    const backKey = kind === 'column' ? 'ArrowLeft' : 'ArrowUp';
    const forwardKey = kind === 'column' ? 'ArrowRight' : 'ArrowDown';
    if (event.key === backKey || event.key === forwardKey) {
      event.preventDefault();
      const target = index + (event.key === forwardKey ? 1 : -1);
      if (target < 0 || target >= names.length) return;
      changeOf(kind)(move(names, index, target));
      // 옮긴 자리의 손잡이로 포커스만 옮겨 이어서 옮기거나 지울 수 있게 하고, 강조는 두지 않는다.
      setSelected(null);
      focusHandle(kind, target);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      const next = remove(names, index);
      changeOf(kind)(next);
      setSelected(null);
      focusHandle(kind, Math.min(index, next.length - 1));
      return;
    }
    if (event.key === 'Escape' && isSelected(kind, index)) {
      // 고르기만 풀고, 창이 닫히지 않게 공용 팝업 틀(document의 keydown)까지 올라가지 않게 한다.
      event.stopPropagation();
      setSelected(null);
    }
  };

  const handleFor = (kind: TableAxis, index: number, label: string) => (
    <TableHandle
      kind={kind}
      index={index}
      label={label}
      isSelected={isSelected(kind, index)}
      onPointerDown={(event) => startMoveDrag(kind, index, event)}
      onKeyDown={(event) => handleKey(kind, index, event)}
      onBlur={() => setSelected(null)}
    />
  );

  const cell = 'flex min-h-14 items-center justify-center outline outline-slate-200';
  /** "+" 상자. 표에 마우스를 올리거나 표 안에 포커스가 있을 때만 보인다. */
  const addVisibility =
    'opacity-0 group-focus-within/table:opacity-100 group-hover/table:opacity-100 focus-visible:opacity-100';
  return (
    // 표에는 지금 있는 선택지·항목만 두고, 더하는 "+"는 표 밖에 연한 회색 상자로 둔다:
    // 선택지 "+"는 표 오른쪽에 표 높이만큼 좁고 길게, 항목 "+"는 표 아래에 표 너비만큼 낮고 넓게.
    <div className="group/table grid grid-cols-[minmax(0,1fr)_auto] gap-1.5">
      <div
        ref={scrollRef}
        className={`${TABLE_BOX} overflow-auto! overscroll-contain`}
        style={{ height: TABLE_HEIGHT }}
      >
        <div
          // 표 높이를 다 채우고(min-h-full), 항목 줄이 남는 높이를 똑같이 나눠 가진다(1fr). 줄마다 최소 49px(3.5rem).
          className="grid min-h-full gap-px bg-white"
          style={{
            gridTemplateRows: `auto repeat(${rows.length}, minmax(3.5rem, 1fr))`,
            gridTemplateColumns: `repeat(${columns.length + 1}, minmax(${TABLE_COLUMN_MIN}, 1fr))`,
            // 표 너비가 칸 최소 너비의 합(칸 사이 선 포함)보다 줄지 않게 한다. 넘치면 표 상자 안에서 가로로 스크롤한다.
            minWidth: `calc(${columns.length + 1} * ${TABLE_COLUMN_MIN} + ${columns.length}px)`,
          }}
        >
          {/*
            선택지 줄(표 머리)은 세로로 스크롤해도 위에 붙어 있게 한다. 표와 같은 열을 쓰도록 subgrid로 한 줄을 묶고,
            아래 1px(pb-px)을 흰 바탕으로 함께 붙여, 아래로 스크롤한 항목 칸이 머리 줄 사이로 비치지 않게 한다.
          */}
          <div className="sticky top-0 z-20 col-span-full -mb-px grid grid-cols-subgrid bg-white pb-px">
            <span
              className={`${TH_CLASS} flex h-14 items-center justify-center py-0! outline outline-slate-200`}
            >
              항목 \ 선택지
            </span>
            {columns.map((column, index) => (
              <TableNameInput
                key={`column-${index}`}
                id={`question-column-${index}`}
                name={column}
                label={`선택지 ${index + 1}`}
                placeholder="선택지 입력"
                isHead
                isSelected={isSelected('column', index)}
                hasError={Boolean(columnsError)}
                errorId={TABLE_ERROR_ID}
                handle={handleFor('column', index, `선택지 ${index + 1}`)}
                style={shiftOf('column', index)}
                className={shiftClass('column', index)}
                onChange={(name) => onChangeColumns(replace(columns, index, name))}
                onRemove={() => onChangeColumns(remove(columns, index))}
              />
            ))}
          </div>
          {rows.map((row, rowIndex) => (
            <Fragment key={`row-${rowIndex}`}>
              <TableNameInput
                id={`question-row-${rowIndex}`}
                name={row}
                label={`항목 ${rowIndex + 1}`}
                placeholder="항목 입력"
                isSelected={isSelected('row', rowIndex)}
                hasError={Boolean(rowsError)}
                errorId={TABLE_ERROR_ID}
                handle={handleFor('row', rowIndex, `항목 ${rowIndex + 1}`)}
                style={shiftOf('row', rowIndex)}
                className={shiftClass('row', rowIndex)}
                onChange={(name) => onChangeRows(replace(rows, rowIndex, name))}
                onRemove={() => onChangeRows(remove(rows, rowIndex))}
              />
              {columns.map((_column, columnIndex) => (
                <span
                  key={columnIndex}
                  style={shiftOf('column', columnIndex) ?? shiftOf('row', rowIndex)}
                  className={`${cell} ${shiftClass('column', columnIndex)} ${shiftClass('row', rowIndex)} ${
                    isSelected('row', rowIndex) || isSelected('column', columnIndex)
                      ? 'bg-slate-50'
                      : 'bg-white'
                  }`}
                >
                  <ChoiceMark isMultiple={isMultiple} />
                </span>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => addOne('column')}
        aria-label="선택지 추가"
        className={`${ADD_ROW_BTN} h-auto! w-5! transition-opacity ${addVisibility}`}
      >
        <Plus size={12} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <button
        type="button"
        ref={addRowRef}
        onClick={() => addOne('row')}
        aria-label="항목 추가"
        className={`${ADD_ROW_BTN} h-5! transition-opacity ${addVisibility}`}
      >
        <Plus size={12} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * 카드 아래 답변 조건. 수정 창의 칸 이름(문항 유형, 글자 수 제한, 선택 방식)을 그대로 이름으로 두고,
 * 이름과 값을 한 쌍씩 나란히 보인다. 질문 글과 붙어 보이지 않게 구분선 아래에 둔다.
 */
function AnswerSpec({ question }: { question: Question }) {
  const specs =
    question.type === 'TEXT'
      ? [
          { name: '문항 유형', value: TYPE_LABEL.TEXT },
          { name: '글자 수 제한', value: `${question.limit_length}자` },
        ]
      : [
          { name: '문항 유형', value: TYPE_LABEL.TABLE },
          { name: '선택 방식', value: question.metadata.multiple ? '복수 선택' : '단일 선택' },
        ];
  return (
    <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-1 border-t border-slate-100 pt-3 text-sm">
      {specs.map((spec) => (
        <div key={spec.name} className="flex items-center gap-2">
          <dt className="text-slate-500">{spec.name}</dt>
          {/* 이름과 값 사이의 연한 세로줄. 쌍과 쌍 사이는 줄 없이 간격(gap-x-8)으로만 나눈다. */}
          <span aria-hidden="true" className="text-slate-300">
            |
          </span>
          <dd className="text-slate-800">{spec.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 카드 안 표 형식 미리보기. 공식 사이트 지원서처럼 항목(행)마다 선택지(열)를 고르는 표를 그린다.
 * ○(단일 선택)·□(복수 선택)는 누를 수 없는 모양만이다. 표를 눌러도 카드의 다른 곳처럼 수정 창이 열린다.
 */
function AnswerPreview({ question }: { question: Question }) {
  // 글 작성형은 그릴 모양이 빈 칸 하나뿐이라, 카드에서 문항 내용 아래 한 줄 글로 알린다.
  if (question.type === 'TEXT') return null;
  const rows = question.metadata.rows ?? [];
  const columns = question.metadata.columns ?? [];
  const isMultiple = question.metadata.multiple === true;
  // 카드에서 표는 미리보기라 문항 내용보다 눈에 덜 띄게 줄인다: 줄 높이 약 38px(위아래 py-2.5), 칸 좌우 여백 px-5.
  const compact = 'py-2.5! px-5!';
  // 칸마다 최소 너비 7rem(98px)을 둔다. 짧은 선택지("수업")도 다른 칸과 같은 너비가 되어 표가 너무 작아지지 않고,
  // 표 너비는 선택지 수에 따라 (선택지 수 + 1) × 98px부터 늘어난다. 글자가 더 길면 그 칸만 넓어진다.
  const columnWidth = 'w-28';
  return (
    // 계정·출결 표와 같은 표 모양(공용 표 스타일). 너비는 카드 폭을 채우지 않고 내용에 맞추며(w-fit),
    // 선택지가 많아 카드보다 넓어지면 표만 가로로 스크롤한다.
    <div className={`${TABLE_BOX} w-fit max-w-full`}>
      <ScrollTableBox>
        <table className="border-collapse text-sm">
          <thead>
            <tr className="divide-x divide-slate-200 border-b border-slate-200">
              <th scope="col" className={`${TH_CLASS} ${compact} ${columnWidth}`}>
                항목
              </th>
              {columns.map((name) => (
                <th key={name} scope="col" className={`${TH_CLASS} ${compact} ${columnWidth}`}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row}
                className={`${ROW_CLASS} h-auto! border-b border-slate-200 last:border-b-0`}
              >
                <th scope="row" className={`${TD_CLASS} ${compact} font-semibold`}>
                  {row}
                </th>
                {columns.map((column) => (
                  <FadeTd key={column} className={`${TD_CLASS} ${compact}`}>
                    <ChoiceMark isMultiple={isMultiple} />
                  </FadeTd>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTableBox>
    </div>
  );
}

interface QuestionsTabProps {
  /** 공고 목록의 읽기 상태. 공고가 없는 것과 읽지 못한 것을 가르는 데 쓴다. */
  recruitmentsState: Pick<RecruitmentsState, 'isLoading' | 'error' | 'reload'>;
  recruitments: Recruitment[];
  recruitmentId: number | null;
  onSelectRecruitment: (recruitmentId: number) => void;
  state: QuestionsState;
  onToast: (message: string) => void;
}

/** 지원서 문항 설정(REC-QST). 공고를 골라 분류별 문항을 추가·수정·삭제하고 순서를 바꾼다. */
export function QuestionsTab({
  recruitmentsState,
  recruitments,
  recruitmentId,
  onSelectRecruitment,
  state,
  onToast,
}: QuestionsTabProps) {
  const [filter, setFilter] = useState<CategoryFilter>('ALL');
  const [draft, setDraft] = useState<QuestionDraft | null>(null);
  const [errors, setErrors] = useState<QuestionErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  // 상태는 다음 렌더에 반영되므로, 같은 틱의 두 번째 옮기기가 앞 요청들과 섞이지 않게 바로 막는다.
  const busyRef = useRef(false);
  /**
   * 옮긴 직후 보일 순서. 서버에 차례로 저장하는 동안 카드가 제자리로 튀었다 오지 않게 한다.
   * 이 값을 만든 때의 목록(basedOn)이 그대로일 때만 쓰고, 다시 읽은 목록이 오면 서버 순서를 따른다.
   */
  const [pendingOrder, setPendingOrder] = useState<{
    basedOn: Question[] | null;
    ids: number[];
  } | null>(null);
  const isBusy = busyId !== null || state.isLoading;
  const questions = state.questions ?? [];
  const term = recruitments.find((r) => r.recruitment_id === recruitmentId)?.term ?? null;

  // 공고 이름은 모집 공고 카드 제목("28기 모집")과 같게 쓴다.
  const recruitmentOptions = recruitments.map((r) => ({
    value: String(r.recruitment_id),
    label: `${r.term}기 모집`,
  }));
  const categoryOptions = (['ALL', ...CATEGORY_ORDER] as const).map((category) => ({
    value: category,
    label: category === 'ALL' ? '전체 분류' : categoryLabelOf(category, term),
  }));
  const categorySelectOptions = CATEGORY_ORDER.map((category) => ({
    value: category,
    label: categoryLabelOf(category, term),
  }));
  const typeOptions = QUESTION_TYPES.map((type) => ({ value: type, label: TYPE_LABEL[type] }));

  const openDraft = (next: QuestionDraft) => {
    setErrors({});
    setDraft(next);
  };

  /** 입력을 바꾸면 그 칸의 오류 문구를 지운다. */
  const edit = (next: Partial<QuestionDraft>, field?: keyof QuestionErrors) => {
    if (!draft) return;
    setDraft({ ...draft, ...next });
    if (field) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSave = async () => {
    if (!draft) return;
    const found = draftErrors(draft);
    setErrors(found);
    const firstInvalid = QUESTION_FIELD_SELECTORS.find(([field]) => found[field]);
    if (firstInvalid) {
      // 틀린 칸이 있으면 요청을 보내지 않고 화면 위쪽 첫 칸으로 포커스를 옮긴다.
      for (const selector of firstInvalid[1]) {
        const target = document.querySelector<HTMLElement>(selector);
        if (target) {
          target.focus();
          break;
        }
      }
      return;
    }
    const orderNum =
      draft.original?.category === draft.category
        ? draft.original.orderNum
        : nextOrderNum(questions, draft.category);
    const item = itemOf(draft, orderNum);
    setIsSaving(true);
    try {
      if (draft.questionId === null) {
        await state.create(item);
      } else {
        // 지운 값(안내 문구, 유형에 맞지 않는 값)은 null로 보내야 서버에서도 지워진다.
        await state.update([
          {
            questionId: draft.questionId,
            request: { description: null, limit_length: null, metadata: null, ...item },
          },
        ]);
      }
    } catch (error) {
      alertApiError(error);
      return;
    } finally {
      setIsSaving(false);
    }
    setDraft(null);
    onToast(`'${item.label}' 문항을 저장했습니다.`);
  };

  /** 분류 안의 순서. 옮기는 중이면 옮긴 순서를 먼저 보인다. */
  const orderedOf = (category: QuestionCategory): Question[] => {
    const items = questions
      .filter((q) => q.category === category)
      .sort((a, b) => a.order_num - b.order_num);
    if (!pendingOrder || pendingOrder.basedOn !== state.questions) return items;
    const at = (q: Question) => pendingOrder.ids.indexOf(q.question_id);
    return items.every((q) => at(q) >= 0) ? [...items].sort((a, b) => at(a) - at(b)) : items;
  };

  /** 손잡이로 끌어 놓거나 화살표 키를 누르면 같은 분류 안에서 순서를 바꾸고 저장한다. */
  const handleReorder = async (dragId: string, toIndex: number) => {
    const question = questions.find((q) => String(q.question_id) === dragId);
    // 저장 뒤 목록을 다시 읽는 중이거나 읽기에 실패했으면, 화면 순서가 서버와 다를 수 있어 옮기지 않는다.
    // 저장이 끝난 직후 다시 읽기가 화면에 반영되기 전(isLoading이 아직 false인 렌더)은 옮긴 순서가 남아 있는 것으로 안다.
    const isAwaitingReload = pendingOrder !== null && pendingOrder.basedOn === state.questions;
    if (!question || busyRef.current || isAwaitingReload || state.isLoading || state.error) return;
    const changes = reorderQuestionChanges(questions, question.question_id, toIndex);
    if (changes.length === 0) return;
    const rest = orderedOf(question.category).filter((q) => q !== question);
    rest.splice(toIndex, 0, question);
    setPendingOrder({ basedOn: state.questions, ids: rest.map((q) => q.question_id) });
    busyRef.current = true;
    setBusyId(question.question_id);
    // 키보드로 옮기면 줄이 자리를 바꾸면서 포커스가 빠질 수 있어 손잡이에 다시 둔다.
    requestAnimationFrame(() => document.getElementById(`question-grip-${dragId}`)?.focus());
    try {
      await state.update(changes);
    } catch (error) {
      // 일부만 저장됐을 수 있으므로 옮긴 순서를 지우고, 다시 읽은(또는 마지막으로 확인한) 서버 순서를 보인다.
      setPendingOrder(null);
      alertApiError(error);
    } finally {
      busyRef.current = false;
      setBusyId(null);
      requestAnimationFrame(() => document.getElementById(`question-grip-${dragId}`)?.focus());
    }
  };
  const { draggingId, gripProps, itemStyle } = useDragReorder({
    onReorder: (id, toIndex) => void handleReorder(id, toIndex),
  });
  /** 보일 분류 묶음. 순서 번호는 분류마다 따로 매기므로 분류별로 묶어 그 안에서만 옮긴다. */
  const groups = CATEGORY_ORDER.filter((category) => filter === 'ALL' || category === filter)
    .map((category) => ({ category, items: orderedOf(category) }))
    .filter((group) => group.items.length > 0);

  /** 수정 창 바닥의 "삭제". 모집 공고 창처럼 실패하면 창을 그대로 둔다. */
  const handleDelete = async () => {
    const question = questions.find((q) => q.question_id === draft?.questionId);
    if (
      !question ||
      !window.confirm(
        `'${question.label}' 문항을 삭제할까요?\n지원자 답변이 있으면 삭제되지 않습니다.`,
      )
    ) {
      return;
    }
    setIsSaving(true);
    try {
      await state.remove(question.question_id);
    } catch (error) {
      alertApiError(error);
      return;
    } finally {
      setIsSaving(false);
    }
    setDraft(null);
    onToast(`'${question.label}' 문항을 삭제했습니다.`);
  };

  return (
    <div className="space-y-4">
      {/* 화면 제목: 모집 공고·FAQ와 같은 모양(제목 줄과 아래 선, 오른쪽 새 항목 버튼). */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text="지원서 문항" />
        </h2>
        <CreateButton
          label="문항"
          aria-label="새 문항 등록"
          onClick={() => openDraft(newDraft(filter === 'ALL' ? 'COMMON' : filter))}
          disabled={state.questions === null || isBusy}
        />
      </div>

      {/* 도구 줄: FAQ처럼 고르는 칸을 구분선 아래 오른쪽에 둔다. */}
      {recruitmentId !== null && (
        <div className="flex justify-end">
          <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
            {/* 공고는 늘 하나를 고르므로, 버튼에는 고른 공고 이름을 그대로 보인다. */}
            <FilterDropdown
              ariaLabel="문항을 설정할 모집 공고"
              title={
                recruitmentOptions.find((option) => option.value === String(recruitmentId))
                  ?.label ?? '모집 공고'
              }
              value={String(recruitmentId)}
              options={recruitmentOptions}
              onChange={(value) => onSelectRecruitment(Number(value))}
            />
            {/*
            콘텐츠 관리 필터처럼 버튼은 고른 글자만큼만 넓고, 펼친 목록이 가장 긴 분류만큼 넓어진다.
            도구 줄 오른쪽 끝이라 목록을 버튼 오른쪽 끝에 맞춰 본문 밖으로 삐져나오지 않게 한다.
          */}
            {state.questions && (
              <FilterDropdown<CategoryFilter>
                ariaLabel="분류 필터"
                title="전체 분류"
                value={filter}
                options={categoryOptions}
                onChange={setFilter}
                align="end"
              />
            )}
          </FadeScrollRow>
        </div>
      )}

      {recruitmentId === null &&
        (recruitmentsState.isLoading ? (
          <p role="status" className={NOTICE_BOX}>
            모집 공고를 불러오는 중입니다.
          </p>
        ) : recruitmentsState.error ? (
          <LoadFailureNotice
            failure={toLoadFailure(recruitmentsState.error)}
            onRetry={recruitmentsState.reload}
            title="모집 공고를 불러오지 못했습니다."
          />
        ) : (
          <p className={NOTICE_BOX}>문항을 설정하려면 모집 공고를 먼저 등록해 주세요.</p>
        ))}
      {state.error && (
        <LoadFailureNotice
          failure={toLoadFailure(state.error)}
          onRetry={state.reload}
          isRetrying={state.isLoading}
          title="문항을 불러오지 못했습니다."
        />
      )}
      {recruitmentId !== null && state.questions === null && !state.error && (
        <p role="status" className={NOTICE_BOX}>
          문항을 불러오는 중입니다.
        </p>
      )}
      {state.questions && groups.length === 0 && (
        <EmptyState variant="first" title="등록된 문항이 없습니다." />
      )}

      {groups.map(({ category, items }) => (
        <section key={category} aria-label={categoryLabelOf(category, term)} className="space-y-3">
          {/* 전체 분류에서는 분류 이름 아래에 그 분류 문항을 모은다. 분류 하나를 고르면 필터 이름으로 충분하다. */}
          {filter === 'ALL' && (
            // 분류 이름과 문항 수 사이는 카드 아래 '이름 | 값'(AnswerSpec)처럼 연한 세로줄로 나누고 간격을 둔다.
            <h3 className="flex items-center gap-2 pt-2 text-base font-semibold text-slate-900">
              {categoryLabelOf(category, term)}
              <span aria-hidden="true" className="font-normal text-slate-300">
                |
              </span>
              <span className="font-normal text-slate-500">{items.length}</span>
            </h3>
          )}
          <ol className="space-y-3">
            {items.map((question, index) => {
              const id = String(question.question_id);
              const isDragged = draggingId === id;
              return (
                <li
                  key={id}
                  data-drag-id={id}
                  style={itemStyle(id)}
                  className={`relative ${
                    isDragged
                      ? 'z-30'
                      : draggingId
                        ? 'transition-transform duration-150 ease-out motion-reduce:transition-none'
                        : ''
                  }`}
                >
                  {/* 모집 공고 카드처럼 카드 전체를 눌러 수정 창을 연다. 손잡이만 그 위(z-20)에 둔다. */}
                  <section
                    className={`group relative rounded-md border bg-white p-6 outline-offset-2 outline-slate-400 transition-colors has-[>button:focus-visible]:outline-2 ${
                      isDragged
                        ? 'border-slate-300 shadow-[0_8px_24px_rgba(15,23,42,0.12)]'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openDraft(draftOf(question))}
                      disabled={isBusy}
                      aria-label={`${question.label} 문항 수정`}
                      className="absolute inset-0 z-10 cursor-pointer rounded-md focus-visible:shadow-none! disabled:cursor-default"
                    />
                    <span aria-hidden="true" className={EDIT_BADGE}>
                      <Pencil size={14} strokeWidth={2} />
                    </span>
                    <div className="flex flex-wrap items-center gap-2 pr-5">
                      {/* FAQ 편집 화면처럼 손잡이를 끌거나, 손잡이에서 위·아래 화살표 키로 옮긴다. */}
                      {items.length > 1 && (
                        <div className="relative z-20 -my-1 -ml-3">
                          <button
                            id={`question-grip-${id}`}
                            type="button"
                            // 저장 중에 막아도(busyRef) 버튼은 끄지 않는다. 끄면 키보드로 옮기는 중에 포커스가 빠진다.
                            aria-disabled={isBusy || undefined}
                            {...gripProps(id, index, items.length)}
                            aria-label={`${question.label} 순서 바꾸기. 위·아래 화살표 키로도 옮길 수 있습니다`}
                            className={`flex h-8 w-7 touch-none items-center justify-center rounded-sm text-slate-400 transition-colors hover:text-slate-600 aria-disabled:opacity-40 ${isDragged ? 'cursor-grabbing' : 'cursor-grab'}`}
                          >
                            <GripVertical size={16} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      <h4 className="mr-1 text-lg font-bold tracking-tight text-slate-900">
                        {question.label}
                      </h4>
                      {question.is_required && <span className={CARD_TAG}>필수</span>}
                    </div>
                    <div className="mt-3 space-y-3 text-sm leading-relaxed">
                      <div className="space-y-1">
                        <p className="text-slate-800">{question.content}</p>
                        {question.description && (
                          <p className="text-slate-500">{question.description}</p>
                        )}
                      </div>
                      <AnswerPreview question={question} />
                    </div>
                    <AnswerSpec question={question} />
                  </section>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {draft && (
        <RecruitingDialog
          title={draft.questionId === null ? '새 문항 등록' : '문항 수정'}
          isSaving={isSaving}
          draft={draft}
          onClose={() => setDraft(null)}
          onSave={() => void handleSave()}
          onDelete={draft.questionId === null ? undefined : () => void handleDelete()}
          isNew={draft.questionId === null}
          width="2xl"
        >
          <div className="grid grid-cols-3 gap-x-3">
            <FormField label="분류" isRequired>
              <SelectDropdown<QuestionCategory>
                ariaLabel="분류"
                value={draft.category}
                options={categorySelectOptions}
                onChange={(category) => edit({ category })}
                buttonClassName={EDIT_SELECT_BUTTON}
              />
            </FormField>
            <FormField
              label="문항 라벨"
              isRequired
              inputId="question-label"
              error={errors.label}
              errorId="question-label-error"
            >
              <input
                id="question-label"
                value={draft.label}
                maxLength={LABEL_MAX_LENGTH}
                onChange={(event) => edit({ label: event.target.value }, 'label')}
                {...finishOnEnter}
                placeholder="라벨 입력 (예: 공통1)"
                aria-invalid={errors.label ? true : undefined}
                aria-describedby={errors.label ? 'question-label-error' : undefined}
                className={inputClass(errors.label)}
              />
            </FormField>
            {/* 다른 칸처럼 칸 이름을 붙여, 체크박스 하나만 창 아래에 떨어져 있지 않게 한다. */}
            <FormField label="응답" isRequired>
              <ChoiceField
                label="응답"
                options={REQUIRED_OPTIONS}
                value={draft.isRequired ? 'REQUIRED' : 'OPTIONAL'}
                onChange={(value) => edit({ isRequired: value === 'REQUIRED' })}
              />
            </FormField>
          </div>
          <FormField
            label="문항 내용"
            isRequired
            inputId="question-content"
            error={errors.content}
            errorId="question-content-error"
          >
            <textarea
              id="question-content"
              rows={2}
              value={draft.content}
              onChange={(event) => edit({ content: event.target.value }, 'content')}
              placeholder="질문 입력"
              aria-invalid={errors.content ? true : undefined}
              aria-describedby={errors.content ? 'question-content-error' : undefined}
              className={`${FIELD_TEXTAREA} ${errors.content ? 'border-red-600!' : ''}`}
            />
          </FormField>
          <FormField label="상세 설명" inputId="question-description">
            <input
              id="question-description"
              value={draft.description}
              onChange={(event) => edit({ description: event.target.value })}
              {...finishOnEnter}
              placeholder="설명 입력"
              className={FIELD_INPUT}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-x-3">
            <FormField label="문항 유형" isRequired>
              <SelectDropdown<QuestionType>
                ariaLabel="문항 유형"
                value={draft.type}
                options={typeOptions}
                onChange={(type) => edit({ type }, type === 'TEXT' ? 'columns' : 'limitLength')}
                buttonClassName={EDIT_SELECT_BUTTON}
              />
            </FormField>
            {draft.type === 'TEXT' ? (
              <FormField
                label="글자 수 제한"
                isRequired
                inputId="question-limit"
                error={errors.limitLength}
                errorId="question-limit-error"
              >
                <input
                  id="question-limit"
                  // 모집 기수 칸처럼 위아래 화살표 없는 글자 입력칸을 쓴다(검사는 draftErrors).
                  type="text"
                  inputMode="numeric"
                  value={draft.limitLength}
                  onChange={(event) => edit({ limitLength: event.target.value }, 'limitLength')}
                  {...finishOnEnter}
                  placeholder="글자 수 입력"
                  aria-invalid={errors.limitLength ? true : undefined}
                  aria-describedby={errors.limitLength ? 'question-limit-error' : undefined}
                  className={inputClass(errors.limitLength)}
                />
              </FormField>
            ) : (
              <FormField label="선택 방식">
                <ChoiceField
                  label="선택 방식"
                  options={MULTIPLE_OPTIONS}
                  value={draft.multiple ? 'MULTIPLE' : 'SINGLE'}
                  onChange={(value) => edit({ multiple: value === 'MULTIPLE' })}
                />
              </FormField>
            )}
          </div>
          {draft.type === 'TABLE' && (
            <FormField
              label="표 구성"
              isRequired
              error={errors.rows ?? errors.columns}
              errorId={TABLE_ERROR_ID}
            >
              <TableEditor
                rows={draft.rows}
                columns={draft.columns}
                isMultiple={draft.multiple}
                rowsError={errors.rows}
                columnsError={errors.columns}
                onChangeRows={(rows) => edit({ rows }, 'rows')}
                onChangeColumns={(columns) => edit({ columns }, 'columns')}
              />
            </FormField>
          )}
        </RecruitingDialog>
      )}
    </div>
  );
}
