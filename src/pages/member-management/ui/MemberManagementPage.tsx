import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { EmptyState } from '@/shared/ui/empty/EmptyState';

import { Pagination } from '@/shared/ui/Pagination';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { todayKst } from '@/shared/lib/clock';
import { DatePickerField } from '@/shared/ui/DatePickerField';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EditDialogFooter } from '@/shared/ui/dialog/EditDialogFooter';
import { FormField } from '@/shared/ui/field/FormField';
import { SplitListItem, SplitView } from '@/shared/ui/SplitView';
import {
  EDIT_FIELD_LABEL,
  EDIT_SELECT_BUTTON,
  FIELD_INPUT,
  FIELD_READONLY,
  LIST_SECTION_TITLE,
} from '@/shared/ui/systemStyles';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { CreateButton } from '@/shared/ui/CreateButton';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { Tooltip } from '@/shared/ui/Tooltip';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  createMember,
  deleteMember,
  fetchClubMember,
  fetchMembers,
  fetchWithdrawnMembers,
  updateMember,
} from '@/entities/club-member/api/memberApi';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import {
  withdrawBlockMessageOf,
  withdrawBlocksOf,
} from '@/entities/club-member/model/withdrawBlock';
import { memberWriteBlockReasonOf } from '@/entities/club-member/model/memberWriteBlock';
import type { ClubMemberForm } from '@/entities/club-member/model/dto';
import {
  CLUB_MEMBER_STATUS_LABELS,
  isIdentityLockedStatus,
  isLeftClubStatus,
  type ClubMember,
  type ClubMemberStatus,
  type ClubMemberTermPage,
} from '@/entities/club-member/model/types';
import { useWithdrawnMembers } from '@/entities/club-member/model/useWithdrawnMembers';
import { useClubMemberTermPage } from '@/entities/club-member/model/useClubMemberTermPage';
import { isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { DISCARD_INPUT_MESSAGE } from '@/shared/lib/leaveGuard';
import {
  formatPhone,
  positiveIntOf,
  stripHyphens,
  validateCohort,
  validateEmail,
  validatePhone,
} from '@/shared/lib/inputFormat';
import {
  TRACKS,
  type Track,
  getTrackFilterLabel,
  getTrackLabel,
} from '@/entities/track/model/track';

import {
  type ClubMemberFilter,
  filterClubMembers,
  isMemberSheet,
  MEMBER_SHEETS,
  type MemberSheet,
  type MemberSheetItem,
  termScopeOfSheet,
} from '../model/memberManagement';
import { TermCompletionDialog } from './TermCompletionDialog';

/** 저장할 때 검사하는 칸. 위에서 아래 순서이고, 틀린 첫 칸으로 포커스를 옮긴다(칸 id는 member-<이름>). */
const MEMBER_FORM_FIELDS = ['name', 'term', 'email', 'phone', 'birthDate'] as const;
type MemberFormField = (typeof MEMBER_FORM_FIELDS)[number];
type FormErrors = Partial<Record<MemberFormField, string>>;

/** 수정 팝업의 입력값. 동아리원 행에서 id만 뺀 값이다. */
const toForm = (member: ClubMember): ClubMemberForm => ({
  name: member.name,
  email: member.email,
  phone: member.phone,
  university: member.university,
  major: member.major,
  term: member.term,
  track: member.track,
  parallelTrack: member.parallelTrack,
  birthDate: member.birthDate,
  status: member.status,
  role: member.role,
});

const EMPTY_FILTER: ClubMemberFilter = {
  query: '',
  term: 'ALL',
  track: 'ALL',
  status: 'ALL',
};
/** 방금 운영진 팀이 바뀐 줄을 표시해 두는 시간. */
const FRESH_BADGE_MS = 2500;
/**
 * 탈동 명단의 쪽 넘김 줄. 표가 길어도 패널 아래쪽에 붙어 보이게 한다.
 * 패널(SplitView)의 안쪽 여백(p-6, lg:p-7)만큼 바깥으로 넓혀 패널 아래 끝과 양옆에 딱 맞춘다.
 */
const PAGER_BAR =
  'sticky bottom-0 z-10 mt-auto -mx-6 -mb-6 flex items-center justify-center gap-1 border-t border-slate-100 bg-white px-6 py-3 lg:-mx-7 lg:-mb-7 lg:px-7';
/** 관리 칸의 수정·탈동 처리 버튼. 탈동 처리는 마우스를 올리면 빨갛게 바뀐다. 쓸 수 없으면 흐리게 둔다. */
const ICON_BTN_BASE =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-slate-400 transition-colors disabled:cursor-not-allowed disabled:opacity-40';
const ICON_BTN = `${ICON_BTN_BASE} hover:bg-slate-100 hover:text-slate-800`;
/**
 * 열을 줄여 표가 상자보다 좁아지면 남는 폭을 상세 열 앞의 빈 칸이 채운다. 공용 규칙(tailwind.css)은 맨 끝에
 * 빈 칸을 붙여, 상세 열이 오른쪽 끝에서 떨어져 열 너비를 바꿀 때마다 따라 움직이므로 이 표에서는 끈다.
 */
// 빈 칸 바로 앞 열의 오른쪽 줄도 지워, 빈 칸이 따로 열처럼 보이지 않고 앞 열이 상세 열까지 이어져 보이게 한다.
const NO_FILL_AFTER_CLASS =
  '[&_tr]:after:!hidden [&_:is(th,td):has(+[aria-hidden=true])]:border-e-0!';
// 빈 칸의 오른쪽 줄은 지운다. 상세 칸이 안쪽에 그은 줄과 겹쳐 두 겹으로 굵게 보이기 때문이다.
const FILL_TH_CLASS = 'border-e-0! bg-slate-100 p-0';
const FILL_TD_CLASS = 'border-e-0! p-0';
/**
 * 상세 열은 가로로 넘겨도 오른쪽 끝에 붙어 있고, 다른 열과 바탕색을 달리한다.
 * 줄에 마우스를 올려도 색이 바뀌지 않고 그림자·전환 효과도 없이 그대로 둔다.
 * 붙여 둔(sticky) 칸은 표가 그리는 칸 사이 줄을 자기 바탕으로 덮으므로, 왼쪽 줄은 칸 안쪽에 직접 긋는다.
 * 머리 칸은 넘겨서 밑에 깔린 열의 너비 손잡이(z-20)보다 위에 둔다.
 */
const DETAIL_TH_CLASS =
  'sticky right-0 z-30 bg-slate-200 shadow-[inset_1px_0_0_var(--color-slate-300)] px-2 py-4 text-center text-sm font-semibold text-[#4b4d52] truncate';
const DETAIL_TD_CLASS =
  'sticky right-0 z-[1] bg-slate-50 shadow-[inset_1px_0_0_var(--color-slate-200)] px-2 py-4 text-center';
/** 기록이 없는 값(대학교·전공 등)을 표에 보여줄 때 쓰는 표시. */
const EMPTY_CELL = '-';
// ─── 출결 화면(행사 출결·그룹 계정 관리)과 같은 입력칸·표·팝업 스타일 ───
/** 팝업 안 드롭다운 버튼. 콘텐츠 편집 창의 드롭다운(EDIT_SELECT_BUTTON)과 같다. */
const FIELD_SELECT = `${EDIT_SELECT_BUTTON} text-slate-900!`;
/** 입력칸. 오류면 빨간 테두리. */
const inputClassOf = (error: string | undefined) =>
  `${FIELD_INPUT} ${error ? 'border-red-600!' : ''}`;

/** 활동 상태 글자색. 색으로 꾸미지 않고 회색 진하기로만 구분한다(활동기수가 더 진하다). */
const STATUS_TEXT: Record<ClubMemberStatus, string> = {
  ACTIVE: 'text-slate-900 font-semibold',
  COMPLETED: 'text-slate-500',
  NOT_COMPLETED: 'text-slate-500',
  WITHDRAWN: 'text-slate-500',
  EXPELLED: 'text-slate-500',
};

const labelOptions = <T extends string>(labels: Record<T, string>) =>
  (Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }));

/** 기수가 정해진 명단 이름. 부문 명단은 그 기수의 부문 이름(27기 '분석', 28기 'AI')이다. */
const sheetLabelOf = (item: MemberSheetItem, term: number | null): string =>
  item.kind === 'track' && term !== null ? getTrackLabel(item.track, term) : item.label;
/** 부문 필터 선택지. 여러 기수가 섞여 분석 부문은 기수와 상관없이 'AI'로 보인다. */
const TRACK_FILTER_OPTIONS = TRACKS.map((track) => ({
  value: track,
  label: getTrackFilterLabel(track),
}));
/** 수정 창의 부문 선택지. 입력한 기수의 부문 이름을 쓴다. */
const trackOptionsOf = (term: number) =>
  TRACKS.map((track) => ({ value: track, label: getTrackLabel(track, term) }));
const STATUS_OPTIONS = labelOptions(CLUB_MEMBER_STATUS_LABELS);
/**
 * 탈동을 뺀 활동 상태 선택지(활동기수·수료). 부문 명단의 필터(탈동한 사람은 탈동 명단에만 있다)와
 * 추가·수정 팝업(탈동은 탈동 처리 버튼으로만 한다)에 쓴다.
 */
/** 추가 창의 활동 상태 선택지. 처음부터 탈동·제명으로 만들지 않는다(정보 창에서 바꾼다). */
const CREATE_STATUS_OPTIONS = STATUS_OPTIONS.filter(
  (option) => option.value !== 'WITHDRAWN' && option.value !== 'EXPELLED',
);
/** 정보 창에서 바꿀 때 확인을 받는 상태(탈동·제명). 운영진·현재 반기 팀장·HOST 계정이 있으면 서버가 409로 막는다. */
const isRemovalStatus = (status: ClubMemberStatus): boolean =>
  status === 'WITHDRAWN' || status === 'EXPELLED';
/** 운영진 칸 글자: 운영진이면 그 팀 이름, 아니면 '-'. */
const operatorLabelOf = (member: ClubMember): string => member.operatorTeam ?? '-';
/** 정보 창의 보기만 하는 칸 값. 값이 없을 때의 '-'는 연한 회색으로 둔다. */
function ReadonlyValue({ value }: { value: string }) {
  return (
    <span className={`truncate ${value === EMPTY_CELL ? 'text-slate-300' : ''}`}>{value}</span>
  );
}
const TRACK_STATUS_OPTIONS = STATUS_OPTIONS.filter((option) => !isLeftClubStatus(option.value));

/** 왼쪽 "전체 동아리원" 묶음: 분석·시각화·엔지니어링을 모두 담은 활동기수·수료기수 목록. */
const ALL_TRACK_SHEETS = MEMBER_SHEETS.filter(
  (item) => item.id === 'active' || item.id === 'completed',
);
const TRACK_SHEETS = MEMBER_SHEETS.filter((item) => item.kind === 'track');
/** 늘 있는 열 수(이름·기수·병행 부문·이메일·연락처·생년월일·대학교·전공·관리). 부문·운영진·활동 상태 열은 명단에 따라 더한다. */
const BASE_COLUMN_COUNT = 9;

const MEMBERS_HASH = 'system-members';

/** 주소 '#system-members/<명단>'에서 명단을 읽는다. 없거나 모르는 값이면 활동기수 목록이다. */
function sheetOfHash(): MemberSheet {
  const [page, sheet] = window.location.hash.replace(/^#/, '').split('/');
  return page === MEMBERS_HASH && sheet && isMemberSheet(sheet) ? sheet : 'active';
}

/**
 * 주소 '#system-members/member/<회원 id>'로 들어오면 그 사람의 행을 찾아 보여 준다(보안 감사 로그의 이름 클릭).
 * 회원 id가 없으면 null.
 */
function focusIdOfHash(): number | null {
  const [page, sheet, memberId] = window.location.hash.replace(/^#/, '').split('/');
  if (page !== MEMBERS_HASH || sheet !== 'member') return null;
  return positiveIntOf(memberId);
}

/** 사람이 들어 있는 상태 명단(활동기수·수료기수·탈동). */
const STATUS_SHEET: Readonly<Record<ClubMember['status'], MemberSheet>> = {
  ACTIVE: 'active',
  COMPLETED: 'completed',
  NOT_COMPLETED: 'withdrawn',
  WITHDRAWN: 'withdrawn',
  EXPELLED: 'withdrawn',
};

/**
 * 제목 옆 추가 버튼. 권한이 없으면 흐리게 두고 이유를 말풍선으로 보인다(R11-2).
 * 막힌 버튼은 포커스를 못 받으므로, 막혔을 때만 감싼 칸이 포커스를 받아 이유를 키보드로도 읽게 한다.
 */
function MemberCreateButton({
  label,
  blockReason,
  disabled,
  onClick,
}: {
  label: string;
  blockReason: string | null;
  disabled: boolean;
  onClick: () => void;
}) {
  const isBlocked = blockReason !== null;
  return (
    <Tooltip label={blockReason ?? ''} align="end" isBlocked={isBlocked} isDisabled={!isBlocked}>
      <span
        tabIndex={isBlocked ? 0 : undefined}
        role={isBlocked ? 'group' : undefined}
        aria-label={isBlocked ? `${label}: ${blockReason}` : undefined}
        className="inline-flex rounded-full"
      >
        <CreateButton label={label} onClick={onClick} disabled={disabled || isBlocked} />
      </span>
    </Tooltip>
  );
}

interface MemberManagementPageProps {
  /** 내 유효 권한. 읽는 중이면 undefined, 읽지 못했으면 null이고 그동안은 버튼을 막지 않는다. */
  permissions: readonly string[] | null | undefined;
}

export function MemberManagementPage({ permissions }: MemberManagementPageProps) {
  // 동아리원 목록은 회원 API(MEM-01, 탈동 명단은 MEM-06)에서 읽고, 수정도 API로 한 뒤 다시 읽는다.
  // latestTerm(전체 회원의 가장 큰 기수)은 기수 페이지가 없을 때 추가 팝업의 처음 기수로 쓴다.
  const [latestTerm, setLatestTerm] = useState<number | null>(null);
  const [termsVersion, setTermsVersion] = useState(0);
  useEffect(() => {
    let isCancelled = false;
    // 못 읽으면 추가 팝업의 처음 기수만 1로 시작한다(표에는 영향이 없다).
    // shortcut: 기수 하나를 구하려고 회원 전체를 읽는다, 기수 목록 API가 생기면 바꾼다.
    fetchMembers(['ACTIVE', 'COMPLETED', 'NOT_COMPLETED', 'WITHDRAWN', 'EXPELLED'])
      .then((members) => Math.max(...members.map((member) => member.term)))
      .catch(() => null)
      .then((loaded) => {
        // 회원이 없으면 Math.max가 -Infinity다.
        if (!isCancelled) setLatestTerm(loaded !== null && Number.isFinite(loaded) ? loaded : null);
      });
    return () => {
      isCancelled = true;
    };
  }, [termsVersion]);
  const [filter, setFilter] = useState<ClubMemberFilter>(EMPTY_FILTER);
  /** 오른쪽에 연 명단(null이면 패널을 닫았다). 주소에 남겨 새로고침해도 같은 명단이 열린다. */
  const [sheet, setSheet] = useState<MemberSheet | null>(sheetOfHash);
  const sheetItem = MEMBER_SHEETS.find((item) => item.id === sheet) ?? null;
  // 부문 명단에서는 부문이 모두 같아 부문 열을, 활동기수·수료기수 명단에서는 상태가 모두 같아
  // 활동 상태 열(과 필터)을 뺀다.
  const hasTrackColumn = sheetItem?.kind !== 'track';
  // 탈동 명단은 탈동·미수료·제명이 섞여 있어 활동 상태 열을 둔다.
  const hasStatusColumn = sheetItem?.kind !== 'status' || sheet === 'withdrawn';
  const isWithdrawnSheet = sheet === 'withdrawn';
  // 탈동하면 운영진에서도 빠지므로(운영진은 탈동 처리할 수 없다) 탈동 명단에는 운영진 열을 두지 않는다.
  const hasOperatorColumn = !isWithdrawnSheet;
  // 활동기수·수료기수 목록({ status })과 부문 명단({ track })은 한 페이지에 한 기수씩 서버에서 읽는다.
  // 탈동 명단은 기수 페이지가 없다(null). 기수를 안 고르면(null) 서버가 최신 기수를 고른다.
  const termScope = termScopeOfSheet(sheet);
  const isPagedSheet = termScope !== null;
  const [pageTerm, setPageTerm] = useState<number | null>(null);
  /** 탈동 명단에서 보고 있는 쪽(1부터). */
  const [withdrawnPage, setWithdrawnPage] = useState(1);
  const {
    page: termPage,
    error: pageError,
    reload: reloadPage,
  } = useClubMemberTermPage(termScope, pageTerm);
  const {
    data: withdrawnData,
    error: withdrawnError,
    reload: reloadWithdrawn,
  } = useWithdrawnMembers(withdrawnPage, isWithdrawnSheet);
  /** 저장·삭제 뒤 보고 있는 명단과 기수 목록을 다시 읽는다. */
  const reload = () => {
    reloadPage();
    reloadWithdrawn();
    setTermsVersion((value) => value + 1);
  };
  /**
   * 화면에 보일 기수 페이지. 같은 명단 안에서 다른 기수를 읽는 동안에는 이전 기수 페이지를 그대로 두어
   * 표가 비거나 위에 안내가 끼어들어 화면이 튀지 않게 한다. 명단을 바꾼 직후의 이전 페이지는
   * (읽기 조건의 status·track이 하나라도 다르면) 쓰지 않는다.
   */
  const currentPage =
    termPage &&
    termScope !== null &&
    termPage.status === (termScope.status ?? null) &&
    termPage.track === (termScope.track ?? null)
      ? termPage
      : null;
  /** 고른 기수를 아직 읽는 중인지(이전 기수 페이지를 보여 주는 중). */
  const isTermSwitching =
    currentPage !== null && pageTerm !== null && currentPage.term !== pageTerm;
  useEffect(() => {
    const hash = sheet ? `#${MEMBERS_HASH}/${sheet}` : `#${MEMBERS_HASH}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [sheet]);
  const [editingMember, setEditingMember] = useState<ClubMember | null>(null);
  const [form, setForm] = useState<ClubMemberForm | null>(null);
  const [isCompletionOpen, setIsCompletionOpen] = useState(false);
  /** 창을 열 때 값. 바뀐 것이 있는지(저장 버튼, 닫기 전 확인)에 쓴다. */
  const [initialForm, setInitialForm] = useState<ClubMemberForm | null>(null);
  const isFormChanged = JSON.stringify(form) !== JSON.stringify(initialForm);
  /** 생년월일 칸 글자가 날짜로 틀렸을 때의 이유(미완성·없는 날짜). 비웠거나 맞으면 null. */
  const birthDateTextError = useRef<string | null>(null);
  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  /**
   * 저장(추가·수정·탈동 처리)한 명단(명단·기수·쪽). 그 명단을 다시 읽다가 실패하면
   * "저장은 됐지만 목록이 최신이 아니다"를 따로 알린다. 다른 명단으로 옮기면 저장과 상관없는 실패라 알리지 않는다.
   */
  const viewKey = `${sheet}/${pageTerm}/${withdrawnPage}`;
  const [savedView, setSavedView] = useState<string | null>(null);
  /** 탈동 처리를 보내는 중인 동아리원 id. 버튼을 연달아 눌러 같은 요청이 두 번 가지 않게 한다. */
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null);
  /** 방금 운영진 팀이 바뀐 동아리원. 잠깐 줄 바탕을 칠한다. */
  const [freshBadgeIds, setFreshBadgeIds] = useState<ReadonlySet<number>>(() => new Set());

  // 다른 화면에서 사람을 지정해 들어왔으면(MEM-07로 찾아) 그 사람이 든 명단을 열고 필터를 풀어 행을 보여 준다.
  // 주소는 첫 렌더에서 읽어 둔다. 주소 맞추기 effect가 먼저 돌며 주소를 명단 주소로 바꾸기 때문이다.
  const [initialFocusId] = useState(focusIdOfHash);
  const [scrollTargetId, setScrollTargetId] = useState<number | null>(null);
  /** 지정한 회원을 읽지 못한 오류. 다시 시도하면 focusAttempt를 올려 다시 읽는다. */
  const [focusError, setFocusError] = useState<unknown>(null);
  const [focusAttempt, setFocusAttempt] = useState(0);
  useEffect(() => {
    const targetId = initialFocusId;
    if (targetId === null) return undefined;
    let isCancelled = false;
    const focus = async () => {
      const target = await fetchClubMember(targetId);
      if (isCancelled) return;
      // 탈동 명단(7명씩)이면 그 사람이 든 쪽을 앞에서부터 찾는다.
      let page = 1;
      if (isLeftClubStatus(target.status)) {
        for (let next = 1; ; next += 1) {
          const result = await fetchWithdrawnMembers(next);
          if (isCancelled) return;
          if (
            result.members.some((member) => member.id === target.id) ||
            next >= result.totalPages
          ) {
            page = next;
            break;
          }
        }
      }
      setSheet(STATUS_SHEET[target.status]);
      // 활동기수·수료기수면 그 사람의 기수 페이지를 연다(탈동 명단은 기수 페이지가 없어 이 값을 쓰지 않는다).
      setPageTerm(target.term);
      setWithdrawnPage(page);
      setFilter(EMPTY_FILTER);
      setScrollTargetId(target.id);
    };
    // 없는 회원(404)이면 지정 없이 처음 명단을 그대로 보여 준다(감사 로그의 지운 회원 등).
    focus().catch((error: unknown) => {
      if (isCancelled || isApiError(error, { status: 404, code: 'MEMBER_NOT_FOUND' })) return;
      setFocusError(error);
    });
    return () => {
      isCancelled = true;
    };
  }, [initialFocusId, focusAttempt]);

  useEffect(() => {
    if (freshBadgeIds.size === 0) return undefined;
    const timer = window.setTimeout(() => setFreshBadgeIds(new Set()), FRESH_BADGE_MS);
    return () => window.clearTimeout(timer);
  }, [freshBadgeIds]);

  // 기수 페이지가 있는 명단은 받은 기수 페이지 안에서 거르고, 탈동 명단은 서버(MEM-06)가 나눠 준 그 쪽을 쓴다.
  const pageMembers = currentPage?.members;
  const filteredMembers = useMemo(
    () =>
      isPagedSheet
        ? filterClubMembers(pageMembers ?? [], {
            ...filter,
            term: 'ALL',
            sheet: sheet ?? undefined,
          })
        : filterClubMembers(withdrawnData?.members ?? [], { ...filter, sheet: sheet ?? undefined }),
    [filter, isPagedSheet, pageMembers, sheet, withdrawnData],
  );

  // 기수 페이지 명단은 기수를 따로 거르지 않으므로(term: 'ALL') 기수 선택은 조건으로 세지 않는다.
  const isMemberFiltered =
    filter.query.trim() !== '' ||
    filter.track !== 'ALL' ||
    filter.status !== 'ALL' ||
    (!isPagedSheet && filter.term !== 'ALL');

  // 다른 화면에서 지정해 들어온 사람의 행이 그려지면(기수 페이지를 읽은 뒤) 그 행으로 옮겨 잠깐 표시한다.
  useEffect(() => {
    if (scrollTargetId === null) return;
    const row = document.getElementById(`member-row-${scrollTargetId}`);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFreshBadgeIds(new Set([scrollTargetId]));
    setScrollTargetId(null);
  }, [scrollTargetId, filteredMembers]);

  /** 명단을 바꾼다. 활동 상태로 나눈 명단에는 상태 필터가 없으므로 상태 필터를 푼다. */
  const changeSheet = (next: MemberSheet) => {
    setSheet(next);
    // 명단마다 쓰는 필터가 달라서, 다른 명단으로 옮기면 필터·기수 페이지·탈동 명단 쪽을 처음 상태로 돌린다.
    if (next !== sheet) {
      setFilter(EMPTY_FILTER);
      setPageTerm(null);
      setWithdrawnPage(1);
      setFocusError(null);
    }
  };

  // 활동 중인 회원의 이름·기수·부문은 서버도 막는다(400 ACTIVE_MEMBER_IDENTITY_LOCKED). 고쳐야 하면 운영진에게 요청한다.
  const isIdentityLocked = editingMember ? isIdentityLockedStatus(editingMember.status) : false;

  /** 추가 팝업인지(수정할 사람이 없는 채로 열렸다). */
  const isCreating = form !== null && editingMember === null;

  // 권한이 없으면 버튼을 막고 이유를 보인다(R11-2).
  const activeWriteBlock = memberWriteBlockReasonOf(permissions, 'ACTIVE');
  const inactiveWriteBlock = memberWriteBlockReasonOf(permissions, 'COMPLETED');
  /** 활동 상태를 고를 수 있어, 두 권한 중 하나만 있어도 추가 창을 연다. */
  const createBlock = activeWriteBlock && inactiveWriteBlock ? activeWriteBlock : null;
  const deleteBlock = editingMember
    ? memberWriteBlockReasonOf(permissions, editingMember.status)
    : null;
  /** 지금 고른 활동 상태로 저장할 수 없는 이유. 수정은 바꾸기 전 상태도 본다. */
  const saveBlock = form
    ? memberWriteBlockReasonOf(
        permissions,
        form.status,
        ...(editingMember ? [editingMember.status] : []),
      )
    : null;
  /** 활동 상태를 무엇으로 바꿔도 저장할 수 없으면 정보 창은 보기만 한다. */
  const isReadOnly = deleteBlock !== null && activeWriteBlock !== null;

  /**
   * 동아리원 추가 팝업을 연다. 추가 버튼은 활동기수 목록에만 있어 활동기수로 시작한다(활동기수 권한이 없으면 수료기수).
   * 기수는 보고 있는 기수 페이지의 기수(없으면 가장 최근 기수), 부문은 첫 부문으로 시작한다.
   */
  const openCreate = () => {
    setEditingMember(null);
    setFormErrors({});
    const next: ClubMemberForm = {
      name: '',
      email: '',
      phone: '',
      university: '',
      major: '',
      term: (isPagedSheet ? currentPage?.term : null) ?? latestTerm ?? 1,
      track: TRACKS[0],
      parallelTrack: null,
      birthDate: null,
      status: activeWriteBlock ? 'COMPLETED' : 'ACTIVE',
      role: 'MEMBER',
    };
    birthDateTextError.current = null;
    setForm(next);
    setInitialForm(next);
  };

  const openEdit = (member: ClubMember) => {
    setEditingMember(member);
    setFormErrors({});
    birthDateTextError.current = null;
    const next = toForm(member);
    setForm(next);
    setInitialForm(next);
  };

  const closeModal = () => {
    setEditingMember(null);
    setForm(null);
    setInitialForm(null);
  };

  /** 바꾼 값이 있으면 묻고 닫는다(콘텐츠 편집 창과 같음). 저장 중에는 닫지 않는다. */
  const requestCloseModal = () => {
    // 저장 중이거나 삭제 요청이 도는 동안에는 닫지 않는다.
    if (isSaving || withdrawingId !== null) return;
    if (isFormChanged && !window.confirm(DISCARD_INPUT_MESSAGE)) return;
    closeModal();
  };

  /** 팝업 입력값 한 항목을 바꾼다. 팝업이 닫혀 있으면 아무것도 하지 않는다. */
  const updateForm = (patch: Partial<ClubMemberForm>) =>
    setForm((current) => (current ? { ...current, ...patch } : current));

  /** 한 칸을 고치면 그 칸의 오류만 지운다. */
  const clearFormError = (field: MemberFormField) =>
    setFormErrors((current) => ({ ...current, [field]: undefined }));

  const saveMember = async () => {
    // 삭제 요청이 도는 동안에는 지워지는 회원을 고치지 않는다(Enter 저장 포함).
    if (isSaving || withdrawingId !== null || !form || saveBlock) return;
    // 이름·기수는 활동 중인 회원이면 칸이 보기만이라 검사하지 않는다. 전화번호는 하이픈·공백·점을 지우고 검사·전송한다.
    const found: FormErrors = {};
    if (!isIdentityLocked) {
      if (!form.name.trim()) found.name = '이름을 입력해 주세요.';
      const termError = validateCohort(String(form.term));
      if (termError) found.term = termError;
    }
    const email = form.email.trim();
    const phone = stripHyphens(form.phone);
    // 이메일·연락처는 선택 칸이다(MEM-02·03 null 허용). 적었을 때만 형식을 본다.
    found.email = email ? (validateEmail(email) ?? undefined) : undefined;
    // 구분자만 적은 값("---")은 빈 칸이 아니라 형식 오류다.
    found.phone = form.phone.trim() ? (validatePhone(phone) ?? undefined) : undefined;
    found.birthDate = birthDateTextError.current ?? undefined;
    setFormErrors(found);
    const firstInvalid = MEMBER_FORM_FIELDS.find((field) => found[field]);
    if (firstInvalid) {
      document.getElementById(`member-${firstInvalid}`)?.focus();
      return;
    }
    // 탈동·제명으로 바꾸는데 운영진이면 이유와 먼저 할 일을 알리고 멈춘다. 현재 반기 팀장·HOST 계정은
    // 회원 조회에 없어 저장할 때 서버가 409 문구로 알린다.
    if (editingMember && editingMember.status !== form.status && isRemovalStatus(form.status)) {
      const shownName = displayNameOf(editingMember.name, editingMember.nameSuffix);
      const label = CLUB_MEMBER_STATUS_LABELS[form.status];
      const blockMessage = withdrawBlockMessageOf(
        shownName,
        withdrawBlocksOf(editingMember),
        label,
      );
      if (blockMessage) {
        window.alert(blockMessage);
        return;
      }
      // 여기 오는 상태는 탈동과 제명뿐이라(isRemovalStatus) 조사는 '으로'다.
      const message = `${shownName}님을 ${label}으로 바꿀까요?
활동 상태만 ${label}으로 바뀌고, 출결 기록과 팀 소속은 그대로 남습니다.`;
      if (!window.confirm(message)) return;
    }
    const request: ClubMemberForm = {
      ...form,
      name: form.name.trim(),
      email: form.email.trim(),
      phone,
      university: form.university.trim(),
      major: form.major.trim(),
    };
    setIsSaving(true);
    try {
      // 명세 등록(MEM-02)·수정(MEM-03)으로 보낸다. 역할·병행 부문은 보내지 않는다(운영진은 권한 관리, 병행 부문은 반기 관리에서 정한다).
      if (editingMember) {
        await updateMember(editingMember, request);
      } else {
        const memberId = await createMember(request);
        // 새로 넣은 사람의 줄을 잠깐 표시한다.
        setFreshBadgeIds(new Set([memberId]));
      }
      setSavedView(viewKey);
      closeModal();
      reload();
    } catch (error) {
      alertApiError(error);
      // 다른 사람이 먼저 고쳤거나 지웠으면 수정 창을 닫고 최신 목록을 다시 읽는다.
      if (
        isApiError(error, { code: 'OPTIMISTIC_LOCK_CONFLICT' }) ||
        isApiError(error, { status: 404, code: 'MEMBER_NOT_FOUND' })
      ) {
        closeModal();
        reload();
      }
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * 잘못 등록한 동아리원을 지운다(MEM-04). 정보 창 바닥의 삭제로 부른다. 반기 등록이 있거나 관리자 계정을 가진 적이 있으면 서버가 409로 막고, 탈동은 같은 창의 활동 상태로 한다.
   */
  const handleDeleteMember = async (member: ClubMember) => {
    if (
      !window.confirm(
        `${displayNameOf(member.name, member.nameSuffix)}님(${member.term}기 ${getTrackLabel(member.track, member.term)})을 명단에서 지울까요?
잘못 등록한 회원을 지울 때만 씁니다. 활동한 회원은 이 창에서 활동 상태를 탈동으로 바꿔 주세요.`,
      )
    ) {
      return;
    }
    if (withdrawingId !== null) return;
    setWithdrawingId(member.id);
    try {
      await deleteMember(member.id);
      closeModal();
      setSavedView(viewKey);
      reload();
    } catch (error) {
      alertApiError(error);
      if (isApiError(error, { status: 404, code: 'MEMBER_NOT_FOUND' })) {
        closeModal();
        reload();
      }
    } finally {
      setWithdrawingId(null);
    }
  };

  /** 보고 있는 명단의 읽기 오류. */
  const tableError = isPagedSheet ? pageError : isWithdrawnSheet ? withdrawnError : null;
  const tableFailure = toLoadFailure(tableError);
  /**
   * 마지막으로 표에 그린 행. 명단을 바꿔 새 기수 페이지를 읽는 동안 표 높이가 줄었다 늘며 화면이 튀지 않게,
   * 이 행을 흐리게 하고 누를 수 없게(inert) 한 채 잠깐 둔다. 새 페이지가 오면 바로 바꾼다.
   */
  const [heldRows, setHeldRows] = useState<readonly ClubMember[]>([]);
  /** 보고 있는 명단을 다 읽었는지. 탈동 명단은 고른 쪽을 받아야 다 읽은 것이다.
   * 다른 기수를 못 읽어 행을 비운 뒤 다시 시도하는 중이면, 남아 있는 이전 기수 페이지는 읽은 것으로 보지 않는다. */
  const isSheetLoaded = isPagedSheet
    ? currentPage !== null && !(isTermSwitching && heldRows.length === 0)
    : isWithdrawnSheet
      ? withdrawnData?.page === withdrawnPage
      : true;
  /** 표의 상태. */
  const tableStatus = tableError ? 'error' : isSheetLoaded ? 'ready' : 'loading';
  /** 처음 한 번이라도 명단을 다 읽었는지. 처음 읽을 때만 위에 읽는 중 안내를 둔다. */
  const [hasLoaded, setHasLoaded] = useState(false);
  if (!hasLoaded && tableStatus === 'ready') setHasLoaded(true);
  const loadStatus = hasLoaded ? 'ready' : 'loading';
  /** 탈동 명단의 쪽 수(사람이 없어도 1쪽). 다른 명단은 쪽으로 나누지 않는다. */
  const withdrawnPageCount = Math.max(1, withdrawnData?.totalPages ?? 1);
  // 수정으로 보고 있던 마지막 쪽이 비면 남아 있는 마지막 쪽으로 맞춘다.
  if (isWithdrawnSheet && tableStatus === 'ready' && withdrawnPage > withdrawnPageCount) {
    setWithdrawnPage(withdrawnPageCount);
  }
  /** 표에 그릴 행. 탈동 명단은 서버가 나눠 준 그 쪽의 사람이다. */
  const visibleMembers = filteredMembers;
  if (tableStatus === 'ready' && heldRows !== visibleMembers) setHeldRows(visibleMembers);
  /** 다른 명단의 기수 페이지를 읽는 중이라 이전 행을 흐리게 보여 주는 중인지. */
  const isSheetSwitching = tableStatus === 'loading' && heldRows.length > 0;
  /** 같은 명단·기수를 다시 읽다 실패해 앞서 받은 행을 그대로 보이는 중인지. */
  const hasStaleRows = tableStatus === 'error' && isSheetLoaded && !isTermSwitching;
  // 못 읽어 안내로 바뀐 뒤 다시 시도할 때 앞 명단의 행이 되살아나지 않게 비운다.
  const isTableReplaced = tableStatus === 'error' && !hasStaleRows;
  if (isTableReplaced && heldRows.length > 0) setHeldRows([]);
  const isRowsShown = tableStatus === 'ready' || hasStaleRows;
  const shownRows = isRowsShown ? visibleMembers : heldRows;
  /** 이전 행 없이 읽는 중이면 표 안에 읽는 중 안내 한 줄을 둔다(처음 읽을 때는 위 안내만 쓴다). */
  const isLoadingRowShown = tableStatus === 'loading' && !isSheetSwitching;
  // 번호 열과 상세 열 앞의 빈 칸까지 센다.
  const columnCount =
    2 +
    BASE_COLUMN_COUNT +
    Number(hasTrackColumn) +
    Number(hasOperatorColumn) +
    Number(hasStatusColumn);
  // 명단마다 빠지는 열이 있어, 지금 보이는 열만 남긴다. width는 끌기 전 기본 너비다.
  const tableColumns = [
    { id: 'index', label: '#', width: 'w-[42px]' },
    { id: 'name', label: '이름', width: 'w-[120px]' },
    { id: 'term', label: '기수', width: 'w-[80px]' },
    ...(hasTrackColumn ? [{ id: 'track', label: '부문', width: 'w-[100px]' }] : []),
    { id: 'parallelTrack', label: '병행 부문', width: 'w-[100px]' },
    ...(hasOperatorColumn ? [{ id: 'operator', label: '운영진', width: 'w-[120px]' }] : []),
    ...(hasStatusColumn ? [{ id: 'status', label: '활동 상태', width: 'w-[90px]' }] : []),
    { id: 'email', label: '이메일', width: '' },
    { id: 'phone', label: '연락처', width: 'w-[130px]' },
    { id: 'birthDate', label: '생년월일', width: 'w-[100px]' },
    { id: 'university', label: '대학교', width: 'w-[130px]' },
    { id: 'major', label: '전공', width: 'w-[130px]' },
    { id: 'actions', label: '상세', width: 'w-[58px] min-w-[58px]' },
  ];
  // 탈동 명단은 쪽이 바뀌어도 번호가 이어진다. 다음 쪽을 읽는 동안 남은 행은 그 행을 받은 쪽의 번호를 쓴다.
  const numberOffset =
    isWithdrawnSheet && withdrawnData ? (withdrawnData.page - 1) * withdrawnData.size : 0;
  const resize = useColumnResize({
    columnIds: tableColumns.map((column) => column.id),
    // 상세 열을 58px로 고정하면서 이름을 바꿔, 고정 전에 끌어 저장한 관리 열 너비(88px 등)를 읽지 않게 한다.
    storageKey: 'boaz_table_columns:club-members:v3',
  });
  /** 다 읽었을 때의 패널 제목. 기수 페이지가 있는 명단은 읽어 온 기수를 앞에 붙인다(예: '25기 수료기수 목록'). */
  const settledTitle =
    // 다른 기수를 읽지 못했거나 다시 시도하는 중이면 이전 기수 번호를 붙이지 않는다.
    sheetItem &&
    isPagedSheet &&
    currentPage &&
    currentPage.term !== null &&
    !(isTermSwitching && tableStatus !== 'ready')
      ? `${currentPage.term}기 ${sheetLabelOf(sheetItem, currentPage.term)}`
      : (sheetItem?.label ?? '');
  /**
   * 마지막으로 다 읽었을 때의 제목과 기수 페이지. 명단을 바꿔 읽는 동안 제목이 '수료기수 목록' →
   * '25기 수료기수 목록'처럼 두 번 바뀌고 기수 번호가 비었다 차며 튀지 않게, 흐리게 둔 표(heldRows)처럼
   * 이전 것을 그대로 두었다가 새 페이지가 오면 한 번에 바꾼다.
   */
  const [heldView, setHeldView] = useState<{
    title: string;
    page: ClubMemberTermPage | null;
  }>({ title: '', page: null });
  if (
    tableStatus === 'ready' &&
    (heldView.title !== settledTitle || heldView.page !== currentPage)
  ) {
    setHeldView({ title: settledTitle, page: currentPage });
  }
  if (isTableReplaced && heldView.title !== '') setHeldView({ title: '', page: null });
  const isViewHeld = tableStatus === 'loading';
  /** 오른쪽 패널 제목. 같은 명단에서 다른 기수를 고르면 그 기수의 행이 올 때 함께 바뀐다. */
  const panelTitle = (isViewHeld && heldView.title) || settledTitle;
  /** 기수 필터가 기준으로 삼는 기수 페이지. 다른 명단을 읽는 동안에는 이전 명단의 것을 그대로 둔다. */
  const pagerPage = currentPage ?? (isViewHeld ? heldView.page : null);
  /** 기수 필터의 선택지. terms는 큰 기수(최근)부터다. */
  const pageTerms = pagerPage?.terms ?? [];
  /** 기수 필터에서 고른 것으로 보일 기수. 다른 기수를 읽는 중에는 고른 기수를 먼저 보여 준다. */
  const displayedTerm = pageTerm ?? pagerPage?.term ?? null;
  /** 빈 기수 페이지 안내에 쓰는 명단 이름('활동기수', '수료기수', '분석' 등 그 기수의 부문 이름). */
  const pagedSheetName = sheetItem
    ? sheetLabelOf(sheetItem, displayedTerm).replace(' 목록', '')
    : '';

  return (
    <div className="space-y-6">
      {/* 처음 읽을 때만 위에 알린다. 명단을 바꿔 읽는 중에는 이 줄이 끼어들어 아래가 밀리지 않게
          표 안에서 알린다. */}
      {tableStatus !== 'error' && loadStatus === 'loading' && (
        <p
          role="status"
          className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500"
        >
          동아리원 정보를 불러오는 중입니다.
        </p>
      )}
      {/* 1. 상단 제목 영역 */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text="동아리원 명단" />
        </h1>
        {/* 추가는 활동기수 목록에서, 기수 수료 처리는 수료기수 목록에서 한다. */}
        <div className="flex shrink-0 items-center gap-2">
          {sheet === 'active' && (
            <MemberCreateButton
              label="동아리원 추가"
              blockReason={createBlock}
              onClick={openCreate}
              disabled={loadStatus !== 'ready'}
            />
          )}
          {sheet === 'completed' && (
            <MemberCreateButton
              label="수료기수 추가"
              blockReason={activeWriteBlock}
              onClick={() => setIsCompletionOpen(true)}
              disabled={loadStatus !== 'ready'}
            />
          )}
        </div>
      </div>
      {focusError !== null && (
        <LoadFailureNotice
          failure={toLoadFailure(focusError)}
          title="지정한 회원을 불러오지 못했습니다."
          onRetry={() => {
            setFocusError(null);
            setFocusAttempt((value) => value + 1);
          }}
        />
      )}
      {/* 2. 명단 목록(왼쪽)과 고른 명단의 표(오른쪽). 권한 관리 화면과 같은 분할 화면이다. */}
      <SplitView
        listLabel="동아리원 명단 목록"
        list={
          <div className="space-y-4">
            <section className="space-y-2" aria-labelledby="members-all-heading">
              <h2 id="members-all-heading" className={LIST_SECTION_TITLE}>
                전체 동아리원
              </h2>
              <ul className="space-y-2">
                {ALL_TRACK_SHEETS.map((item) => (
                  <li key={item.id}>
                    <SplitListItem
                      label={item.label}
                      isSelected={sheet === item.id}
                      onSelect={() => changeSheet(item.id)}
                    />
                  </li>
                ))}
              </ul>
            </section>

            <section className="space-y-2" aria-labelledby="members-track-heading">
              <h2 id="members-track-heading" className={LIST_SECTION_TITLE}>
                부문별
              </h2>
              <ul className="space-y-2">
                {TRACK_SHEETS.map((item) => (
                  <li key={item.id}>
                    <SplitListItem
                      label={item.label}
                      isSelected={sheet === item.id}
                      onSelect={() => changeSheet(item.id)}
                    />
                  </li>
                ))}
              </ul>
            </section>

            <section className="space-y-2" aria-labelledby="members-withdrawn-heading">
              <h2 id="members-withdrawn-heading" className={LIST_SECTION_TITLE}>
                탈동
              </h2>
              <SplitListItem
                label="탈동"
                isSelected={sheet === 'withdrawn'}
                onSelect={() => changeSheet('withdrawn')}
              />
            </section>
          </div>
        }
        isOpen={sheetItem !== null}
        panelTitle={panelTitle}
      >
        {/* 검색·필터. 탈동 명단에는 두지 않는다. 활동기수·수료기수 목록은 부문, 부문 명단은 활동 상태로
            받은 기수 페이지 안에서 거른다. 기수는 표 아래 기수 번호로 고르므로 기수 필터가 없다. */}
        {!isWithdrawnSheet && (
          <div className="flex justify-end">
            <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
              {/* 기수 필터. 한 번에 한 기수씩 서버에서 읽으므로 '전체'가 없고, 첫 선택지가 가장 최근 기수다.
                  그 명단에 사람이 아예 없으면(기수가 없으면) 뺀다. */}
              {isPagedSheet && pageTerms.length > 0 && (
                <FilterDropdown<string>
                  ariaLabel="기수 필터"
                  title={`${pageTerms[0]}기`}
                  value={displayedTerm === null ? '' : String(displayedTerm)}
                  options={pageTerms.map((term) => ({ value: String(term), label: `${term}기` }))}
                  onChange={(term) => setPageTerm(Number(term))}
                />
              )}
              {hasTrackColumn && (
                <FilterDropdown<Track | 'ALL'>
                  ariaLabel="부문 필터"
                  title="부문"
                  value={filter.track}
                  options={[{ value: 'ALL', label: '전체' }, ...TRACK_FILTER_OPTIONS]}
                  onChange={(track) => setFilter((current) => ({ ...current, track }))}
                />
              )}
              {hasStatusColumn && (
                <FilterDropdown<ClubMemberStatus | 'ALL'>
                  ariaLabel="활동 상태 필터"
                  title="활동 상태"
                  value={filter.status}
                  options={[{ value: 'ALL', label: '전체' }, ...TRACK_STATUS_OPTIONS]}
                  onChange={(status) => setFilter((current) => ({ ...current, status }))}
                />
              )}
              <SearchInput
                ariaLabel="이름, 이메일, 연락처 검색"
                value={filter.query}
                onChange={(query) => setFilter((current) => ({ ...current, query }))}
              />
            </FadeScrollRow>
          </div>
        )}

        {tableFailure && hasStaleRows && (
          <InlineLoadFailure
            failure={tableFailure}
            title={
              savedView === viewKey
                ? '저장은 됐지만 동아리원 명단을 다시 불러오지 못했습니다. 화면이 최신이 아닐 수 있습니다.'
                : '동아리원 명단을 다시 불러오지 못했습니다.'
            }
            onRetry={reload}
          />
        )}

        {/* 동아리원 표. 읽지 못했고 보일 행이 없으면 표 대신 안내를 둔다. */}
        {tableFailure && !hasStaleRows ? (
          <LoadFailureNotice
            failure={tableFailure}
            title="동아리원 명단을 불러오지 못했습니다."
            onRetry={reload}
          />
        ) : (
          <div
            aria-busy={isTermSwitching || isSheetSwitching}
            // 패널(SplitView)에 남은 높이까지만 줄어든다(shrink!). 창 높이가 낮아도 패널과 표가 함께 스크롤되지 않는다.
            className="flex min-h-56 shrink! flex-col overflow-hidden rounded-md border border-slate-200 bg-white"
          >
            {/* 머리 줄은 위에 고정한다. */}
            {/* 가로 끝에서 튕기면(트랙패드 바운스) 붙여 둔 상세 열까지 밀렸다 돌아오므로 가로 튕김을 끈다. */}
            <ScrollTableBox className="overscroll-x-none">
              <table
                className={`w-full min-w-[1312px] border-collapse text-sm ${NO_FILL_AFTER_CLASS}`}
                // 상세 앞 빈 칸(aria-hidden)은 열로 세지 않게, 화면 읽기 프로그램에 실제 열 수와 상세 열 번호를 알린다.
                aria-colcount={tableColumns.length}
                style={resize.tableStyle}
              >
                <thead>
                  <tr className="h-12 divide-x divide-slate-200 border-b border-slate-200">
                    {tableColumns.map((column) => (
                      <Fragment key={column.id}>
                        {column.id === 'actions' && (
                          <th aria-hidden="true" className={FILL_TH_CLASS} />
                        )}
                        <ResizableTh
                          resize={resize}
                          columnId={column.id}
                          label={column.label}
                          isFixedWidth={column.id === 'actions' || column.id === 'index'}
                          aria-colindex={column.id === 'actions' ? tableColumns.length : undefined}
                          className={
                            column.id === 'actions'
                              ? `${DETAIL_TH_CLASS} ${column.width}`
                              : `${TH_CLASS} ${column.width}`
                          }
                        />
                      </Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody
                  inert={isSheetSwitching}
                  className={`divide-y divide-slate-200 ${isSheetSwitching ? 'opacity-50' : ''}`}
                >
                  {loadStatus !== 'ready' ? null : isLoadingRowShown ? (
                    <tr>
                      <td
                        colSpan={columnCount}
                        className="py-10 text-center text-sm text-[#4b4d52]"
                      >
                        동아리원 정보를 불러오는 중입니다.
                      </td>
                    </tr>
                  ) : isRowsShown && isPagedSheet && pageMembers?.length === 0 ? (
                    <tr>
                      <td colSpan={columnCount}>
                        <EmptyState
                          variant="table"
                          title={
                            currentPage?.term == null
                              ? `등록된 ${pagedSheetName} 동아리원이 없습니다.`
                              : `등록된 ${currentPage.term}기 ${pagedSheetName} 동아리원이 없습니다.`
                          }
                        />
                      </td>
                    </tr>
                  ) : isRowsShown && filteredMembers.length === 0 ? (
                    <tr>
                      <td colSpan={columnCount}>
                        {isMemberFiltered ? (
                          <EmptyState
                            variant="filtered"
                            title="조건에 맞는 동아리원이 없습니다."
                            onReset={() => setFilter(EMPTY_FILTER)}
                          />
                        ) : (
                          <EmptyState variant="table" title="등록된 동아리원이 없습니다." />
                        )}
                      </td>
                    </tr>
                  ) : (
                    shownRows.map((member, index) => (
                      <tr
                        key={member.id}
                        id={`member-row-${member.id}`}
                        className={`group h-12 divide-x divide-slate-200 transition-colors ${
                          freshBadgeIds.has(member.id) ? 'bg-slate-100' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className={`${TD_CLASS} tabular-nums`}>{numberOffset + index + 1}</td>
                        <FadeTd className={`${TD_CLASS} font-semibold text-slate-900`}>
                          <FadeOverflowText text={displayNameOf(member.name, member.nameSuffix)} />
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS} tabular-nums`}>{member.term}기</FadeTd>
                        {hasTrackColumn && (
                          <FadeTd className={`${TD_CLASS}`}>
                            <FadeOverflowText text={getTrackLabel(member.track, member.term)} />
                          </FadeTd>
                        )}
                        <FadeTd className={`${TD_CLASS}`}>
                          <FadeOverflowText
                            text={
                              member.parallelTrack
                                ? getTrackLabel(member.parallelTrack, member.term)
                                : EMPTY_CELL
                            }
                          />
                        </FadeTd>
                        {hasOperatorColumn && (
                          <FadeTd className={`${TD_CLASS}`}>
                            <FadeOverflowText text={operatorLabelOf(member)} />
                          </FadeTd>
                        )}
                        {hasStatusColumn && (
                          <FadeTd className={`${TD_CLASS} ${STATUS_TEXT[member.status]}`}>
                            <FadeOverflowText text={CLUB_MEMBER_STATUS_LABELS[member.status]} />
                          </FadeTd>
                        )}
                        <FadeTd className={`${TD_CLASS}`}>
                          <FadeOverflowText text={member.email || EMPTY_CELL} />
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS} tabular-nums`}>
                          <FadeOverflowText
                            text={member.phone ? formatPhone(member.phone) : EMPTY_CELL}
                          />
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS} tabular-nums`}>
                          {member.birthDate ?? EMPTY_CELL}
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS}`}>
                          <FadeOverflowText text={member.university || EMPTY_CELL} />
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS}`}>
                          <FadeOverflowText text={member.major || EMPTY_CELL} />
                        </FadeTd>
                        <td aria-hidden="true" className={FILL_TD_CLASS} />
                        <td className={DETAIL_TD_CLASS} aria-colindex={tableColumns.length}>
                          <div className="flex items-center justify-center gap-1">
                            <Tooltip label="동아리원 정보" align="end">
                              <button
                                type="button"
                                onClick={() => openEdit(member)}
                                aria-label={`${displayNameOf(member.name, member.nameSuffix)} 정보`}
                                className={ICON_BTN}
                              >
                                <ChevronRight size={16} aria-hidden="true" />
                              </button>
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ScrollTableBox>
          </div>
        )}

        {/* 탈동 명단의 쪽 넘김. 한 쪽뿐이어도 자리를 남겨, 쪽 수가 바뀔 때 화면이 튀지 않게 한다. */}
        {isWithdrawnSheet && withdrawnData !== null && (
          <Pagination
            page={withdrawnPage}
            totalPages={withdrawnPageCount}
            onChange={setWithdrawnPage}
            className={PAGER_BAR}
          />
        )}
      </SplitView>

      {isCompletionOpen && (
        <TermCompletionDialog
          onClose={() => setIsCompletionOpen(false)}
          onCompleted={() => {
            setIsCompletionOpen(false);
            setSavedView(viewKey);
            reload();
          }}
        />
      )}

      {/* 동아리원 추가·정보 팝업. 콘텐츠 관리 편집 창(프로젝트 수정 등)과 같은 틀·칸 모양이고, 잘못 등록한 회원 삭제도 이 창 바닥 왼쪽에서 한다. */}
      {form && (
        <Dialog
          title={isCreating ? '동아리원 추가' : '동아리원 정보'}
          onClose={requestCloseModal}
          width="2xl"
          footer={
            <EditDialogFooter
              isSaving={isSaving || withdrawingId !== null}
              isNew={isCreating}
              isChanged={isFormChanged}
              isSaveBlocked={saveBlock !== null}
              isDeleteBlocked={deleteBlock !== null}
              onCancel={requestCloseModal}
              onSave={() => void saveMember()}
              onDelete={editingMember ? () => void handleDeleteMember(editingMember) : undefined}
            />
          }
        >
          {/* 입력칸에서 Enter를 누르면 저장 버튼과 같이 저장한다(수정 창은 바꾼 값이 있을 때만). */}
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (isCreating || isFormChanged) void saveMember();
            }}
          >
            {/* 활동 상태를 바꾸면 이유가 달라질 수 있어 화면 낭독기에도 알린다. */}
            <p role="status" className="text-xs text-slate-500 not-empty:mb-3">
              {saveBlock ?? (deleteBlock && `삭제할 수 없습니다. ${deleteBlock}`)}
            </p>
            {/* 저장 중에 받은 입력이 요청에 실리지 않은 채 사라지지 않도록 입력을 잠근다. 권한이 없으면 보기만 한다. */}
            <fieldset
              disabled={isSaving || withdrawingId !== null || isReadOnly}
              className={`grid min-w-0 gap-x-3 gap-y-3 border-0 p-0 text-xs sm:grid-cols-2 ${isReadOnly ? '[&_input]:bg-slate-50' : ''}`}
            >
              {/* 활동기수 회원의 이름·기수·부문은 보기만 한다(서버도 고치면 409 MEMBER_IDENTITY_LOCKED). */}
              {isIdentityLocked ? (
                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                  {(
                    [
                      ['member-name-view', '이름', form.name],
                      ['member-term-view', '기수', `${form.term}기`],
                      ['member-track-view', '부문', getTrackLabel(form.track, form.term)],
                    ] as const
                  ).map(([id, label, value]) => (
                    <div key={id} className="min-w-0">
                      <span id={id} className={EDIT_FIELD_LABEL}>
                        {label}
                      </span>
                      <p aria-labelledby={id} className={FIELD_READONLY}>
                        <span className="truncate">{value}</span>
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                  <FormField
                    label="이름"
                    isRequired
                    inputId="member-name"
                    error={formErrors.name}
                    errorId="member-name-error"
                  >
                    <input
                      id="member-name"
                      className={inputClassOf(formErrors.name)}
                      value={form.name}
                      placeholder="이름 입력"
                      onChange={(event) => {
                        updateForm({ name: event.target.value });
                        clearFormError('name');
                      }}
                      aria-invalid={formErrors.name ? true : undefined}
                      aria-describedby={formErrors.name ? 'member-name-error' : undefined}
                    />
                  </FormField>
                  <FormField
                    label="기수"
                    isRequired
                    inputId="member-term"
                    error={formErrors.term}
                    errorId="member-term-error"
                  >
                    <input
                      id="member-term"
                      // type="number"의 위아래 화살표를 없애려고 글자 입력칸을 쓴다(프로젝트 수정 창과 같음).
                      type="text"
                      inputMode="numeric"
                      className={inputClassOf(formErrors.term)}
                      value={String(form.term)}
                      placeholder="기수 입력"
                      onChange={(event) => {
                        updateForm({ term: Number(event.target.value.replace(/\D/g, '')) });
                        clearFormError('term');
                      }}
                      aria-invalid={formErrors.term ? true : undefined}
                      aria-describedby={formErrors.term ? 'member-term-error' : undefined}
                    />
                  </FormField>
                  <FormField label="부문" isRequired>
                    <SelectDropdown<Track>
                      ariaLabel="부문"
                      value={form.track}
                      options={trackOptionsOf(form.term)}
                      onChange={(track) => updateForm({ track })}
                      buttonClassName={FIELD_SELECT}
                    />
                  </FormField>
                </div>
              )}
              {editingMember && (
                <div>
                  <span id="member-operator-label" className={EDIT_FIELD_LABEL}>
                    운영진
                  </span>
                  {/* 보기만 한다. 운영진 팀·팀장은 권한 관리에서 정한다(백엔드 협의 2026-11-05). */}
                  <p aria-labelledby="member-operator-label" className={FIELD_READONLY}>
                    <ReadonlyValue value={operatorLabelOf(editingMember)} />
                  </p>
                </div>
              )}
              {editingMember && (
                <div>
                  <span id="member-parallel-label" className={EDIT_FIELD_LABEL}>
                    병행 부문
                  </span>
                  {/* 보기만 한다. 병행 부문은 반기 관리의 반기 명단에서 정한다. */}
                  <p aria-labelledby="member-parallel-label" className={FIELD_READONLY}>
                    <ReadonlyValue
                      value={
                        editingMember.parallelTrack
                          ? getTrackLabel(editingMember.parallelTrack, editingMember.term)
                          : EMPTY_CELL
                      }
                    />
                  </p>
                </div>
              )}
              <FormField label="활동 상태" isRequired>
                <SelectDropdown<ClubMemberStatus>
                  ariaLabel="활동 상태"
                  value={form.status}
                  options={isCreating ? CREATE_STATUS_OPTIONS : STATUS_OPTIONS}
                  onChange={(status) => updateForm({ status })}
                  buttonClassName={FIELD_SELECT}
                />
              </FormField>
              <FormField
                label="이메일"
                inputId="member-email"
                error={formErrors.email}
                errorId="member-email-error"
              >
                <input
                  id="member-email"
                  type="email"
                  className={inputClassOf(formErrors.email)}
                  value={form.email}
                  placeholder="이메일 입력"
                  onChange={(event) => {
                    updateForm({ email: event.target.value });
                    clearFormError('email');
                  }}
                  aria-invalid={formErrors.email ? true : undefined}
                  aria-describedby={formErrors.email ? 'member-email-error' : undefined}
                />
              </FormField>
              <FormField
                label="연락처"
                inputId="member-phone"
                error={formErrors.phone}
                errorId="member-phone-error"
              >
                <input
                  id="member-phone"
                  inputMode="tel"
                  placeholder="01012345678"
                  className={inputClassOf(formErrors.phone)}
                  value={form.phone}
                  onChange={(event) => {
                    updateForm({ phone: event.target.value });
                    clearFormError('phone');
                  }}
                  aria-invalid={formErrors.phone ? true : undefined}
                  aria-describedby={formErrors.phone ? 'member-phone-error' : undefined}
                />
              </FormField>
              <FormField
                label="생년월일"
                error={formErrors.birthDate}
                errorId="member-birthDate-error"
              >
                {/* 비우면 null로 보낸다(빈 문자열은 서버가 400으로 막는다). */}
                <DatePickerField
                  id="member-birthDate"
                  ariaLabel="생년월일"
                  value={form.birthDate ?? ''}
                  onChange={(birthDate) => updateForm({ birthDate: birthDate || null })}
                  onValidityChange={(_isValid, error) => {
                    birthDateTextError.current = error;
                    clearFormError('birthDate');
                  }}
                  max={todayKst()}
                  errorId={formErrors.birthDate ? 'member-birthDate-error' : undefined}
                />
              </FormField>
              <FormField label="대학교" inputId="member-university">
                <input
                  id="member-university"
                  className={FIELD_INPUT}
                  value={form.university}
                  placeholder="대학교 입력"
                  onChange={(event) => updateForm({ university: event.target.value })}
                />
              </FormField>
              <FormField label="전공" inputId="member-major">
                <input
                  id="member-major"
                  className={FIELD_INPUT}
                  value={form.major}
                  placeholder="전공 입력"
                  onChange={(event) => updateForm({ major: event.target.value })}
                />
              </FormField>
            </fieldset>
            {/* 칸이 여럿인 form은 제출 버튼이 있어야 Enter로 제출된다. 보이는 저장 버튼은 창 바닥(footer)에 있다. */}
            <button type="submit" hidden tabIndex={-1} />
          </form>
        </Dialog>
      )}
    </div>
  );
}
