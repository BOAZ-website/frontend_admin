import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Edit3, Plus } from 'lucide-react';
import { TrashIcon } from '@/shared/ui/TrashIcon';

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
import { Btn } from '@/shared/ui/Btn';
import { CreateButton } from '@/shared/ui/CreateButton';
import { DataLoadFailedNotice } from '@/shared/ui/DataLoadFailedNotice';
import { FieldError } from '@/shared/ui/field/FieldError';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { FIELD_INPUT, FIELD_LABEL, ICON_BTN } from '@/shared/ui/systemStyles';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';

import {
  categoryLabelOf,
  CATEGORY_ORDER,
  moveQuestionChanges,
  nextOrderNum,
} from '../model/recruitmentView';
import { RecruitingDialog } from './RecruitingDialog';

const TYPE_LABEL: Record<QuestionType, string> = {
  TEXT: '글 작성형 (TEXT)',
  TABLE: '표 형식 (TABLE)',
};
/** 백엔드 application_question.label 열 길이. */
const LABEL_MAX_LENGTH = 20;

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
    multiple: question.type === 'TABLE' && question.metadata.multiple === true,
    columns: question.type === 'TABLE' ? [...(question.metadata.columns ?? [])] : ['항목'],
    rows: question.type === 'TABLE' ? [...(question.metadata.rows ?? [])] : [],
    isRequired: question.is_required,
  };
}

const newDraft = (category: QuestionCategory): QuestionDraft => ({
  questionId: null,
  original: null,
  label: '',
  category,
  type: 'TEXT',
  content: '',
  description: '',
  limitLength: '800',
  multiple: false,
  columns: ['항목'],
  rows: [],
  isRequired: true,
});

type QuestionField = 'label' | 'content' | 'limitLength' | 'columns';
type QuestionErrors = Partial<Record<QuestionField, string>>;

/** 오류가 났을 때 포커스를 옮길 칸. 위에서 아래 순서다. 앞쪽 선택자부터 찾는다: 열 편집기는 첫 입력, 입력이 하나도 없으면 추가 버튼. */
const QUESTION_FIELD_SELECTORS: Record<QuestionField, string[]> = {
  label: ['#question-label'],
  content: ['#question-content'],
  limitLength: ['#question-limit'],
  columns: ['#question-columns input', '#question-columns button'],
};

/** 입력값을 칸마다 검사한다. 틀린 칸이 없으면 빈 객체. 라벨·순서 번호 중복은 서버가 막는다. */
function draftErrors(draft: QuestionDraft): QuestionErrors {
  const errors: QuestionErrors = {};
  if (!draft.label.trim()) errors.label = '문항 라벨을 입력해 주세요.';
  if (!draft.content.trim()) errors.content = '문항 내용을 입력해 주세요.';
  if (draft.type === 'TEXT') {
    const limit = Number(draft.limitLength);
    if (!Number.isInteger(limit) || limit <= 0) {
      errors.limitLength = '글자 수 제한은 1 이상의 정수로 입력해 주세요.';
    }
  } else if (draft.columns.every((column) => !column.trim())) {
    errors.columns = '표 형식 문항에는 열이 하나 이상 있어야 합니다.';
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
      ? { limit_length: Number(draft.limitLength) }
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

/** 표 형식 문항의 열·행 이름 목록 편집기. */
function NameListEditor({
  label,
  names,
  onChange,
  id,
  error,
}: {
  label: string;
  names: string[];
  onChange: (names: string[]) => void;
  /** 오류 문구가 있는 편집기만 준다. 포커스를 옮길 때 이 id로 찾고, 오류 문구는 `${id}-error`다. */
  id?: string;
  error?: string;
}) {
  return (
    <div id={id} className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">
          {label} ({names.length}개)
        </span>
        <Btn
          size="xs"
          variant="outline"
          onClick={() => onChange([...names, ''])}
          // 입력칸이 하나도 없을 때는 이 버튼이 오류 문구를 대신 읽어 준다.
          aria-describedby={id && error && names.length === 0 ? `${id}-error` : undefined}
        >
          <Plus size={12} /> {label} 추가
        </Btn>
      </div>
      {names.map((name, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            value={name}
            onChange={(event) =>
              onChange(names.map((item, i) => (i === index ? event.target.value : item)))
            }
            aria-label={`${label} ${index + 1}`}
            aria-invalid={Boolean(error)}
            aria-describedby={id ? `${id}-error` : undefined}
            className={`${FIELD_INPUT} ${error ? 'border-red-600!' : ''}`}
          />
          <button
            type="button"
            onClick={() => onChange(names.filter((_, i) => i !== index))}
            aria-label={`${label} ${index + 1} 삭제`}
            className={ICON_BTN}
          >
            <TrashIcon size={13} />
          </button>
        </div>
      ))}
      {id && <FieldError id={`${id}-error`} error={error} />}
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
  const [filter, setFilter] = useState<'ALL' | QuestionCategory>('ALL');
  const [draft, setDraft] = useState<QuestionDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<QuestionErrors>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  // 상태는 다음 렌더에 반영되므로, 같은 틱의 두 번째 클릭이 이동 요청 3개를 섞지 않게 바로 막는다.
  const busyRef = useRef(false);
  const isBusy = busyId !== null || state.isLoading;
  const questions = state.questions ?? [];
  const shown = questions.filter((q) => filter === 'ALL' || q.category === filter);
  const term = recruitments.find((r) => r.recruitment_id === recruitmentId)?.term ?? null;

  /** 창을 열 때 지난번 오류 문구를 지운다. */
  const openDraft = (next: QuestionDraft) => {
    setErrors({});
    setDraft(next);
  };

  /** 한 칸을 고치면 그 칸의 오류만 지운다. */
  const edit = (field: QuestionField, patch: Partial<QuestionDraft>) => {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSave = async () => {
    if (!draft) return;
    const found = draftErrors(draft);
    setErrors(found);
    const firstInvalid = (Object.keys(QUESTION_FIELD_SELECTORS) as QuestionField[]).find(
      (field) => found[field],
    );
    if (firstInvalid) {
      for (const selector of QUESTION_FIELD_SELECTORS[firstInvalid]) {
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

  const handleMove = async (question: Question, direction: 'UP' | 'DOWN') => {
    const changes = moveQuestionChanges(questions, question.question_id, direction);
    if (changes.length === 0 || busyRef.current) return;
    busyRef.current = true;
    setBusyId(question.question_id);
    try {
      await state.update(changes);
    } catch (error) {
      alertApiError(error);
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const handleDelete = async (question: Question) => {
    if (
      !window.confirm(
        `'${question.label}' 문항을 삭제할까요?\n지원자 답변이 있는 문항은 삭제할 수 없습니다.`,
      )
    ) {
      return;
    }
    setBusyId(question.question_id);
    try {
      await state.remove(question.question_id);
    } catch (error) {
      alertApiError(error);
      return;
    } finally {
      setBusyId(null);
    }
    onToast(`'${question.label}' 문항을 삭제했습니다.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">지원서 문항 설정</h2>
          <p className="mt-1 text-xs text-slate-500">
            공고별로 공통 문항과 트랙별 문항, 표 형식 문항의 행·열을 설정합니다.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {recruitmentId !== null && (
            <SelectDropdown
              ariaLabel="문항을 설정할 모집 공고"
              value={String(recruitmentId)}
              options={recruitments.map((r) => ({
                value: String(r.recruitment_id),
                label: `제${r.term}기 공고`,
              }))}
              onChange={(value) => onSelectRecruitment(Number(value))}
              buttonClassName="h-8 w-32"
            />
          )}
          <CreateButton
            label="새 문항 추가"
            onClick={() => openDraft(newDraft(filter === 'ALL' ? 'COMMON' : filter))}
            disabled={state.questions === null || isBusy}
          />
        </div>
      </div>

      {recruitmentId === null &&
        (recruitmentsState.isLoading ? (
          <p role="status" className="text-xs text-slate-500">
            모집 공고를 불러오는 중입니다.
          </p>
        ) : recruitmentsState.error ? (
          <DataLoadFailedNotice onRetry={recruitmentsState.reload} />
        ) : (
          <p className="text-xs text-slate-500">
            문항을 설정하려면 모집 공고를 먼저 등록해 주세요.
          </p>
        ))}
      {state.error && <DataLoadFailedNotice onRetry={state.reload} />}
      {recruitmentId !== null && state.questions === null && !state.error && (
        <p role="status" className="text-xs text-slate-500">
          문항을 불러오는 중입니다.
        </p>
      )}

      {state.questions && (
        <SegmentedToggle<'ALL' | QuestionCategory>
          label="분류 선택"
          value={filter}
          onChange={setFilter}
          items={(['ALL', ...CATEGORY_ORDER] as const).map((category) => ({
            id: category,
            label: `${category === 'ALL' ? '전체' : categoryLabelOf(category, term)} (${
              category === 'ALL'
                ? questions.length
                : questions.filter((q) => q.category === category).length
            })`,
          }))}
        />
      )}
      {state.questions && shown.length === 0 && (
        <p className="rounded-md border border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500">
          등록된 문항이 없습니다.
        </p>
      )}

      {shown.map((question) => (
        <section
          key={question.question_id}
          className="space-y-3 rounded-md border border-slate-200 bg-white p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700">
                {categoryLabelOf(question.category, term)}
              </span>
              <span className="text-sm font-bold text-slate-900">[{question.label}]</span>
              {question.is_required && (
                <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-bold text-red-600">
                  필수
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleMove(question, 'UP')}
                disabled={isBusy}
                aria-label={`${question.label} 위로 이동`}
                className={`${ICON_BTN} disabled:opacity-40`}
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                onClick={() => void handleMove(question, 'DOWN')}
                disabled={isBusy}
                aria-label={`${question.label} 아래로 이동`}
                className={`${ICON_BTN} disabled:opacity-40`}
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                onClick={() => openDraft(draftOf(question))}
                disabled={isBusy}
                aria-label={`${question.label} 수정`}
                className={`${ICON_BTN} disabled:opacity-40`}
              >
                <Edit3 size={13} />
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(question)}
                disabled={isBusy}
                aria-label={`${question.label} 삭제`}
                className={`${ICON_BTN} hover:text-red-600 disabled:opacity-40`}
              >
                <TrashIcon size={13} />
              </button>
            </div>
          </div>
          <p className="text-sm font-semibold leading-relaxed text-slate-800">{question.content}</p>
          {question.description && (
            <p className="text-xs text-slate-500">안내: {question.description}</p>
          )}
          {question.type === 'TABLE' && (
            <div className="space-y-1 rounded-md bg-slate-50 p-3 text-xs text-slate-700">
              <p>열: {(question.metadata.columns ?? []).join(' · ') || '없음'}</p>
              <p>행: {(question.metadata.rows ?? []).join(' · ') || '없음'}</p>
            </div>
          )}
          <p className="border-t border-slate-100 pt-2 text-xs text-slate-500">
            {TYPE_LABEL[question.type]} ·{' '}
            {question.type === 'TEXT'
              ? `${question.limit_length}자 이내`
              : question.metadata.multiple
                ? '복수 응답 허용'
                : '단일 응답'}
          </p>
        </section>
      ))}

      {draft && (
        <RecruitingDialog
          title={draft.questionId === null ? '새 지원서 문항 추가' : '문항 수정'}
          isSaving={isSaving}
          draft={draft}
          onClose={() => setDraft(null)}
          onSave={() => void handleSave()}
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="question-category" className={FIELD_LABEL}>
                트랙 구분
              </label>
              {/* 창 안에서는 기본 선택칸을 쓴다. 공용 드롭다운은 목록을 창 밖에 그려 키보드로 닿지 않는다. */}
              <select
                id="question-category"
                value={draft.category}
                onChange={(event) => {
                  const category = CATEGORY_ORDER.find((c) => c === event.target.value);
                  if (category) setDraft({ ...draft, category });
                }}
                className={FIELD_INPUT}
              >
                {CATEGORY_ORDER.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabelOf(c, term)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="question-label" className={FIELD_LABEL}>
                문항 라벨 (예: 공통1, {LABEL_MAX_LENGTH}자까지)
              </label>
              <input
                id="question-label"
                value={draft.label}
                maxLength={LABEL_MAX_LENGTH}
                onChange={(event) => edit('label', { label: event.target.value })}
                aria-invalid={Boolean(errors.label)}
                aria-describedby="question-label-error"
                className={`${FIELD_INPUT} ${errors.label ? 'border-red-600!' : ''}`}
              />
              <FieldError id="question-label-error" error={errors.label} />
            </div>
          </div>
          <div>
            <label htmlFor="question-content" className={FIELD_LABEL}>
              문항 내용 (지원자에게 보이는 질문)
            </label>
            <textarea
              id="question-content"
              rows={3}
              value={draft.content}
              onChange={(event) => edit('content', { content: event.target.value })}
              aria-invalid={Boolean(errors.content)}
              aria-describedby="question-content-error"
              className={`${FIELD_INPUT} h-auto py-2 ${errors.content ? 'border-red-600!' : ''}`}
            />
            <FieldError id="question-content-error" error={errors.content} />
          </div>
          <div>
            <label htmlFor="question-description" className={FIELD_LABEL}>
              답변 작성 안내 (선택)
            </label>
            <input
              id="question-description"
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              className={FIELD_INPUT}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="question-type" className={FIELD_LABEL}>
                문항 유형
              </label>
              <select
                id="question-type"
                value={draft.type}
                onChange={(event) => {
                  const type = QUESTION_TYPES.find((t) => t === event.target.value);
                  if (type) {
                    setDraft({ ...draft, type });
                    // 바뀐 유형에 없는 칸의 오류가 남지 않게 한다.
                    setErrors((prev) => ({ ...prev, limitLength: undefined, columns: undefined }));
                  }
                }}
                className={FIELD_INPUT}
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            {draft.type === 'TEXT' ? (
              <div>
                <label htmlFor="question-limit" className={FIELD_LABEL}>
                  글자 수 제한
                </label>
                <input
                  id="question-limit"
                  type="number"
                  min={1}
                  value={draft.limitLength}
                  onChange={(event) => edit('limitLength', { limitLength: event.target.value })}
                  aria-invalid={Boolean(errors.limitLength)}
                  aria-describedby="question-limit-error"
                  className={`${FIELD_INPUT} ${errors.limitLength ? 'border-red-600!' : ''}`}
                />
                <FieldError id="question-limit-error" error={errors.limitLength} />
              </div>
            ) : (
              <label className="flex items-end gap-2 pb-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.multiple}
                  onChange={(event) => setDraft({ ...draft, multiple: event.target.checked })}
                  className="size-4"
                />
                복수 응답 허용 (multiple)
              </label>
            )}
          </div>
          {draft.type === 'TABLE' && (
            <div className="space-y-4 rounded-md border border-slate-200 p-4">
              <NameListEditor
                label="열"
                names={draft.columns}
                onChange={(columns) => edit('columns', { columns })}
                id="question-columns"
                error={errors.columns}
              />
              <NameListEditor
                label="행"
                names={draft.rows}
                onChange={(rows) => setDraft({ ...draft, rows })}
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={draft.isRequired}
              onChange={(event) => setDraft({ ...draft, isRequired: event.target.checked })}
              className="size-4"
            />
            필수 응답
          </label>
        </RecruitingDialog>
      )}
    </div>
  );
}
