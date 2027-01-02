import { fetchSeasonIdOfTerm, fetchSeasonWeeks } from '@/entities/cohort/api/seasonApi';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import * as Popover from '@radix-ui/react-popover';
import {
  Activity,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { readStorage, removeStorage, writeStorage } from '@/shared/lib/storage';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronRight,
  Download,
  Folder,
  MoreHorizontal,
  Rocket,
  RotateCcw,
  Settings,
  X,
} from 'lucide-react';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';

import type { AttendanceState } from '@/entities/attendance/model/types';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';
import {
  defaultWeekNum,
  isHeldWeek,
  weekStatusOf,
  type WeekInfo,
} from '@/entities/attendance/model/week';
import {
  baseTeamId,
  getStudyCell,
  studyDisplayName,
  type AttendanceChange,
  type CreateAdvTeamInput,
} from '@/entities/study-team/model/db';
import type { Member, StudyTeamInfo } from '@/entities/study-team/model/types';
import {
  PLANNED_SESSIONS_MAX,
  PLANNED_SESSIONS_MIN,
  type CreateStudyGroupInput,
} from '@/entities/study-team/model/groupDto';
import { useSeasonRoster } from '@/entities/cohort/model/useSeasonRoster';
import {
  getTrackLabel,
  groupByTrack,
  TRACKS,
  trackLabelOf,
  type Track,
} from '@/entities/track/model/track';

import {
  advTrackName,
  advTrackOfViewId,
  advTrackViewId,
  advTrackViewTitle,
  isAdvDirectWeek,
  isAdvTrackWeekCorrectable,
  withTeamTrack,
} from '../model/advTrackView';
import {
  matrixCsvColumns,
  studyCsvColumns,
  type MatrixCsvKind,
  type StudyCsvKind,
} from '../model/attendanceCsvColumns';
import {
  isWeekColumn,
  matrixColumns,
  studyTeamColumns,
  weekRosterColumns,
  type MatrixColumnKind,
  type StudyTeamColumnKind,
  type TableColumn,
  type WeekRosterColumnKind,
  type WeekTableColumn,
} from '../model/attendanceTableColumns';
import { shouldShowConcurrentColumn } from '../model/baseAttendanceConcurrent';
import { defaultStatusColWidth } from '../model/tableColumnWidths';
import { useLoaded } from '@/shared/lib/useLoaded';
import { fetchAppliedScoreRule } from '@/entities/score-rule/api/scoreRuleApi';
import { regularRuleNotes } from '@/entities/score-rule/model/attendanceScore';
import { useSplitRatio } from '@/shared/lib/useSplitRatio';
import { MODAL_SURFACE } from '@/shared/ui/modalStyles';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { DialogOverlay } from '@/shared/ui/dialog/DialogOverlay';
import { StatusSegment } from '@/shared/ui/StatusSegment';
import { nameColumnWidth } from '@/shared/ui/table/nameColumn';
import { StudyReasonDialog } from './StudyReasonDialog';
import { CountValue } from '@/entities/attendance/ui/CountValue';
import {
  BODY_CELL,
  COUNT_BG,
  COUNT_HEAD_BG,
  NAME_CELL,
  NARROW_BODY_CELL,
  NUMBER_CELL,
  pairRowClass,
  ROW_CLASS,
  STATUS_CELL,
  TEXT_BODY,
  TOTAL_BG,
} from '@/shared/ui/table/tableStyles';
import { useFillColumnResize } from './useFillColumnResize';
import {
  EDIT_FIELD_LABEL,
  FIELD_INPUT,
  MENU_DANGER,
  PILL_BTN,
  PILL_DANGER,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';
import { StepperInput } from '@/shared/ui/field/StepperInput';
import { Tooltip } from '@/shared/ui/Tooltip';
import { alertApiError } from '@/shared/lib/alertApiError';
import { DISCARD_INPUT_MESSAGE } from '@/shared/lib/leaveGuard';
import { useToast } from '@/shared/ui/useToast';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import {
  ExpandButton,
  SPLIT_PANEL_ENTER,
  SPLIT_PANEL_EXPAND,
  SplitDivider,
} from '@/shared/ui/SplitView';
import { CreateButton } from '@/shared/ui/CreateButton';
import { PdfPreviewModal } from '@/shared/ui/PdfPreviewModal';
import {
  applyMemberSelectionChanges,
  diffMemberSelection,
  EMPTY_MEMBER_SELECTION,
  type MemberSelection,
  type MemberSelectionChanges,
} from '@/entities/user/model/lib';
import { FieldError } from '@/shared/ui/field/FieldError';
import type { UserProfile } from '@/entities/user/model/types';
import { fetchSeasonScores } from '@/entities/attendance/api/seasonScoreApi';
import {
  approveStudySubmission,
  fetchStudySubmissionDetail,
  type StudySubmissionEvidence,
} from '@/entities/attendance/api/studySubmissionReviewApi';
import { fetchAdvSubmissionDetail } from '@/entities/attendance/api/advAttendanceApi';
import { ApiError, isApiError } from '@/shared/api/apiError';
import {
  saveStudyCell,
  type SaveStudyCellRequest,
  type StudyRow,
} from '@/entities/attendance/api/studyAttendanceApi';
import { fetchAttendanceScores } from '@/entities/attendance/api/attendanceApi';
import { cohortLabelOf, cohortsOf, isPastCohort } from '@/entities/cohort/model/lib';
import type { SemesterDto } from '@/entities/cohort/model/dto';
import { CohortSelect } from '@/entities/cohort/ui/CohortSelect';
import {
  changedRecordCountOf,
  directRecordCountOf,
  isSameApproval,
  needsApprovalReason,
  needsLateReason,
  type SubmissionDetail,
} from '../model/studyApproval';
import { useStudySheet } from '../model/useStudySheet';
import { buildStudyAttendance, buildStudyView } from '../model/studyView';
import { buildBaseTrackTeams } from '../model/baseAttendanceCreate';
import {
  baseCellRequest,
  canEditBaseCell,
  baseSheetAttendees,
  baseSheetDates,
  baseSheetWeeks,
  buildBaseAttendance,
  defaultBasePeriod,
} from '../model/baseSheetView';
import {
  baseMemberScores,
  memberScoreKey,
  memberScoreOf,
  type MemberScore,
} from '../model/memberScores';
import { useBaseSheet } from '../model/useBaseSheet';
import {
  advCellRequest,
  advEditModeOf,
  advMissingCells,
  advSheetAttendees,
  advSheetDates,
  advSheetWeeks,
  advTeamOf,
  buildAdvAttendance,
  editableAdvMember,
  missingCellKey,
  recordedStatusOf,
} from '../model/advSheetView';
import { SCREEN_STATUS_OF } from '../model/sheetRecords';
import { useAdvDashboard, useAdvSheet } from '../model/useAdvSheet';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { BLANK_CELL, downloadCsv } from '@/shared/lib/csv';
import {
  attendedCountValue,
  concurrentLabel,
  concurrentValue,
  countValue,
  EXPORT_ATTEND_STATUS_CODE,
  leaderValue,
  nameValue,
  studyScoreValue,
  studyTypeValue,
  termValue,
  trackValue,
  weekStatusValue,
  type AttendanceExportRow,
} from '../model/attendanceExportValues';
import {
  ATTEND_STATUS_TEXT,
  EXPORT_STATUS_TEXT,
} from '@/entities/attendance/ui/attendStatusTextClass';
import { buildAttendanceCsv, type CsvColumn } from '../model/attendanceCsv';
import { CATEGORY_TITLES } from '../model/categoryTitles';
import { AttendancePeriodTabs } from './AttendancePeriodTabs';
import { AttendanceTableHead } from './AttendanceTableHead';
import { advMemberCandidates } from '../model/advCandidates';
import { BaseAttendanceCreateModal } from './BaseAttendanceCreateModal';
import { SelectedStudyMembers } from './SelectedStudyMembers';
import { ScoreValue } from '@/entities/attendance/ui/ScoreValue';
import { StudyMemberPicker } from './StudyMemberPicker';
import { useGroupSettings } from '../model/useGroupSettings';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { EditToggleButton } from '@/entities/attendance/ui/EditToggleButton';
import { ATTEND_STATUS_STYLES } from '@/entities/attendance/ui/attendStatusButtonClass';

import {
  STUDY_SCORE_VIEW_TITLES,
  studyMemberScore,
  type StudyScoreView,
} from '../model/studyScoreView';
import { StudyScoreSummary } from './StudyScoreSummary';
import { StudyHeldOnDialog } from './StudyHeldOnDialog';

/** 생성 창의 종류·부문 선택 칸. 회색 바탕 안에서 고른 칸만 흰색으로 떠 보인다(화면 위 ADV 부문 필터와 같은 모양). */
const SEGMENT_BUTTON =
  'whitespace-nowrap rounded-md border px-2 py-1 text-xs font-bold transition-all';
const SEGMENT_ON = 'border-slate-300 bg-slate-100 text-slate-950';
const SEGMENT_OFF =
  'cursor-pointer border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800';

const loadAdvSubmission = (submissionId: string): Promise<SubmissionDetail> =>
  fetchAdvSubmissionDetail(Number(submissionId));

const loadSeasonIdOfTerm = (baseTermKey: string): Promise<number> =>
  fetchSeasonIdOfTerm(Number(baseTermKey));

async function loadMenmenPlannedSessions(baseTermKey: string): Promise<number> {
  const weeks = await fetchSeasonWeeks(await fetchSeasonIdOfTerm(Number(baseTermKey)));
  return weeks.filter(
    (week) =>
      week.periodType === 'VACATION' && !week.isVoid && week.activityWeekNos.STUDY_VACATION != null,
  ).length;
}

/** 출결 표 위·아래 영역 높이(px, ScrollTableBox). 만들기 버튼을 주차 줄로 옮긴 뒤, 표 아래 끝이 패널 안쪽 여백에 닿도록 다시 쟀다. */
const INTERNAL_TABLE_RESERVED_PX = 390;
/** 확장 때 숨기는 머리 줄·주차 줄·버튼 줄 높이 합(약). */
const EXPANDED_SAVED_PX = 170;
/** 확장 때 패널 안에 다시 넣는 주차 줄 높이(약). */
const WEEK_BAR_PX = 60;
/** 개별 주차 표 위의 버튼 줄 높이(간격 포함). 수정·승인 버튼이 없으면 이 줄도 없다. */
const WEEK_ACTIONS_PX = 53;
/** 이 줄 수까지는 표 상자를 줄이지 않는다(머리 줄을 더해도 낮은 화면의 최소 높이 14rem 안팎). */
const SHORT_TABLE_ROWS = 5;

/** 표에 보이는 부문 이름. 그 사람 기수로 고른다(28기부터 분석은 AI). */
const trackNameOf = (
  track: string | null | undefined,
  term: number | string | null | undefined,
): string => trackLabelOf(track, term == null || term === '' ? null : Number(term)) ?? '';

/** 좁은 묶음·필터 칸의 부문 이름. 엔지니어링만 '엔지'로 줄인다. */
const shortTrackName = (track: Track, cohort: number): string =>
  track === 'ENGINEERING' ? '엔지' : getTrackLabel(track, cohort);

export type InternalCategory = 'SESSION' | 'STUDY' | 'ADV';

/** 낱말 뒤에 붙는 '로'·'으로'. 받침이 있으면(ㄹ 받침 제외) '으로'다. */
function withRoParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasFinal = code >= 0 && code <= 11171 && code % 28 !== 0;
  const isRieul = code % 28 === 8;
  return `${word}${hasFinal && !isRieul ? '으로' : '로'}`;
}

/** 낱말 뒤에 붙는 '을'·'를'. 받침이 있으면 '을'이다. */
function withObjectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasFinal = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${word}${hasFinal ? '을' : '를'}`;
}

/**
 * 수정 모드에서 출결을 바꾸기 전에 무엇을 무엇으로 바꾸는지 한 번 더 묻는다.
 * 같은 값을 다시 고르면 묻지 않고 바꾸지도 않는다.
 */
/** labels를 주면 그 이름을 먼저 쓴다(스터디는 기록 없는 칸을 '미기록'으로 부른다). */
/** 사진·PDF 주소를 다시 받을 때의 최소 간격. 실패해도 이보다 자주 요청하지 않는다. */
const MIN_URL_REFRESH_MS = 30_000;

/** 승인 409 중 최신 제출을 다시 읽으면 풀리는 것. 나머지(반기 상태, 회차 규칙)는 다시 눌러도 같다(ATT-46). */
const RELOADABLE_APPROVAL_CONFLICTS = new Set([
  'OPTIMISTIC_LOCK_CONFLICT',
  'SESSION_HAS_DIRECT_RECORDS',
  'SUBMISSION_NOT_PENDING',
]);

const SUBMITTED_STATUS_LABEL = { PRESENT: '출석', ABSENT_STUDY: '결석' } as const;

/** 승인 전 제출 값의 흐린 글자색. */
const faintStatusText = (status: AttendStatus): string =>
  `font-semibold ${status === 'absent' || status === 'unexcusedAbsent' ? 'text-rose-400' : 'text-slate-400'}`;

/** 쉬는 회원(휴동, 병행 포기)의 회색 줄. 상태 색도 회색으로 덮는다. */
const INACTIVE_ROW_CLASS =
  'h-12 divide-x divide-slate-200 bg-slate-100 [&_td]:text-slate-500! [&_td_*]:text-slate-500!';

/** 번호 칸. 화면에 보이는 순서대로 1부터 매긴다. */
const indexCell = (index: number) => (
  <td className={`relative px-1 py-4 text-center font-normal ${TEXT_BODY} text-sm`}>
    <div className="h-5 flex items-center justify-center">{index + 1}</div>
  </td>
);

/** BASE·ADV 개별 주차 표에서 정정한 적이 없는 칸의 글자. */
const NO_CORRECTION_TEXT = '정정 이력 없음';

/** 정정 사유 칸(스터디, BASE, ADV). 긴 사유는 줄을 바꿔 모두 보인다. 사유가 없으면 empty를 보인다. */
const reasonCell = (
  reason: string | undefined,
  empty: ReactNode = <span className="block text-center text-slate-200">-</span>,
) => (
  <td
    className={`px-3 py-4 text-sm font-sans font-normal ${TEXT_BODY} whitespace-pre-wrap break-words`}
  >
    {reason || empty}
  </td>
);

function confirmStatusEdit(
  target: string,
  from: AttendStatus,
  to: AttendStatus,
  labels: Partial<Record<AttendStatus, string>> = {},
): boolean {
  if (from === to) return false;
  const labelOf = (status: AttendStatus) =>
    labels[status] ?? (ATTEND_STATUS_LABEL[status] || status);
  return window.confirm(
    `${target} 출결을 '${labelOf(from)}'에서 '${withRoParticle(labelOf(to))}' 수정할까요?`,
  );
}

export type AttendStatus = AttendanceStatus;

export interface TeamMeta {
  id: string;
  name: string;
  leader: string;
  description: string;
  memberCount: number;
  track?: string;
  studyKind?: 'MENTORING' | 'GENERAL';
  termPeriod?: 'VACATION' | 'SEMESTER';
  plannedSessions?: number | null;
  /** 활동 기수. 없으면 기본(현재) 기수의 목 데이터로 본다. */
  cohort?: number;
}

export interface InternalAttendee {
  id: string;
  originalId?: string;
  /** 회원 id(member.id). ADV 점수를 찾을 때 쓴다. */
  userId?: number;
  eventId: string;
  teamId: string;
  teamName: string;
  name: string;
  term: number;
  track: string;
  status: AttendStatus;
  checkedInAt: string;
  /** 이 주차 칸의 최근 정정 사유. 정정한 적이 없으면 빈 글자이고, 아직 읽지 못했으면 없다. */
  reason?: string;
  weekNum?: number;
  /** 휴동이거나 병행을 포기해 이 주차의 출결을 받지 않는 회원(ADV). */
  isInactive?: boolean;
  /** 활동 기수. 없으면 기본(현재) 기수의 목 데이터로 본다. */
  cohort?: number;
}

/** 주차·회차 탭 하나. */
type PeriodColumn = WeekInfo & { isPendingReview?: boolean };

const NO_WEEKS: readonly PeriodColumn[] = [];
const TERM_PERIOD_ITEMS = [
  { id: 'VACATION', label: '방학' },
  { id: 'SEMESTER', label: '학기' },
] as const;
const NO_WEEK_DATES: Readonly<Record<number, string>> = {};

const CATEGORY_CONFIG: Record<
  InternalCategory,
  {
    title: string;
    subTitle: string;
    icon: any;
    teamLabel: string;
    teams: TeamMeta[];
    initialAttendees: InternalAttendee[];
  }
> = {
  SESSION: {
    title: CATEGORY_TITLES.SESSION,
    subTitle: '분석, 시각화, 엔지니어링 3개 트랙별 BASE 출석 현황을 실시간으로 관리합니다.',
    icon: Calendar,
    teamLabel: '트랙',
    // 트랙과 트랙원, 출결은 출석부(ATT-37)에서 온다.
    teams: [],
    initialAttendees: [],
  },
  STUDY: {
    title: CATEGORY_TITLES.STUDY,
    subTitle: '멘멘 스터디와 일반 스터디의 회차별 출석 및 인증 내역을 관리합니다.',
    icon: BookOpen,
    teamLabel: '스터디 팀',
    // 스터디 팀·명단은 임시 DB(db/study-seed.sql)에서 내려받은 값으로 채운다.
    teams: [],
    initialAttendees: [],
  },
  ADV: {
    title: CATEGORY_TITLES.ADV,
    subTitle: '산학 연계 및 실무 프로젝트 어드브 팀별 마일스톤 및 멘토링 출결을 관리합니다.',
    icon: Rocket,
    teamLabel: '프로젝트 팀',
    // 팀은 그룹 목록(ATT-24)에서, 팀원과 출결은 ADV 출결 조회에서 온다.
    teams: [],
    initialAttendees: [],
  },
};

const ATTEND_STATUS_LABEL: Record<AttendStatus, string> = {
  present: '출석',
  late: '지각',
  earlyLeave: '조퇴',
  absent: '결석',
  excusedAbsent: '인정결석',
  remote: '비대면',
  unexcusedLate: '무단지각',
  unexcusedAbsent: '무단결석',
  unmarked: '미정',
};

/** 스터디 관리(…) 버튼에 마우스를 이만큼 올려 두면 메뉴가 열린다. 지나가기만 할 때는 열리지 않는다. */
const STUDY_MENU_HOVER_OPEN_MS = 300;
const ADV_SCORE_SUMMARY_TITLE = 'ADV 총점수 집계';

const STUDY_MENU_WIDTH = 128;
const STUDY_MENU_GAP = 6;
const STUDY_MENU_EDGE_PADDING = 8;

/** 스터디 칸 상태 이름. 기록이 없는 칸은 '미정'이 아니라 '미기록'이다. */
const STUDY_STATUS_LABEL: Partial<Record<AttendStatus, string>> = {
  present: '출석',
  absent: '결석',
  unmarked: '미기록',
};
const STUDY_STATUS_OPTIONS = (['present', 'absent', 'unmarked'] as const).map((value) => ({
  value,
  label: STUDY_STATUS_LABEL[value] ?? value,
}));

/** 화면 상태를 스터디 출결 상태로. 출석·결석 말고는 기록 지움(null)이다. */
function studyStatusOf(status: AttendStatus | undefined): 'PRESENT' | 'ABSENT_STUDY' | null {
  return status === 'present' ? 'PRESENT' : status === 'absent' ? 'ABSENT_STUDY' : null;
}

function studyEditValueOf(status: 'PRESENT' | 'ABSENT_STUDY' | undefined): AttendStatus {
  return status === 'PRESENT' ? 'present' : status === 'ABSENT_STUDY' ? 'absent' : 'unmarked';
}

/** 고를 수 있는 출결 상태. 비대면은 ADV에만 있다. */
const statusOptionsOf = (statuses: readonly AttendStatus[]) =>
  statuses.map((value) => ({ value, label: ATTEND_STATUS_LABEL[value] }));
const BASE_STATUS_OPTIONS = statusOptionsOf([
  'present',
  'late',
  'earlyLeave',
  'absent',
  'excusedAbsent',
  'unexcusedLate',
  'unexcusedAbsent',
  'unmarked',
]);
const ADV_STATUS_OPTIONS = statusOptionsOf([
  'present',
  'late',
  'earlyLeave',
  'absent',
  'excusedAbsent',
  'remote',
  'unexcusedLate',
  'unexcusedAbsent',
  'unmarked',
]);

interface CsvCells {
  /** 미리보기 칸. */
  renderCell: (row: AttendanceExportRow) => React.ReactNode;
  exportValue: CsvColumn<AttendanceExportRow>['exportValue'];
}

interface ModalColItem extends CsvColumn<AttendanceExportRow>, CsvCells {
  id: string;
  /** 표의 열 종류(attendanceTableColumns). */
  kind: string;
}

/** CSV의 주차·회차 열. 상태 이름 대신 숫자 코드를 적는다. */
const csvWeekCells = (weekNum: number): CsvCells => ({
  renderCell: (row) => {
    const status = row.weekData?.[weekNum]?.status || 'unmarked';
    return (
      <span
        className={`font-mono text-sm whitespace-nowrap ${EXPORT_STATUS_TEXT[status] || 'text-slate-500'}`}
      >
        {EXPORT_ATTEND_STATUS_CODE[status] || '-'}
      </span>
    );
  },
  exportValue: (row) => weekStatusValue(row, weekNum),
});

/** 팀 생성 결과: 서버가 만든 팀 id, 또는 실패. 실패는 API 오류이거나, 요청 전에 막은 사유 문구다. */
export type CreateTeamResult = { teamId: string } | { error: unknown };

interface InternalCategoryAttendancePageProps {
  category: InternalCategory;
  attendance?: AttendanceState;
  /** 공용 저장소(DB)의 팀·팀원(스터디·ADV). 이 화면은 이 값에서 파생해 조회한다. BASE는 출석부(ATT-37)를 직접 읽는다. */
  studyTeams?: readonly StudyTeamInfo[];
  studyMembers?: Readonly<Record<string, readonly Member[]>>;
  users?: readonly UserProfile[];
  /** 주차와 활성 상태(DB의 weeks). 진행 예정 주차는 미정으로 보이고, 종료·진행 중 주차만 기록을 보여준다. */
  weeks?: readonly WeekInfo[];
  /** 반기 API의 기수 목록과 현재 기수. 현재보다 작은 기수는 지난 기수로 조회만 할 수 있다. ADV 화면은 ADV 기수다. */
  cohorts?: readonly number[];
  currentCohort: number;
  /** 기수 → 반기 표기(반기 API 응답). */
  cohortLabels: Readonly<Record<number, string>>;
  /** 부문 목록(반기 API 응답). */
  tracks: readonly Track[];
  /** 스터디 생성(ATT-26). 서버가 만든 팀 id 또는 사용자에게 보여줄 실패 사유를 돌려준다. */
  onCreateStudy?: (input: CreateStudyGroupInput) => Promise<CreateTeamResult>;
  onStudyAttendanceChange?: (change: AttendanceChange) => void;
  /** 기수별 주차 날짜 매핑(DB). ADV 부문별 출석 현황의 표 머리가 읽어서 쓴다. */
  weekDates?: Readonly<Record<number, Readonly<Record<number, string>>>>;
  /** 기수별 주차 진행 상태(반기 주차 API). 고른 기수의 반기 상태로 입력 가능 주차를 정한다. 없으면 weeks를 쓴다. */
  weeksByCohort?: Readonly<Record<number, readonly WeekInfo[]>>;
  /** 기수별 반기(반기 API). 지금 주차와 기간(방학·학기)을 이 값에서 읽는다. */
  semesterByCohort?: Readonly<Record<number, SemesterDto>>;
  /** ADV 팀 개설: 그 기수·부문의 다음 번호 팀과 팀원, 주차별 미정 출결을 만든다. */
  onCreateAdvTeam?: (input: CreateAdvTeamInput) => Promise<CreateTeamResult>;
  /** 팀 삭제(팀 카드의 휴지통 아이콘). 성공하면 true. */
  onDeleteTeam?: (teamId: string) => Promise<boolean>;
  onSaveAdvSettings?: (
    teamId: string,
    changes: TeamInfoChanges,
    add: readonly number[],
    /** 뺄 팀원의 반기 등록 id */
    remove: readonly number[],
  ) => Promise<boolean>;
  /** 출결 그룹 관리 권한(ATTENDANCE_GROUP_WRITE). 없으면 스터디 생성·설정·삭제 버튼과 ADV 팀 개설·삭제 버튼을 숨긴다. */
  canWriteGroups?: boolean;
  canWriteStudy?: boolean;
  /** ADV 출결 관리 권한(ATTENDANCE_ADV_WRITE). 없으면 출결 수정과 승인 버튼을 숨기고 표를 보기만 한다. */
  canWriteAdv?: boolean;
  /** 스터디 설정 창에서 그룹 API로 바꾼 뒤 출결 표를 다시 읽는다. */
  onGroupChanged?: () => void;
}

/** 팀 설정 창에서 저장하는 값. 바뀐 항목만 보낸다. leaderId는 팀원의 member.id다. */
export interface TeamInfoChanges {
  teamName?: string;
  leaderId?: number;
}

export function InternalCategoryAttendancePage({
  category,
  attendance: attendanceProp,
  studyTeams,
  studyMembers,
  users = [],
  weeks: weeksProp = NO_WEEKS,
  cohorts,
  currentCohort,
  cohortLabels,
  tracks,
  onCreateStudy,
  onStudyAttendanceChange,
  onDeleteTeam,
  onSaveAdvSettings,
  canWriteGroups = true,
  canWriteStudy = true,
  canWriteAdv = true,
  onGroupChanged,
  weekDates: weekDatesProp,
  weeksByCohort,
  semesterByCohort,
  onCreateAdvTeam,
}: InternalCategoryAttendancePageProps) {
  // 현재 기수는 반기 API가 정한다(DB의 현재 반기). 더 작은 기수는 지난 기수(아카이브)다.
  const cohortOptions = useMemo(
    () => cohortsOf([...(cohorts ?? []), currentCohort]),
    [cohorts, currentCohort],
  );
  // 고른 기수는 다른 화면 상태처럼 기억해 두되, 목록에 없는 기수면 현재 기수로 돌아간다.
  const [chosenCohort, setChosenCohort] = useState<number | null>(() => {
    const saved = Number(readStorage(`boaz_${category}_cohort`));
    return Number.isInteger(saved) && saved > 0 ? saved : null;
  });
  const viewCohort =
    chosenCohort !== null && cohortOptions.includes(chosenCohort) ? chosenCohort : currentCohort;

  // 직접 고른 기수만 저장한다(고르지 않았으면 항상 현재 기수를 따라간다).
  useEffect(() => {
    if (chosenCohort === null) removeStorage(`boaz_${category}_cohort`);
    else writeStorage(`boaz_${category}_cohort`, String(chosenCohort));
  }, [category, chosenCohort]);
  const isArchivedView = isPastCohort(viewCohort, currentCohort);

  const { showToast, showErrorToast, toastNode } = useToast();

  // BASE는 고른 트랙의 출석부(ATT-37)가 주차, 명단, 기록, 수정 가능 여부를 모두 준다.
  const [selectedTeamId, setSelectedTeamId] = useState<string>(() => {
    const saved = readStorage(`boaz_${category}_selected_team`);
    if (saved) return saved;
    return category === 'SESSION'
      ? (buildBaseTrackTeams([], viewCohort, tracks)[0]?.id ?? '')
      : 'ALL';
  });
  /** ADV 목록에서 부문 전체 칸을 골랐으면 그 부문. */
  const viewAdvTrack = category === 'ADV' ? advTrackOfViewId(selectedTeamId) : undefined;
  /**
   * ADV 총점수 집계와 팀 화면. 출석부(ATT-41)로 그린다.
   * 부문 전체는 부문 입력 API(ATT-85·86)가 생길 때까지 옛 경로의 팀원, 주차, 출결을 그대로 쓴다.
   */
  const isAdvSheetView = category === 'ADV' && !viewAdvTrack;
  const baseTrack =
    category === 'SESSION'
      ? (tracks.find((track) => baseTeamId(viewCohort, track) === selectedTeamId) ??
        tracks[0] ??
        null)
      : null;
  const viewBaseTeamId = baseTrack ? baseTeamId(viewCohort, baseTrack) : '';
  const {
    sheet: baseSheet,
    error: baseSheetError,
    isLoading: isLoadingBaseSheet,
    isSaving: isSavingBaseCell,
    isLocked: isBaseLocked,
    reload: reloadBaseSheet,
    save: saveBaseCell,
  } = useBaseSheet(viewCohort, baseTrack);
  // 다른 트랙의 출석부를 읽는 동안은 앞 표를 흐리게 둔다(스터디 출결표와 같다).
  const lastBaseSheetRef = useRef(baseSheet);
  if (baseSheet) lastBaseSheetRef.current = baseSheet;
  const shownBaseSheet = baseSheet ?? (isLoadingBaseSheet ? lastBaseSheetRef.current : undefined);
  const isBaseSheetStale = shownBaseSheet !== undefined && shownBaseSheet !== baseSheet;
  const baseSheetFailure = toLoadFailure(baseSheetError);

  const studyView = useMemo(
    () =>
      buildStudyView(
        (studyTeams ?? []).filter((team) => team.cohort === viewCohort),
        studyMembers ?? {},
        '',
      ),
    [studyTeams, studyMembers, viewCohort],
  );
  // 지금 주차와 기간(방학·학기)은 반기 API가 정한다.
  const viewSemester = semesterByCohort?.[viewCohort] ?? null;
  const advDashboardState = useAdvDashboard(
    category === 'ADV' ? (viewSemester?.cohort ?? null) : null,
  );
  const advDashboard = advDashboardState.data ?? undefined;
  const activeAdvTeamId =
    isAdvSheetView && selectedTeamId !== 'ALL'
      ? (studyView.teams.find((team) => team.id === selectedTeamId) ?? studyView.teams[0])?.id
      : undefined;
  // 주차 진행 상태는 고른 기수의 반기 값(DB)을 따른다. 지난 기수는 모든 주차가 끝난 상태로 보여 주고 수정할 수 없다.
  const viewWeeks = useMemo<readonly PeriodColumn[]>(() => {
    if (category === 'SESSION') return shownBaseSheet ? baseSheetWeeks(shownBaseSheet) : NO_WEEKS;
    if (isAdvSheetView)
      return advDashboard ? advSheetWeeks(advDashboard, activeAdvTeamId) : NO_WEEKS;
    return weeksByCohort?.[viewCohort] ?? weeksProp;
  }, [
    activeAdvTeamId,
    advDashboard,
    category,
    isAdvSheetView,
    shownBaseSheet,
    viewCohort,
    weeksByCohort,
    weeksProp,
  ]);
  const weeks = useMemo<readonly PeriodColumn[]>(
    () =>
      isArchivedView
        ? viewWeeks.map((week) => ({ ...week, status: 'CLOSED' as const }))
        : viewWeeks,
    [viewWeeks, isArchivedView],
  );

  // 스터디·ADV는 화면 안 목 데이터가 아니라 DB(공용 저장소)에서 팀·명단·출결을 읽고 쓴다.
  const isDbCategory = category === 'STUDY' || category === 'SESSION' || category === 'ADV';
  const config = useMemo(
    () =>
      isDbCategory
        ? {
            ...CATEGORY_CONFIG[category],
            teams: studyView.teams,
            initialAttendees: studyView.attendees,
          }
        : CATEGORY_CONFIG[category],
    [category, isDbCategory, studyView],
  );

  // 스터디는 방학/학기 모두 1~8주차, ADV 부문 전체는 학기에 9~16주차를 사용. BASE와 ADV는 출석부가 준 기간으로 나눈다.
  // 처음 여는 탭은 반기 API가 알려 주는 지금 기간이다.
  const semesterPeriod = viewSemester?.currentPeriod === '학기' ? 'SEMESTER' : 'VACATION';
  // BASE는 출석부를 읽어야 지금 기간을 알 수 있어, 고르기 전에는 null로 두고 출석부의 주차를 따른다.
  const [chosenPeriod, setTermPeriod] = useState<'VACATION' | 'SEMESTER' | null>(() => {
    const saved = readStorage(`boaz_${category}_period`, 'session');
    if (saved === 'VACATION' || saved === 'SEMESTER') return saved;
    return category === 'SESSION' ? null : semesterPeriod;
  });
  const termPeriod = chosenPeriod ?? defaultBasePeriod(weeks) ?? semesterPeriod;
  useEffect(() => {
    if (chosenPeriod !== null) writeStorage(`boaz_${category}_period`, chosenPeriod, 'session');
  }, [category, chosenPeriod]);
  const usesOneToEightWeeks = termPeriod === 'VACATION';
  /** 주차가 출석부에서 온 반기 공통 주차인지. 아니면 옛 주차 번호다. */
  const usesSheetWeeks = category === 'SESSION' || isAdvSheetView;
  const isVacationWeek = useCallback(
    (week: WeekInfo) => (usesSheetWeeks ? week.period === '방학' : week.weekNum <= 8),
    [usesSheetWeeks],
  );
  const vacationWeeks = useMemo(() => weeks.filter(isVacationWeek), [isVacationWeek, weeks]);
  const semesterWeeks = useMemo(
    () => weeks.filter((week) => !isVacationWeek(week)),
    [isVacationWeek, weeks],
  );
  const weekList = usesOneToEightWeeks ? vacationWeeks : semesterWeeks;
  /** 처음·기본으로 다루는 주차: 반기 API의 지금 주차. 보고 있는 기간 밖이면 그 기간의 기본 주차. */
  const apiCurrentWeekNum =
    // 반기 API의 지금 주차는 옛 주차 번호다. BASE와 ADV는 출석부의 진행 중 주차를 쓴다.
    usesSheetWeeks ? null : (viewSemester?.currentWeekNum ?? null);
  const latestWeekNum =
    apiCurrentWeekNum !== null && weekList.some((w) => w.weekNum === apiCurrentWeekNum)
      ? apiCurrentWeekNum
      : defaultWeekNum(weekList);

  const availableTeams = useMemo(
    () =>
      category === 'STUDY'
        ? config.teams.filter((team) => team.termPeriod === termPeriod)
        : category === 'ADV'
          ? config.teams
          : buildBaseTrackTeams(config.teams, viewCohort, tracks),
    [category, config.teams, termPeriod, viewCohort, tracks],
  );
  const activeStudyId =
    category === 'STUDY' && selectedTeamId !== 'ALL'
      ? Number(
          (availableTeams.find((team) => team.id === selectedTeamId) ?? availableTeams[0])?.id,
        ) || null
      : null;
  const {
    sheet: studySheet,
    error: studySheetError,
    isReloadFailed: isStudyReloadFailed,
    isLoading: isLoadingStudySheet,
    reload: reloadStudySheet,
  } = useStudySheet(activeStudyId, studyTeams);
  // 다른 스터디의 출결표를 읽는 동안은 앞 회차 탭을 그대로 둔다. 비웠다 다시 그리면 탭이 깜빡인다.
  const lastStudySheetRef = useRef(studySheet);
  if (studySheet) lastStudySheetRef.current = studySheet;
  const shownStudySheet =
    studySheet ?? (isLoadingStudySheet ? lastStudySheetRef.current : undefined);
  // 앞 스터디 값을 잠시 보여 주는 중이면 표를 흐리게 해 아직 새 값이 아님을 알린다.
  const isStudySheetStale = shownStudySheet !== undefined && shownStudySheet !== studySheet;
  const roundColumns = useMemo<readonly PeriodColumn[]>(
    () =>
      category === 'STUDY'
        ? // 회차 버튼은 회차 목록 API(ATT-49)로 그린다. 표는 출결표(ATT-48)를 쓴다.
          (shownStudySheet?.roundList.rounds ?? []).map((round) => ({
            id: `round-${round.round_no}`,
            weekNum: round.round_no,
            label: `${round.round_no}회차`,
            period: termPeriod === 'VACATION' ? '방학' : '학기',
            status: round.is_closed ? 'CLOSED' : 'OPEN',
            isPendingReview: round.submission.status === 'PENDING',
          }))
        : weekList,
    [category, shownStudySheet, termPeriod, weekList],
  );
  // 방학과 학기 주차 선택을 완전히 분리하여 독립 관리 (기본값: 전체 주차 0)
  const [selectedWeekVacation, setSelectedWeekVacation] = useState<number>(() => {
    const saved = readStorage(`boaz_${category}_week_vacation`);
    if (saved !== null && !isNaN(Number(saved))) return Number(saved);
    return 0;
  });
  const [selectedWeekSemester, setSelectedWeekSemester] = useState<number>(() => {
    const saved = readStorage(`boaz_${category}_week_semester`);
    if (saved !== null && !isNaN(Number(saved))) return Number(saved);
    return 0;
  });
  // 화면을 그리기 전에 되돌려, 저장된 주차가 잠깐 선택돼 보이지 않게 한다.
  useLayoutEffect(() => {
    const restoreWeek = () => {
      const entry = window.history.state?.attendanceWeek;
      if (entry?.category !== category) return;
      if (!Number.isSafeInteger(entry.week) || entry.week < 0) return;
      if (entry.period === 'VACATION') setSelectedWeekVacation(entry.week);
      else if (entry.period === 'SEMESTER') setSelectedWeekSemester(entry.week);
      else return;
      setTermPeriod(entry.period);
    };
    restoreWeek();
    window.addEventListener('popstate', restoreWeek);
    return () => window.removeEventListener('popstate', restoreWeek);
  }, [category]);

  const rememberWeekInHistory = (period: typeof termPeriod, week: number) => {
    try {
      window.history.replaceState(
        {
          ...window.history.state,
          attendanceWeek: { category, period, week },
        },
        '',
      );
    } catch {
      // 브라우저 기록을 쓸 수 없어도 저장된 마지막 주차로 돌아갈 수 있다.
    }
  };
  const storedWeek = termPeriod === 'VACATION' ? selectedWeekVacation : selectedWeekSemester;
  // ADV 총점수 집계는 주차를 고르지 않고 늘 전체 주차를 보인다(스터디 총 점수 집계와 같다).
  const isAdvTotalView = category === 'ADV' && selectedTeamId === 'ALL';
  const selectedWeek =
    isAdvTotalView ||
    (((category === 'STUDY' && !isLoadingStudySheet) ||
      (category === 'SESSION' && shownBaseSheet !== undefined) ||
      // ADV는 부문 전체와 팀 화면의 주차 번호가 달라, 옮겨 간 쪽에 없는 주차면 전체 주차로 둔다.
      (category === 'ADV' && (viewAdvTrack !== undefined || advDashboard !== undefined))) &&
      !roundColumns.some((column) => column.weekNum === storedWeek))
      ? 0
      : storedWeek;
  const voidWeekNums = useMemo(
    () => new Set(roundColumns.filter((week) => week.isVoid).map((week) => week.weekNum)),
    [roundColumns],
  );
  const isVoidWeek = roundColumns.some((week) => week.weekNum === selectedWeek && week.isVoid);
  // 병행 여부와 세션 출석 점수는 총점수 집계에서만 보인다. ADV 팀의 전체 주차는 주차별 출석 상태와 횟수 열까지만 보인다(BASE는 집계 카드가 없어 전체 주차에 둔다).
  const showsMatrixSummary = selectedWeek === 0 && (category !== 'ADV' || isAdvTotalView);
  const {
    weekSheet: advWeekSheet,
    error: advSheetError,
    isLoading: isLoadingAdvSheet,
    isSaving: isSavingAdvCell,
    isLocked: isAdvLocked,
    reload: reloadAdvSheet,
    save: saveAdvCell,
  } = useAdvSheet(advDashboardState, isAdvSheetView ? selectedWeek : 0, studyTeams);
  const advSheetFailure = isAdvSheetView ? toLoadFailure(advSheetError) : null;
  const advTeam = advTeamOf(advWeekSheet, activeAdvTeamId);
  const advEditMode =
    isArchivedView || !canWriteAdv ? null : advEditModeOf(advWeekSheet, activeAdvTeamId);
  const attendance = useMemo<AttendanceState | undefined>(() => {
    if (category === 'SESSION')
      return shownBaseSheet && buildBaseAttendance(shownBaseSheet, viewBaseTeamId);
    if (isAdvSheetView) return advDashboard && buildAdvAttendance(advDashboard, advWeekSheet);
    if (!shownStudySheet || activeStudyId === null) return attendanceProp;
    return buildStudyAttendance(shownStudySheet, activeStudyId);
  }, [
    activeStudyId,
    advDashboard,
    advWeekSheet,
    attendanceProp,
    category,
    isAdvSheetView,
    shownBaseSheet,
    shownStudySheet,
    viewBaseTeamId,
  ]);
  const missingCells = useMemo(
    () => (isAdvSheetView && advDashboard ? advMissingCells(advDashboard) : new Set<string>()),
    [advDashboard, isAdvSheetView],
  );
  const selectedStudyRound = studySheet?.rounds.find((round) => round.round_no === selectedWeek);
  /** 고른 회차(스터디)나 팀 주차(ADV)의 제출. */
  const selectedSubmission = selectedStudyRound?.submission ?? advTeam?.submission;
  const selectedSubmissionId = selectedSubmission?.submission_id;
  const {
    data: submissionDetail,
    isLoading: isLoadingSubmission,
    error: submissionError,
    reload: reloadSubmission,
  } = useLoaded<SubmissionDetail>(
    selectedSubmissionId == null ? null : String(selectedSubmissionId),
    category === 'ADV' ? loadAdvSubmission : fetchStudySubmissionDetail,
    true,
  );
  const isLoadingEvidence =
    isLoadingStudySheet ||
    (isLoadingAdvSheet && !advWeekSheet) ||
    (isLoadingSubmission && !submissionDetail);
  // 사진·PDF 주소는 5분만 쓸 수 있으므로 가장 먼저 끝나는 시각에 상세를 다시 읽는다(ATT-44).
  const evidenceExpiresAt = [submissionDetail?.evidences.photo, submissionDetail?.evidences.pdf]
    .map((evidence) => (evidence?.url_expires_at ? Date.parse(evidence.url_expires_at) : NaN))
    .filter((time) => !Number.isNaN(time))
    .sort((a, b) => a - b)[0];
  // 다시 읽기에 실패하면(옛 값이 남는다) 최소 간격 뒤에 또 읽는다.
  useEffect(() => {
    if (evidenceExpiresAt === undefined && !submissionError) return;
    // 다시 해도 같은 오류(제출 없음, 권한 없음 등)면 멈춘다. 시간 초과와 요청 과다만 다시 한다.
    if (
      submissionError instanceof ApiError &&
      submissionError.status >= 400 &&
      submissionError.status < 500 &&
      submissionError.status !== 408 &&
      submissionError.status !== 429
    )
      return;
    const timer = window.setTimeout(
      reloadSubmission,
      submissionError || evidenceExpiresAt === undefined
        ? MIN_URL_REFRESH_MS
        : Math.max(MIN_URL_REFRESH_MS, evidenceExpiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [evidenceExpiresAt, submissionError, reloadSubmission]);
  /** 고른 회차나 주차의 승인 대기 제출. 다른 제출의 상세가 남아 있으면 쓰지 않는다. */
  const pendingSubmission =
    submissionDetail?.status === 'PENDING' &&
    submissionDetail.submission_id === selectedSubmissionId
      ? submissionDetail
      : undefined;
  /** 만료된 증빙 주소는 쓰지 않는다. 새 주소를 받을 때까지 "다시 불러오는 중"으로 보인다. */
  const liveEvidenceUrl = (evidence: StudySubmissionEvidence | null | undefined) =>
    evidence?.url && !(evidence.url_expires_at && Date.parse(evidence.url_expires_at) <= Date.now())
      ? evidence.url
      : undefined;
  const isEvidenceUrlStale = (evidence: StudySubmissionEvidence | null | undefined) =>
    Boolean(evidence?.url) && !liveEvidenceUrl(evidence);
  const studyRoundLabel = roundColumns.find((column) => column.weekNum === selectedWeek)?.label;
  const setSelectedWeek = (week: number) => {
    rememberWeekInHistory(termPeriod, week);
    setIsTableEditMode(false);
    if (termPeriod === 'VACATION') {
      setSelectedWeekVacation(week);
    } else {
      setSelectedWeekSemester(week);
    }
  };

  const moveToSemester = () => {
    setTermPeriod('SEMESTER');
    rememberWeekInHistory('SEMESTER', selectedWeekSemester);
  };

  const isUpcomingAdvWeek = (weekNum: number) =>
    category === 'ADV' && weekNum !== 0 && weekStatusOf(weeks, weekNum) === 'UPCOMING';

  const handleSelectWeek = (targetWeek: number) => {
    if (targetWeek === selectedWeek) return;
    setSelectedWeek(targetWeek);
  };

  useEffect(() => {
    writeStorage(`boaz_${category}_selected_team`, selectedTeamId);
  }, [category, selectedTeamId]);

  useEffect(() => {
    writeStorage(`boaz_${category}_week_vacation`, String(selectedWeekVacation));
  }, [category, selectedWeekVacation]);

  useEffect(() => {
    writeStorage(`boaz_${category}_week_semester`, String(selectedWeekSemester));
  }, [category, selectedWeekSemester]);

  const [isPeekOpen, setIsPeekOpen] = useState(true);
  // 오른쪽 창은 열릴 때(화면 진입, 확장·축소)만 들어오는 움직임을 보이고, 열린 채로 내용만 바뀔 때는 움직이지 않는다(다른 분할 화면 SplitView와 같은 규칙).
  // 들어오는 움직임이 끝난 모양('split'·'expanded')을 기억해, 집계와 스터디를 오가며 창이 다시 그려져도 다시 움직이지 않게 한다.
  const [enteredPeekKey, setEnteredPeekKey] = useState<string | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);

  // Draggable Split Pane State
  const { containerRef, listStyle, divider } = useSplitRatio();

  // Events and Attendees
  // 명단은 DB에서 기수별로 이미 걸러진 값을 그대로 쓴다.
  // 스터디 목록(ATT-24)에는 구성원이 없다. 고른 스터디의 행은 출결표(ATT-48)의 구성원으로 그린다.
  // BASE의 행은 출석부(ATT-37)의 명단과 순서를 그대로 쓴다.
  const attendees = useMemo(() => {
    if (category === 'SESSION') {
      const team = availableTeams.find((item) => item.id === viewBaseTeamId);
      return shownBaseSheet && team ? baseSheetAttendees(shownBaseSheet, team) : [];
    }
    if (isAdvSheetView) return advDashboard ? advSheetAttendees(advDashboard, selectedWeek) : [];
    if (category !== 'STUDY') return withTeamTrack(studyView.attendees, availableTeams);
    const team = (studyTeams ?? []).find((info) => info.id === String(activeStudyId));
    if (!team || !shownStudySheet) return [];
    const members = shownStudySheet.members.map<Member>((member) => ({
      id: String(member.enrollment_id),
      userId: member.member_id,
      name: displayNameOf(member.name, member.name_suffix),
      year: String(member.term),
      track: team.track,
    }));
    return buildStudyView([team], { [team.id]: members }, '').attendees;
  }, [
    activeStudyId,
    advDashboard,
    availableTeams,
    category,
    isAdvSheetView,
    selectedWeek,
    shownBaseSheet,
    shownStudySheet,
    studyTeams,
    studyView.attendees,
    viewBaseTeamId,
  ]);
  const studyTeamGroups = [
    {
      label: '멘멘 스터디',
      teams: availableTeams.filter(
        (team) => termPeriod === 'VACATION' && team.studyKind === 'MENTORING',
      ),
    },
    {
      label: '일반 스터디',
      teams: availableTeams.filter(
        (team) => termPeriod === 'SEMESTER' || team.studyKind !== 'MENTORING',
      ),
    },
  ];
  const mentoringStudyTrackGroups = groupByTrack(
    availableTeams.filter((team) => team.studyKind === 'MENTORING'),
  );

  // Controls in Peek
  const [attendeeSearch] = useState('');
  const [attendStatusFilter] = useState<'ALL' | AttendStatus>('ALL');
  /** 표 수정 모드를 켠 화면(기수, 기간, 주차). 주차 탭 말고 기간 전환이나 뒤로 가기로 옮겨도 다른 주차까지 열리지 않는다. */
  const [tableEditKey, setTableEditKey] = useState<string | null>(null);
  const currentTableEditKey = `${viewCohort}|${termPeriod}|${selectedWeek}`;
  /** ADV 부문 전체에서 수정 버튼으로 고치는 주차인지. 시작 주차는 반기 관리에서 정한다. */
  const advLeaderEntryFromWeek = viewSemester?.advLeaderEntryFromWeek ?? null;
  const canCorrectTrackWeek =
    canWriteAdv &&
    viewAdvTrack !== undefined &&
    isAdvTrackWeekCorrectable(weeks, selectedWeek, advLeaderEntryFromWeek);
  // 켜 둔 수정 모드가 다른 팀이나 부문 전체로 넘어와 볼 수만 있는 주차까지 열리지 않게 한다.
  const isTableEditMode =
    tableEditKey === currentTableEditKey &&
    (category !== 'ADV' || (viewAdvTrack ? canCorrectTrackWeek : advEditMode === 'BUTTON'));
  const setIsTableEditMode = (isEditing: boolean) =>
    setTableEditKey(isEditing ? currentTableEditKey : null);
  /** 사유를 받는 중인 스터디·BASE 상태 변경. */
  const [pendingStudyChange, setPendingStudyChange] = useState<{
    rowId: string;
    weekNum: number;
    status: AttendStatus;
    title: string;
    description: string;
  } | null>(null);
  /** 스터디 칸을 저장하고 출결표를 다시 읽는 동안에는 다른 칸 저장과 사유 창 저장을 막는다(R7-8). */
  const [isSavingStudyCell, setIsSavingStudyCell] = useState(false);
  /**
   * 진행일을 받는 중인 회차. first가 있으면 첫 입력(그 칸과 함께 저장), 없으면 진행일 변경.
   * 칸 값은 저장할 때 최신 출결표에서 다시 읽는다(창을 연 사이 다른 사람이 저장했을 수 있음).
   */
  const [heldOnRequest, setHeldOnRequest] = useState<{
    roundNo: number;
    description: string;
    currentHeldOn: string | null;
    first?: { enrollmentId: number; status: SaveStudyCellRequest['cells'][number]['status'] };
  } | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  // 승인 사유를 받는 중인 제출(ATT-46).
  const [approvalReasonFor, setApprovalReasonFor] = useState<SubmissionDetail | null>(null);
  /** 다시 눌러도 같은 409가 나는 승인 거부를 받은 제출. 이 화면을 다시 열 때까지 승인 버튼을 막는다. */
  const [blockedApprovalId, setBlockedApprovalId] = useState<number | null>(null);

  // Modals
  /** 크게 보기 창에 띄울 사진. 썸네일과 같은 사진(그 팀·주차의 DB 사진)과 그 주차 이름을 담는다. */
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; weekLabel: string } | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; name: string } | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [teamSettingsTeamId, setTeamSettingsTeamId] = useState<string | null>(null);
  // 고치기 전에는 null로 두어 저장된 이름을 따라간다(다른 관리자가 바꾼 이름을 되돌리지 않는다).
  const [teamNameDraft, setTeamNameDraft] = useState<string | null>(null);
  // 팀 설정 변경 창의 팀장은 API가 돌려준 팀 정보(leaderId)를 그대로 쓴다. 바꾸면 바로 저장하고 다시 읽는다.
  const teamSettingsLeaderId =
    (studyTeams ?? []).find((info) => info.id === teamSettingsTeamId)?.leaderId ?? null;
  // 팀 이름 칸은 저장 버튼(또는 Enter)으로 저장한다.
  const teamSettingsSavedName =
    (studyTeams ?? []).find((info) => info.id === teamSettingsTeamId)?.teamName ?? '';
  // 스터디 설정 창은 그룹 API(ATT-25·27·29~32)를 쓴다. ADV는 같은 API를 onSaveAdvSettings로 부른다.
  const isGroupSettings = category === 'STUDY';
  const groupSettings = useGroupSettings(isGroupSettings ? teamSettingsTeamId : null, () =>
    onGroupChanged?.(),
  );
  // 스터디 설정 창의 팀원과 스터디장은 창을 열 때 읽은 그룹 상세(ATT-25)로 그린다.
  const settingsDetail = groupSettings.detail;
  const settingsFailure = toLoadFailure(groupSettings.loadError);
  const savedTeamName = settingsDetail?.name ?? teamSettingsSavedName;
  const teamNameValue = teamNameDraft ?? savedTeamName;
  // 저장된 값과 같아진 초안은 버린다. 남겨 두면 다른 관리자가 나중에 바꾼 값을 되돌린다.
  if (teamNameDraft !== null && teamNameDraft === savedTeamName) setTeamNameDraft(null);
  const isTeamNameChanged = teamNameValue.trim() !== '' && teamNameValue.trim() !== savedTeamName;
  const settingsMembers =
    isGroupSettings && settingsDetail
      ? settingsDetail.members.map((member) => ({
          id: String(member.enrollment_id ?? member.membership_id),
          userId: member.member_id,
          name: displayNameOf(member.name, member.name_suffix),
          year: member.term,
          track: settingsDetail.track ?? '',
        }))
      : isGroupSettings
        ? []
        : (advDashboard?.rows ?? [])
            .filter((row) => String(row.group_id) === teamSettingsTeamId)
            .map((row) => ({
              id: String(row.enrollment_id),
              userId: row.member_id,
              name: displayNameOf(row.name, row.name_suffix),
              year: row.term,
              track: row.track,
            }));
  const settingsLeaderId =
    isGroupSettings && settingsDetail
      ? settingsDetail.leader
        ? settingsDetail.leader.member_id
        : null
      : teamSettingsLeaderId;
  const [showCreateAdvModal, setShowCreateAdvModal] = useState(false);
  // 스터디와 ADV 팀원 후보는 그 반기 명단(ATT-18)이다. ADV는 기수가 달라 반기의 활동 기수로 찾는다.
  const advRosterTerm = semesterByCohort?.[showCreateAdvModal ? currentCohort : viewCohort]?.cohort;
  const rosterTerm =
    category === 'STUDY' ? currentCohort : category === 'ADV' ? advRosterTerm : undefined;
  const { data: rosterSeasonId, error: rosterSeasonError } = useLoaded(
    rosterTerm === undefined ? null : String(rosterTerm),
    loadSeasonIdOfTerm,
  );
  const { members: seasonRoster, error: rosterError } = useSeasonRoster(rosterSeasonId);
  const seasonRosterError = rosterSeasonError ?? rosterError;
  // 반기가 없으면 읽을 명단이 없으니 빈 목록이다. null은 읽는 중이다.
  const advCandidates =
    advRosterTerm === undefined ? [] : seasonRoster && advMemberCandidates(seasonRoster);
  // null이면 손대지 않음(저장된 값을 보임), ''이면 칸을 비운 상태다.
  const [plannedDraft, setPlannedDraft] = useState<string | null>(null);
  const plannedMin = settingsDetail?.min_allowed ?? 1;
  // 이미 상한보다 많은 회차를 쓴 스터디도 저장할 수 있게 하한보다 작아지지 않게 한다.
  const plannedMax = Math.max(
    PLANNED_SESSIONS_MAX[settingsDetail?.period_type ?? 'SEMESTER'],
    plannedMin,
  );
  if (plannedDraft && Number(plannedDraft) === settingsDetail?.planned_sessions)
    setPlannedDraft(null);
  const plannedValue = Number(plannedDraft);
  const plannedDraftError =
    plannedDraft === null
      ? ''
      : plannedDraft === '' || plannedValue < plannedMin
        ? `${plannedMin}회차 이상으로 입력해주세요`
        : plannedValue > plannedMax
          ? `${plannedMax}회차 이하로 입력해주세요`
          : '';
  const [showCreateStudyModal, setShowCreateStudyModal] = useState(false);
  const notifyCreated = (cohort: number, what: string) => {
    showToast(
      `${cohortLabelOf(cohortLabels, cohort)} 반기에 ${withObjectParticle(what)} 만들었습니다.`,
    );
  };

  // ADV 팀 개설: 현재 반기에 등록된 명단으로 팀을 만든다.
  const handleCreateAdvTeam = async (
    cohort: number,
    track: Track,
    picked: UserProfile[],
    leaderId: number | null,
    teamName: string | null,
  ) => {
    const result = await onCreateAdvTeam?.({
      cohort,
      track,
      members: picked,
      leaderId,
      teamName,
    });
    if (!result) return;
    if ('error' in result) {
      if (typeof result.error === 'string') alert(result.error);
      else alertApiError(result.error);
      return;
    }
    setShowCreateAdvModal(false);
    notifyCreated(cohort, teamName ?? `${getTrackLabel(track, cohort)} ADV 팀`);
  };

  // 기수를 바꾸면 그 기수의 출결 화면으로 이동한다(선택 팀은 초기화).
  const handleChangeCohort = (next: number) => {
    setChosenCohort(next);
    const nextTeamId =
      category === 'SESSION' ? (buildBaseTrackTeams([], next, tracks)[0]?.id ?? '') : 'ALL';
    setSelectedTeamId(nextTeamId);
    if (category === 'STUDY') setStudyScoreView('ALL');
    setIsPeekOpen(true);
  };

  const [newStudyName, setNewStudyName] = useState('');
  const [newStudyNameError, setNewStudyNameError] = useState<string>();
  const [newStudyLeaderError, setNewStudyLeaderError] = useState<string>();
  const [newStudySelection, setNewStudySelection] =
    useState<MemberSelection>(EMPTY_MEMBER_SELECTION);
  const [newStudyKind, setNewStudyKind] = useState<'MENTORING' | 'GENERAL'>('GENERAL');
  const [newStudyTrack, setNewStudyTrack] = useState<Track | null>(null);
  const canSelectStudyTrack = termPeriod === 'VACATION' && newStudyKind === 'MENTORING';
  const newStudyPeriodType = termPeriod === 'VACATION' ? 'VACATION' : 'SEMESTER';
  const newStudyPlannedMin = PLANNED_SESSIONS_MIN[newStudyPeriodType];
  const newStudyPlannedMax = PLANNED_SESSIONS_MAX[newStudyPeriodType];
  // 입력 중에는 글자로 둔다(숫자로 바로 바꾸면 지운 칸이 0이 되어 '099'처럼 보인다). 처음엔 비워 두어 직접 넣게 한다.
  const [newStudyPlannedDrafts, setNewStudyPlannedDrafts] = useState<
    Partial<Record<'GENERAL' | 'MENTORING', string>>
  >({});
  const { data: menmenPlannedSessions } = useLoaded(
    showCreateStudyModal && canSelectStudyTrack ? String(viewCohort) : null,
    loadMenmenPlannedSessions,
    true,
  );
  const newStudyPlanned =
    newStudyPlannedDrafts[newStudyKind] ??
    (menmenPlannedSessions === null ? '' : String(menmenPlannedSessions));
  const setNewStudyPlanned = (value: string) =>
    setNewStudyPlannedDrafts((drafts) => ({ ...drafts, [newStudyKind]: value }));
  const [newStudyPlannedInputError, setNewStudyPlannedError] = useState('');
  const newStudyPlannedError =
    newStudyPlannedInputError ||
    (newStudyPlanned && Number(newStudyPlanned) < newStudyPlannedMin
      ? `${newStudyPlannedMin}회차 이상으로 입력해주세요`
      : '');
  // 스터디원은 이 반기 명단(ATT-18)에 등록된 회원만 고를 수 있다.
  const rosterCandidates = useMemo(
    () =>
      seasonRoster?.map((entry) => ({
        id: entry.userId,
        name: entry.name,
        term: entry.term,
        track: entry.track,
      })) ?? null,
    [seasonRoster],
  );
  // 스터디 팀 설정 창은 스터디 만들기 창과 같은 표로 팀원을 고르고, 저장을 누를 때 한 번에 반영한다.
  // 그룹 상세(ATT-25)와 반기 명단(ATT-18)은 회원 id 체계가 달라 반기 등록 id(enrollment_id)로 맞춘다.
  const rosterUserOf = (enrollmentId: string | undefined) => {
    const userId = seasonRoster?.find(
      (entry) => String(entry.enrollmentId) === enrollmentId,
    )?.userId;
    return rosterCandidates?.find((candidate) => candidate.id === userId);
  };
  const savedLeaderId = isGroupSettings
    ? (rosterUserOf(settingsMembers.find((member) => member.userId === settingsLeaderId)?.id)?.id ??
      null)
    : settingsLeaderId;
  const savedSelection: MemberSelection = {
    members: settingsMembers.flatMap(
      (member) =>
        (isGroupSettings
          ? rosterUserOf(member.id)
          : users.find((user) => user.id === member.userId)) ?? [],
    ),
    leaderId: savedLeaderId,
  };
  // 전체 명단이 아니라 바꾼 내용만 들고 있다가, 충돌 뒤 다시 읽은 명단에 적용한다.
  const [selectionDraft, setSelectionDraft] = useState<MemberSelectionChanges | null>(null);
  const settingsSelection = selectionDraft
    ? applyMemberSelectionChanges(savedSelection, selectionDraft)
    : savedSelection;
  const changeSelection = (next: MemberSelection) =>
    setSelectionDraft(diffMemberSelection(savedSelection, next));
  // 이미 반영된 변경은 초안에서 뺀다(이름·회차와 같은 이유). 명단을 읽는 동안에는 비교하지 않는다.
  if (selectionDraft && savedSelection.members.length > 0) {
    const pending = diffMemberSelection(savedSelection, settingsSelection);
    if (
      pending.added.length !== selectionDraft.added.length ||
      pending.removedIds.length !== selectionDraft.removedIds.length ||
      pending.leaderId !== selectionDraft.leaderId
    )
      setSelectionDraft(pending);
  }
  const savedIds = new Set(savedSelection.members.map((user) => user.id));
  const draftIds = new Set(settingsSelection.members.map((user) => user.id));
  const addedMembers = settingsSelection.members.filter((user) => !savedIds.has(user.id));
  const removedMembers = savedSelection.members.filter((user) => !draftIds.has(user.id));
  const isLeaderChanged =
    settingsSelection.leaderId !== null && settingsSelection.leaderId !== savedLeaderId;
  const isSelectionChanged = addedMembers.length + removedMembers.length > 0 || isLeaderChanged;
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const isPlannedChanged =
    plannedDraft !== null && plannedValue !== settingsDetail?.planned_sessions;
  const hasSettingsChanges = isTeamNameChanged || isPlannedChanged || isSelectionChanged;
  const canSaveSettings =
    (isGroupSettings ? Boolean(settingsDetail) : Boolean(onSaveAdvSettings)) &&
    hasSettingsChanges &&
    !plannedDraftError &&
    teamNameValue.trim() !== '' &&
    settingsSelection.leaderId !== null &&
    !isSavingSettings;
  const clearSettingsDrafts = () => {
    setTeamNameDraft(null);
    setPlannedDraft(null);
    setSelectionDraft(null);
  };
  const saveSettingsSelection = async () => {
    if (!canSaveSettings || settingsSelection.leaderId === null) return;
    // 서버에는 앞뒤 공백을 뺀 이름이 저장되므로 초안도 맞춰 둔다.
    if (teamNameDraft !== null) setTeamNameDraft(teamNameDraft.trim());
    if (!isGroupSettings) {
      if (!teamSettingsTeamId || !onSaveAdvSettings) return;
      if (!window.confirm('팀 설정 변경(이름·팀장·팀원)을 적용할까요?')) return;
      setIsSavingSettings(true);
      try {
        const saved = await onSaveAdvSettings(
          teamSettingsTeamId,
          {
            teamName: isTeamNameChanged ? teamNameValue.trim() : undefined,
            leaderId: isLeaderChanged ? settingsSelection.leaderId : undefined,
          },
          addedMembers.map((user) => user.id),
          settingsMembers
            .filter((member) => removedMembers.some((user) => user.id === member.userId))
            .map((member) => Number(member.id)),
        );
        if (saved) clearSettingsDrafts();
      } finally {
        setIsSavingSettings(false);
      }
      return;
    }
    const enrollmentOfUser = (userId: number) =>
      seasonRoster?.find((entry) => entry.userId === userId)?.enrollmentId;
    // 해제할 팀원은 이미 이 팀 구성원이므로 그룹 상세(ATT-25)의 등록 id를 쓴다.
    const memberEnrollmentOf = (userId: number) => {
      const id = settingsMembers.find((member) => rosterUserOf(member.id)?.id === userId)?.id;
      return id === undefined ? undefined : Number(id);
    };
    const leaderUser = settingsSelection.members.find(
      (user) => user.id === settingsSelection.leaderId,
    );
    const add = addedMembers.map((user) => enrollmentOfUser(user.id));
    const remove = removedMembers.map((user) => memberEnrollmentOf(user.id));
    const leader = isLeaderChanged ? enrollmentOfUser(settingsSelection.leaderId) : null;
    // 등록 id를 못 찾은 회원이 있으면 일부만 저장되지 않게 요청을 보내지 않는다.
    const missingNames = [
      ...addedMembers.filter((_user, index) => add[index] === undefined),
      ...removedMembers.filter((_user, index) => remove[index] === undefined),
      ...(leader === undefined && leaderUser ? [leaderUser] : []),
    ].map((user) => user.name);
    if (missingNames.length > 0) {
      alert(
        `${missingNames.join(', ')}님이 이 반기 명단에 없어 저장하지 않았습니다. 반기 관리에서 명단에 먼저 추가해 주세요.`,
      );
      return;
    }
    if (!window.confirm('스터디 설정 변경(이름·스터디장·스터디원·회차)을 적용할까요?')) return;
    setIsSavingSettings(true);
    try {
      const saved = await groupSettings.saveSettings({
        name: isTeamNameChanged ? teamNameValue.trim() : null,
        plannedSessions: isPlannedChanged ? plannedValue : null,
        add: add.flatMap((id) => id ?? []),
        remove: remove.flatMap((id) => id ?? []),
        leader: leader ?? null,
      });
      if (saved) clearSettingsDrafts();
    } finally {
      setIsSavingSettings(false);
    }
  };
  const canCreateStudy =
    newStudySelection.members.length >= 2 &&
    (!canSelectStudyTrack || newStudyTrack !== null) &&
    Number(newStudyPlanned) >= newStudyPlannedMin &&
    Number(newStudyPlanned) <= newStudyPlannedMax;

  const openCreateStudyModal = () => {
    setNewStudyName('');
    setNewStudyNameError(undefined);
    setNewStudyLeaderError(undefined);
    setNewStudySelection(EMPTY_MEMBER_SELECTION);
    setNewStudyKind('GENERAL');
    setNewStudyTrack(null);
    setNewStudyPlannedDrafts({});
    setNewStudyPlannedError('');
    setShowCreateStudyModal(true);
  };

  const [pendingCreatedTeamId, setPendingCreatedTeamId] = useState<string | null>(null);
  const [isCreatingStudy, setIsCreatingStudy] = useState(false);
  const handleCreateStudy = async () => {
    if (isCreatingStudy) return;
    const name = newStudyName.trim();
    if (!name) {
      setNewStudyNameError('스터디명을 입력해 주세요.');
      document.getElementById('new-study-name')?.focus();
      return;
    }
    const enrollmentOf = (userId: number) =>
      seasonRoster?.find((entry) => entry.userId === userId)?.enrollmentId;
    const leaderEnrollmentId = newStudySelection.leaderId
      ? enrollmentOf(newStudySelection.leaderId)
      : undefined;
    if (!newStudySelection.leaderId) {
      setNewStudyLeaderError('스터디장을 골라 주세요.');
      return;
    }
    if (leaderEnrollmentId === undefined) {
      const leaderName = newStudySelection.members.find(
        (member) => member.id === newStudySelection.leaderId,
      )?.name;
      alert(
        `${leaderName ?? '스터디장'}님이 이 반기 명단에 없어 스터디를 만들지 않았습니다. 반기 관리에서 명단에 먼저 추가해 주세요.`,
      );
      return;
    }
    // 등록 id를 못 찾은 회원이 있으면 그 회원이 빠진 채 만들어지지 않게 멈춘다.
    const missingNames = newStudySelection.members
      .filter((member) => enrollmentOf(member.id) === undefined)
      .map((member) => member.name);
    if (missingNames.length > 0) {
      alert(
        `${missingNames.join(', ')}님이 이 반기 명단에 없어 스터디를 만들지 않았습니다. 반기 관리에서 명단에 먼저 추가해 주세요.`,
      );
      return;
    }
    const isVacation = termPeriod === 'VACATION';
    const studyKind = isVacation ? newStudyKind : 'GENERAL';
    setIsCreatingStudy(true);
    const result = await onCreateStudy?.({
      baseTerm: currentCohort,
      periodType: isVacation ? 'VACATION' : 'SEMESTER',
      request: {
        group_type: 'STUDY',
        study_kind: studyKind === 'MENTORING' ? 'MENMEN' : 'GENERAL',
        ...(studyKind === 'MENTORING' && newStudyTrack ? { track: newStudyTrack } : {}),
        name,
        planned_sessions: Number(newStudyPlanned),
        leader_enrollment_id: leaderEnrollmentId,
        member_enrollment_ids: newStudySelection.members.flatMap(
          (member) => enrollmentOf(member.id) ?? [],
        ),
      },
    }).finally(() => setIsCreatingStudy(false));
    if (!result) return;
    if ('error' in result) {
      if (typeof result.error === 'string') alert(result.error);
      else alertApiError(result.error);
      return;
    }
    // 새 스터디가 목록에 들어온 뒤에 고른다. 먼저 고르면 목록의 첫 스터디로 잠깐 바뀌었다가 돌아와 화면이 깜빡인다.
    setPendingCreatedTeamId(result.teamId);
    setShowCreateStudyModal(false);
  };
  useEffect(() => {
    if (pendingCreatedTeamId === null) return;
    if (!availableTeams.some((team) => team.id === pendingCreatedTeamId)) return;
    setSelectedTeamId(pendingCreatedTeamId);
    setIsPeekOpen(true);
    setPendingCreatedTeamId(null);
  }, [availableTeams, pendingCreatedTeamId]);

  const [termFilter] = useState<string>('ALL'); // "ALL" | "28" | "27" | "26"
  // Settings: Committed/Saved State vs Modal Draft State
  // 주차 날짜는 DB 값(weekDates)으로 채운다. 아래 효과가 기수별 DB 매핑을 넣기 전까지는 비어 있다.
  const [legacyWeekDates, setSavedWeekDateMapping] = useState<Record<number, string>>({});
  const savedWeekDateMapping = useMemo(
    () =>
      category === 'STUDY'
        ? Object.fromEntries(
            (shownStudySheet?.rounds ?? []).flatMap((round) =>
              round.held_on ? [[round.round_no, round.held_on]] : [],
            ),
          )
        : category === 'SESSION'
          ? shownBaseSheet
            ? baseSheetDates(shownBaseSheet)
            : NO_WEEK_DATES
          : isAdvSheetView
            ? advDashboard
              ? advSheetDates(advDashboard)
              : NO_WEEK_DATES
            : legacyWeekDates,
    [advDashboard, category, isAdvSheetView, legacyWeekDates, shownBaseSheet, shownStudySheet],
  );
  const [savedCustomColOrder, setSavedCustomColOrder] = useState<string[] | null>(null);

  const [customColOrder, setCustomColOrder] = useState<string[] | null>(null);

  // ADV 부문 전체는 주차 날짜가 DB의 기수별 매핑이다. 기수를 바꾸거나 DB 값이 바뀌면 화면 매핑도 그 값으로 맞춘다.
  const dbWeekDates = weekDatesProp ? (weekDatesProp[viewCohort] ?? NO_WEEK_DATES) : null;
  useEffect(() => {
    if (!dbWeekDates) return;
    setSavedWeekDateMapping({ ...dbWeekDates });
  }, [dbWeekDates]);

  const handleOpenSettingsModal = () => {
    setCustomColOrder(savedCustomColOrder ? [...savedCustomColOrder] : null);
    setDraggedColIdx(null);
    setDropTarget(null);
    setShowSettingsModal(true);
  };

  const handleCloseOrCancelSettings = () => {
    const isDirty = JSON.stringify(customColOrder) !== JSON.stringify(savedCustomColOrder);
    if (isDirty && !window.confirm(DISCARD_INPUT_MESSAGE)) return;
    setCustomColOrder(savedCustomColOrder ? [...savedCustomColOrder] : null);
    setDraggedColIdx(null);
    setDropTarget(null);
    setShowSettingsModal(false);
  };

  const [isSavedFeedback, setIsSavedFeedback] = useState(false);

  const handleSaveSettings = () => {
    setSavedCustomColOrder(customColOrder ? [...customColOrder] : null);
    setIsSavedFeedback(true);
    setTimeout(() => setIsSavedFeedback(false), 2000);
  };

  const handleSaveAndExportCsv = () => {
    setSavedCustomColOrder(customColOrder ? [...customColOrder] : null);
    handleExportCsv();
    setShowSettingsModal(false);
  };

  /**
   * 총점수 집계 머리글의 배점 안내. 보는 반기에 적용된 점수 규칙에서 읽고, 못 읽으면 `-`로 둔다.
   */
  const { data: appliedScoreRule } = useLoaded(
    showsMatrixSummary && category !== 'STUDY' ? (viewSemester?.semester ?? null) : null,
    fetchAppliedScoreRule,
    true,
  );
  const ruleNotes = useMemo(
    () => (appliedScoreRule ? regularRuleNotes(appliedScoreRule) : null),
    [appliedScoreRule],
  );

  // Column Drag & Drop State with | indicator between columns
  const [draggedColIdx, setDraggedColIdx] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    index: number;
    position: 'left' | 'right';
  } | null>(null);

  const handleColDragStart = (e: React.DragEvent, index: number) => {
    setDraggedColIdx(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleColDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedColIdx === null) {
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const position: 'left' | 'right' = mouseX < rect.width / 2 ? 'left' : 'right';
    setDropTarget({ index, position });
  };

  const handleColDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (draggedColIdx === null || dropTarget === null) {
      setDraggedColIdx(null);
      setDropTarget(null);
      return;
    }

    let insertIndex = dropTarget.position === 'left' ? dropTarget.index : dropTarget.index + 1;
    if (draggedColIdx < insertIndex) {
      insertIndex--;
    }

    if (draggedColIdx !== insertIndex && insertIndex >= 0 && insertIndex < activeModalCols.length) {
      const newCols = [...activeModalCols];
      const [removed] = newCols.splice(draggedColIdx, 1);
      newCols.splice(insertIndex, 0, removed);
      setCustomColOrder(newCols.map((c) => c.id));
    }

    setDraggedColIdx(null);
    setDropTarget(null);
  };

  const handleColDragEnd = () => {
    setDraggedColIdx(null);
    setDropTarget(null);
  };

  const isAllSelected = selectedTeamId === 'ALL';
  const [studyScoreView, setStudyScoreView] = useState<StudyScoreView>(() => {
    const saved = readStorage('boaz_study_score_view', 'session');
    return saved === 'MENTORING' || saved === 'GENERAL' ? saved : 'ALL';
  });
  useEffect(() => {
    if (category === 'STUDY') writeStorage('boaz_study_score_view', studyScoreView, 'session');
  }, [category, studyScoreView]);
  // 스터디의 '전체' 선택은 점수 현황 표다. 회차를 고르지 않으므로 주차 줄을 숨긴다.
  const showStudyScore = category === 'STUDY' && isAllSelected;

  const selectedTeam: TeamMeta = useMemo(
    () =>
      isAllSelected
        ? {
            id: 'ALL',
            name: category === 'ADV' ? ADV_SCORE_SUMMARY_TITLE : '전체 통합 출결 현황',
            leader: '',
            description: '전체 트랙 및 소속 팀 통합 명단',
            memberCount: attendees.length,
          }
        : viewAdvTrack
          ? {
              id: selectedTeamId,
              name: advTrackViewTitle(viewAdvTrack),
              leader: '',
              description: '',
              memberCount: 0,
              track: viewAdvTrack,
            }
          : availableTeams.find((t) => t.id === selectedTeamId) ||
            availableTeams[0] || {
              id: '',
              name: '선택된 팀',
              leader: '',
              description: '',
              memberCount: 0,
            },
    [attendees, availableTeams, category, isAllSelected, selectedTeamId, viewAdvTrack],
  );
  const isMentoringStudy =
    category === 'STUDY' && termPeriod === 'VACATION' && selectedTeam.studyKind === 'MENTORING';

  // 선택한 팀·주차의 출결 명단
  const baseAttendees = isAllSelected
    ? attendees
    : viewAdvTrack
      ? attendees.filter((a) => a.track === viewAdvTrack)
      : attendees.filter((a) => a.teamId === (selectedTeam?.id || ''));

  // 점수는 화면에서 계산하지 않고 점수 API에서 받는다(API가 적용 중인 점수 규칙으로 계산한다).
  // 출결 기록(attendance)이 바뀌면 다시 읽어, 저장한 출결이 점수에 바로 반영된다.
  const scoreGroup = category === 'STUDY' ? 'STUDY' : category === 'ADV' ? 'ADV' : 'BASE';
  const scorePeriod = usesOneToEightWeeks ? '방학' : '학기';
  const scoreScope = [scoreGroup, scorePeriod, termPeriod, viewCohort, viewSemester?.semester].join(
    ':',
  );
  const [scoreState, setScoreState] = useState<{
    scope: string;
    scores: ReadonlyMap<string, MemberScore> | null;
    error: unknown;
  }>({ scope: '', scores: null, error: null });
  const [scoreReloadCount, setScoreReloadCount] = useState(0);
  // ADV는 주차를 고를 때마다 attendance가 바뀌므로, 저장한 뒤 다시 읽는 전체 주차 출석부를 따른다.
  const scoreSource = category === 'ADV' ? advDashboard : attendance;
  // 아직 읽지 않았거나 읽지 못했으면 null이다. 0점과 구분해 점수 칸에 `-`를 보인다.
  const memberScores = scoreState.scope === scoreScope ? scoreState.scores : null;
  const scoreFailure = scoreState.scope === scoreScope ? toLoadFailure(scoreState.error) : null;
  useEffect(() => {
    if (!isDbCategory) return;
    let isCancelled = false;
    const load = async (): Promise<Map<string, MemberScore>> => {
      if (scoreGroup === 'ADV') {
        const response = await fetchAttendanceScores({
          semester: viewSemester?.semester,
          group: scoreGroup,
          period: scorePeriod,
        });
        return new Map(
          response.teams.flatMap((team) =>
            team.members.map((row) => [
              // 옛 점수 API의 memberId는 팀 소속 id라, 출석부와 같이 있는 회원 id로 맞춘다.
              memberScoreKey(team.teamId, String(row.userId), row.subType),
              row,
            ]),
          ),
        );
      }
      const response = await fetchSeasonScores(await fetchSeasonIdOfTerm(viewCohort), termPeriod);
      if (scoreGroup === 'BASE') return baseMemberScores(response.rows);
      return new Map(
        response.rows.flatMap((row) =>
          row.study_groups.flatMap((group) => {
            const subTypes =
              group.study_kind === 'MENMEN' ? (['멘멘', '친바'] as const) : ([''] as const);
            return subTypes.map((subType) => {
              const memberId = String(row.enrollment_id);
              return [
                memberScoreKey(String(group.group_id), memberId, subType),
                studyMemberScore(row, group, subType),
              ];
            });
          }),
        ),
      );
    };
    load()
      .then((result) => {
        if (!isCancelled) setScoreState({ scope: scoreScope, scores: result, error: null });
      })
      .catch((error: unknown) => {
        if (!isCancelled) setScoreState({ scope: scoreScope, scores: null, error });
      });
    return () => {
      isCancelled = true;
    };
  }, [
    scoreSource,
    isDbCategory,
    scoreGroup,
    scorePeriod,
    scoreReloadCount,
    scoreScope,
    termPeriod,
    viewCohort,
    viewSemester?.semester,
  ]);
  const apiScoreOf = useCallback(
    (teamId: string, memberId: string, subType?: '멘멘' | '친바' | null) =>
      memberScoreOf(memberScores, scoreGroup === 'BASE' ? '' : teamId, memberId, subType),
    [memberScores, scoreGroup],
  );

  // 주차별 상태·사유는 화면에서 만들지 않고 DB의 출결 기록(주차별 세션)에서 그대로 읽는다.
  // 그래서 ADV 출결 입력 탭이나 이 화면에서 바꾼 값이 그대로 보인다.
  const resolveStudyCell = useCallback(
    (
      teamId: string,
      weekNum: number,
      memberId: string,
      typeLabel?: '멘멘' | '친바',
    ): { status: AttendStatus; memo?: string } | undefined => {
      if (!isDbCategory || !attendance) return undefined;
      const team =
        category === 'SESSION'
          ? { id: teamId }
          : studyTeams?.find((candidate) => candidate.id === teamId);
      if (!team) return undefined;
      const cell = getStudyCell(
        attendance,
        team.id,
        weekNum,
        typeLabel ? `${memberId}:${typeLabel}` : memberId,
      );
      if (!cell || !typeLabel) return cell;
      return {
        status: cell.status,
        memo: getStudyCell(attendance, team.id, weekNum, memberId)?.memo ?? cell.memo,
      };
    },
    [attendance, category, isDbCategory, studyTeams],
  );

  const currentTeamAttendees = baseAttendees.map((attendee): InternalAttendee => {
    const cell = resolveStudyCell(attendee.teamId, selectedWeek, attendee.id);
    return {
      ...attendee,
      originalId: attendee.id,
      weekNum: selectedWeek,
      status: (cell?.status ?? 'unmarked') as AttendStatus,
      checkedInAt: '-',
      reason: cell?.memo,
    };
  });

  const filteredAttendees = useMemo(() => {
    // 행 순서는 서버가 준 그대로 둔다.
    return currentTeamAttendees.filter((a) => {
      if (termFilter !== 'ALL') {
        if (`${a.term}` !== termFilter) {
          return false;
        }
      }
      if (attendStatusFilter !== 'ALL' && a.status !== attendStatusFilter) {
        return false;
      }
      if (attendeeSearch.trim()) {
        const q = attendeeSearch.toLowerCase();
        const matchName = (a.name || '').toLowerCase().includes(q);
        const matchTrack = trackNameOf(a.track, a.term).toLowerCase().includes(q);
        const matchTeam = (a.teamName || '').toLowerCase().includes(q);
        if (!matchName && !matchTrack && !matchTeam) {
          return false;
        }
      }
      return true;
    });
  }, [currentTeamAttendees, termFilter, attendStatusFilter, attendeeSearch]);

  // ADV Overall Matrix Rows calculation & BASE Term (전체 주차) Matrix calculation
  const isMatrixMode =
    (category === 'ADV' && (isAllSelected || selectedWeek === 0)) ||
    (category === 'SESSION' && selectedWeek === 0);

  const distinctMembers = useMemo(() => {
    const map = new Map<string, InternalAttendee>();
    baseAttendees.forEach((a) => {
      const baseId = a.originalId || String(a.id || '');
      // 두 ADV 팀에 속한 병행 회원은 팀마다 한 줄이다(ATT-41).
      const rowKey = `${a.teamId}:${baseId}`;
      if (!map.has(rowKey)) {
        map.set(rowKey, { ...a, id: baseId, originalId: baseId });
      }
    });
    return Array.from(map.values());
  }, [baseAttendees]);

  const currentTermWeeks = roundColumns;

  // 주차 선택 시 매트릭스 표에서 해당 주차 컬럼만 필터링 (0주차는 전체 8주차 표시)
  const displayedMatrixWeeks = useMemo(() => {
    if (selectedWeek === 0) {
      return currentTermWeeks;
    }
    return currentTermWeeks.filter((w) => w.weekNum === selectedWeek);
  }, [currentTermWeeks, selectedWeek]);

  /** 서버가 고칠 수 있다고 준 BASE 주차인지(ATT-37의 can_edit). */
  const canEditBaseWeek = useCallback(
    (weekNum: number) =>
      shownBaseSheet?.weeks.find((week) => week.week_no === weekNum)?.can_edit ?? false,
    [shownBaseSheet],
  );

  // 진행된(종료·진행 중) 주차만 직접 출결 선택 가능.
  // BASE의 지난(CLOSED) 주차는 값만 보이고, 표 위의 수정 버튼을 눌러야 고칠 수 있다.
  const isWeekDirectEditable = useCallback(
    (weekNum: number) => {
      // ADV: 팀장 입력이 시작되기 전의 진행 중 주차만 바로 고른다. 팀 화면은 출석부(ATT-41)가 준 값으로 정한다.
      if (isAdvSheetView) return advEditMode === 'INLINE';
      if (category === 'ADV')
        return (
          canWriteAdv &&
          !isArchivedView &&
          isAdvDirectWeek(weekNum, advLeaderEntryFromWeek) &&
          weekStatusOf(weeks, weekNum) === 'OPEN'
        );
      // BASE: 지난 주차만 잠기고, 진행 중·아직 오지 않은 주차는 이 화면에서 버튼으로 입력한다.
      if (category === 'SESSION')
        return canEditBaseWeek(weekNum) && weekStatusOf(weeks, weekNum) !== 'CLOSED';
      return !isArchivedView && usesOneToEightWeeks && isHeldWeek(weeks, weekNum);
    },
    [
      advEditMode,
      advLeaderEntryFromWeek,
      canEditBaseWeek,
      canWriteAdv,
      category,
      isAdvSheetView,
      isArchivedView,
      usesOneToEightWeeks,
      weeks,
    ],
  );

  // BASE 단일 팀 표: 지난(CLOSED) 주차가 아니면(진행 중·아직 오지 않은 주차 모두) 이 탭에서 버튼으로 상태를 입력한다.
  // 지난 주차는 값만 보이고, 수정 버튼(weekEditButton)을 누르면 상태를 고친다.
  // weekNum이 없으면 지금 선택한 주차를 본다.
  const isBaseWeekSelectable = (weekNum?: number) => {
    if (category !== 'SESSION' && category !== 'ADV') return false;
    // ADV 전체 주차 화면은 주차별 행이 섞여 있어(직접 입력 주차 행만 버튼이 나오는 어색함) 보기 전용이다. 주차를 골라 입력한다.
    if (category === 'ADV' && selectedWeek === 0) return false;
    return isWeekDirectEditable(weekNum ?? selectedWeek);
  };
  const editStatusOptions = category === 'ADV' ? ADV_STATUS_OPTIONS : BASE_STATUS_OPTIONS;
  /** 수정 버튼 없이 바로 고르는 칸의 상태. 부문 전체는 지금처럼 비대면이 없다. */
  const inlineStatusOptions = viewAdvTrack ? BASE_STATUS_OPTIONS : editStatusOptions;
  /** 주차 하나 표의 출결 칸에 놓이는 상태 버튼 수. 글자만 보이면 0이다. */
  const statusButtonCount =
    isTableEditMode && category !== 'STUDY' && !isMatrixMode
      ? editStatusOptions.length
      : isBaseWeekSelectable()
        ? inlineStatusOptions.length
        : 0;

  // 열 너비는 표 모양(열 구성)마다 따로 기억한다. 한 표에서 끈 너비가 열 구성이 다른 표로 옮겨 가지 않는다.
  const tableLayoutKey = [
    category,
    termPeriod,
    isAllSelected,
    selectedWeek === 0,
    displayedMatrixWeeks.length,
    isMentoringStudy,
    statusButtonCount,
    viewAdvTrack !== undefined,
  ].join('|');
  // 이름 열 너비는 고른 팀이 아니라 탭 전체의 이름으로 정한다. 팀을 옮겨도 비율이 그대로다.
  const nameWidth = useMemo(
    () => nameColumnWidth(attendees.map((row) => row.name)).width,
    [attendees],
  );
  const matrixTableColumns = useMemo(
    () =>
      matrixColumns({
        weeks: displayedMatrixWeeks,
        isAdv: category === 'ADV',
        isSummary: showsMatrixSummary,
        ruleNotes,
        nameWidth,
      }),
    [category, displayedMatrixWeeks, nameWidth, ruleNotes, showsMatrixSummary],
  );
  const studyTableColumns = useMemo(
    () =>
      studyTeamColumns({
        rounds: displayedMatrixWeeks,
        isMentoring: isMentoringStudy,
        isSingleRound: selectedWeek !== 0,
        isEditing: isTableEditMode,
        nameWidth,
      }),
    [displayedMatrixWeeks, isMentoringStudy, isTableEditMode, nameWidth, selectedWeek],
  );
  const rosterTableColumns = weekRosterColumns({
    isAdv: category === 'ADV',
    isAdvTrackView: viewAdvTrack !== undefined,
    statusButtonCount,
    week: currentTermWeeks.find((week) => week.weekNum === selectedWeek),
  });
  /** 지금 보이는 표의 열. */
  const tableColumns: readonly TableColumn<string>[] =
    category === 'STUDY'
      ? studyTableColumns
      : isMatrixMode
        ? matrixTableColumns
        : rosterTableColumns;
  const minColWidths = Object.fromEntries(
    tableColumns.map(({ id, minWidth = 0 }) => [id, minWidth]),
  );
  const {
    colWidths,
    hasResized,
    widthOf,
    handleProps,
    tableStyleOf: resizableTableStyle,
  } = useFillColumnResize({
    layoutKey: tableLayoutKey,
    defaults: Object.fromEntries(tableColumns.map(({ id, width }) => [id, width])),
    // 남는 폭은 마지막 열이 받는다.
    fillKey: tableColumns.at(-1)?.id ?? '',
    fillsFromStart: viewAdvTrack === undefined || isMatrixMode,
    minWidths: minColWidths,
    // 탭마다 화면이 따로 떠 있어 key를 나눈다. 한 탭 안의 표는 layoutKey로 갈린다.
    storageKey: `boaz_table_columns:attendance-${category.toLowerCase()}`,
  });
  const tableResize = {
    handleProps,
    widthOf: (id: string) => {
      const width = widthOf(id);
      return width === undefined ? undefined : Math.max(width, minColWidths[id]);
    },
  };

  /** 표 최소 너비: 열 너비의 합. 끌기 전에는 표마다 정한 폭보다 좁아지지 않는다. */
  const tableMinWidth = (() => {
    const sum = tableColumns.reduce(
      (total, { id }) => total + Math.max(colWidths[id], minColWidths[id]),
      0,
    );
    if (category === 'STUDY' || hasResized) return sum;
    if (isMatrixMode) return Math.max(sum, 850);
    // 지난 주차와 ADV의 팀장 입력 주차는 수정을 누르면 넓어진다.
    const isWeekEditable = isWeekDirectEditable(selectedWeek);
    return Math.max(
      sum -
        colWidths.status +
        defaultStatusColWidth(
          category === 'ADV',
          statusButtonCount || (isWeekEditable ? inlineStatusOptions.length : 0),
        ),
      690,
    );
  })();

  // 병행은 그 반기 등록에 병행 부문이 있는 사람이다(member_enrollment.parallel_track). BASE는 출석부의 is_parallel이다.
  // ADV 출석부에는 병행 여부가 없어 반기 명단(ATT-18)에서 읽는다. 명단을 읽지 못했으면 null이다.
  const concurrentMemberIds = useMemo(() => {
    if (category === 'ADV')
      return (
        seasonRoster &&
        new Set(
          seasonRoster
            .filter((entry) => entry.parallelTrack)
            .map((entry) => String(entry.enrollmentId)),
        )
      );
    return new Set(
      shownBaseSheet?.rows.filter((row) => row.is_parallel).map((row) => String(row.enrollment_id)),
    );
  }, [category, seasonRoster, shownBaseSheet]);
  const matrixRows = useMemo(() => {
    return distinctMembers.map((member) => {
      const weekData: Record<
        number,
        { status: AttendStatus; memo?: string; checkedInAt?: string }
      > = {};
      let absenceCount = 0;
      let unexcusedAbsenceCount = 0;
      let lateEarlyLeaveCount = 0;
      let remoteCount = 0;

      currentTermWeeks.forEach((w) => {
        const currentWeekNum = w.weekNum;
        const cell = resolveStudyCell(member.teamId ?? '', currentWeekNum, member.id);
        const status: AttendStatus = cell?.status ?? 'unmarked';
        const memo: string | undefined = cell?.memo;
        const checkedInAt: string | undefined = '-';

        weekData[currentWeekNum] = { status, memo, checkedInAt };

        if (status === 'absent') {
          absenceCount++;
        } else if (status === 'unexcusedAbsent') {
          unexcusedAbsenceCount++;
        } else if (status === 'late' || status === 'earlyLeave' || status === 'unexcusedLate') {
          lateEarlyLeaveCount++;
        } else if (status === 'remote') {
          remoteCount++;
        }
      });

      // 총점은 점수 API가 계산한 값이다(스터디: 개근·수료·감점 + 팀장 가점, BASE·ADV: 감점 + 무단지각 3회 환산).
      const apiScore = apiScoreOf(
        member.teamId,
        category === 'ADV' ? String(member.userId) : member.id,
      );
      // BASE는 점수를 매기지 않는 사람(수료·탈퇴 등)의 줄이 응답에 없어, 0점과 구분해 `-`로 보인다.
      const totalScore =
        memberScores && (apiScore?.totalScore ?? (category === 'SESSION' ? null : 0));

      return {
        id: member.id,
        name: member.name,
        term: member.term,
        track: member.track,
        teamId: member.teamId || '',
        teamName: member.teamName || '',
        isInactive: member.isInactive ?? false,
        weekData,
        absenceCount,
        unexcusedAbsenceCount,
        lateEarlyLeaveCount,
        remoteCount,
        totalScore,
        isConcurrent:
          concurrentMemberIds &&
          shouldShowConcurrentColumn(category) &&
          concurrentMemberIds.has(member.originalId ?? member.id),
      };
    });
  }, [
    category,
    termPeriod,
    distinctMembers,
    concurrentMemberIds,
    studyMembers,
    viewCohort,
    currentTermWeeks,
    attendance,
    studyTeams,
    resolveStudyCell,
    apiScoreOf,
    memberScores,
  ]);

  const filteredMatrixRows = useMemo(() => {
    // 행 순서는 서버가 준 그대로 둔다.
    return matrixRows.filter((row) => {
      if (termFilter !== 'ALL') {
        if (`${row.term}` !== termFilter) {
          return false;
        }
      }
      if (attendeeSearch.trim()) {
        const q = attendeeSearch.toLowerCase();
        const match =
          (row.name || '').toLowerCase().includes(q) ||
          trackNameOf(row.track, row.term).toLowerCase().includes(q) ||
          (row.teamName || '').toLowerCase().includes(q) ||
          `${row.term || ''}`.includes(q);
        if (!match) {
          return false;
        }
      }
      if (attendStatusFilter !== 'ALL') {
        const hasStatus = displayedMatrixWeeks.some(
          (w) => row.weekData[w.weekNum]?.status === attendStatusFilter,
        );
        if (!hasStatus) {
          return false;
        }
      }
      return true;
    });
  }, [matrixRows, termFilter, attendeeSearch, attendStatusFilter, displayedMatrixWeeks]);

  const studyTeamRows = useMemo(() => {
    if (category !== 'STUDY') {
      return [];
    }
    return filteredMatrixRows.filter((r) => r.teamId === (selectedTeam?.id || ''));
  }, [category, filteredMatrixRows, selectedTeam]);

  const displayedStudyTeamRows = useMemo(() => {
    if (!isMentoringStudy) {
      return studyTeamRows.map((row) => ({
        ...row,
        studyTypeLabel: null as '멘멘' | '친바' | null,
        studyTypeIndex: 0,
        attendedCount: memberScores && (apiScoreOf(row.teamId, row.id)?.attendedCount ?? 0),
        hasAllStudyRounds: apiScoreOf(row.teamId, row.id)?.hasAllStudyRounds ?? false,
      }));
    }

    return studyTeamRows.flatMap((row) =>
      (['멘멘', '친바'] as const).map((studyTypeLabel, studyTypeIndex) => {
        const typedRowId = `${row.id}:${studyTypeLabel}`;
        const weekData = { ...row.weekData };

        currentTermWeeks.forEach((week) => {
          const synced = resolveStudyCell(row.teamId, week.weekNum, row.id, studyTypeLabel);
          if (synced) {
            weekData[week.weekNum] = { ...weekData[week.weekNum], ...synced };
            return;
          }
        });

        const score = apiScoreOf(row.teamId, row.id, studyTypeLabel);
        return {
          ...row,
          id: typedRowId,
          weekData,
          studyTypeLabel,
          studyTypeIndex,
          totalScore: memberScores && (score?.totalScore ?? 0),
          attendedCount: memberScores && (score?.attendedCount ?? 0),
          hasAllStudyRounds: score?.hasAllStudyRounds ?? false,
        };
      }),
    );
  }, [
    category,
    currentTermWeeks,
    isMentoringStudy,
    studyTeamRows,
    termPeriod,
    attendance,
    studyTeams,
    resolveStudyCell,
    apiScoreOf,
    memberScores,
  ]);

  /** 출석부 칸 하나를 저장한다(BASE ATT-38, ADV ATT-42). */
  function saveSheetCell<Request extends { cells: readonly { record_id: number | null }[] }>(
    request: Request | null,
    canEdit: boolean,
    reason: string | undefined,
    save: (request: Request, onSaved: () => void) => Promise<void>,
  ) {
    // 저장할 것이 없으면 사유 창도 닫는다(열려 있지 않으면 아무 일 없음). 이미 같은 상태면 알릴 것이 없다.
    if (!request) {
      if (!canEdit) showErrorToast('이 주차는 수정할 수 없습니다.');
      setPendingStudyChange(null);
      return;
    }
    // 기존 기록은 사유가 있어야 고칠 수 있다. 사유 창은 저장에 성공했을 때만 닫는다.
    if (request.cells[0].record_id !== null && !reason) return;
    void save(request, () => setPendingStudyChange(null));
  }

  /** 이 화면에서 바꾼 상태를 공용 저장소(DB)에 저장한다. rawId는 멤버ID 또는 "멤버ID:멘멘"/"멤버ID:친바". */
  function reportStudyChange(
    rawId: string,
    weekNum: number,
    change: Partial<AttendanceChange>,
    reason?: string,
  ) {
    if (!isDbCategory || isArchivedView) return;
    const [memberId] = rawId.split(':');
    // 다시 읽기에 실패한 뒤에도 사유 창에서 다시 저장할 수 있게 둔다. 옛 version이면 서버가 거절한다.
    if (category === 'SESSION') {
      if (isSavingBaseCell || isLoadingBaseSheet || !baseSheet || !change.status) return;
      saveSheetCell(
        baseCellRequest(baseSheet, Number(memberId), weekNum, change.status, reason),
        canEditBaseCell(baseSheet, Number(memberId), weekNum),
        reason,
        saveBaseCell,
      );
      return;
    }
    if (isAdvSheetView) {
      if (isSavingAdvCell || isLoadingAdvSheet || !advWeekSheet || !activeAdvTeamId) return;
      if (!change.status) return;
      saveSheetCell(
        advCellRequest(advWeekSheet, activeAdvTeamId, Number(memberId), change.status, reason),
        editableAdvMember(advWeekSheet, activeAdvTeamId, Number(memberId)) !== undefined,
        reason,
        saveAdvCell,
      );
      return;
    }
    // 두 팀에 속한 회원이 있어, 지금 보는 명단(팀 하나나 부문 하나)에서 팀을 찾는다.
    const teamId = baseAttendees.find((a) => a.id === memberId)?.teamId;
    const team = studyTeams?.find((t) => t.id === teamId);
    if (!team) return;
    if (category === 'STUDY') {
      if (
        isSavingStudyCell ||
        isStudyReloadFailed ||
        !canWriteStudy ||
        !activeStudyId ||
        !change.status ||
        team.id !== String(activeStudyId)
      )
        return;
      const subType = rawId.split(':')[1];
      const studyRow: StudyRow =
        subType === '멘멘' ? 'MENMEN' : subType === '친바' ? 'CHINBA' : 'GENERAL';
      const round = studySheet?.rounds.find((item) => item.round_no === weekNum);
      const cell = round?.cells.find(
        (item) => item.enrollment_id === Number(memberId) && item.study_row === studyRow,
      );
      // 저장할 것이 없으면 사유 창도 닫는다(열려 있지 않으면 아무 일 없음).
      if (!round?.can_direct_edit || !cell) {
        setPendingStudyChange(null);
        return;
      }
      const status = studyStatusOf(change.status);
      if ((cell.record?.status ?? null) === status) {
        setPendingStudyChange(null);
        return;
      }
      if (cell.record && !reason) return;
      const cellBody = {
        enrollment_id: cell.enrollment_id,
        status,
        record_id: cell.record?.record_id ?? null,
        version: cell.record?.version ?? null,
        ...(reason ? { reason } : {}),
      };
      // 일반 스터디의 첫 기록은 진행일과 함께 저장한다(ATT-50).
      if (studyRow === 'GENERAL' && !round.held_on) {
        setHeldOnRequest({
          roundNo: round.round_no,
          description: `${studyRoundLabelOf(round.round_no)} 첫 기록을 저장하려면 진행일을 입력해주세요.`,
          currentHeldOn: null,
          first: { enrollmentId: cell.enrollment_id, status },
        });
        return;
      }
      saveStudyCells(
        {
          group_id: activeStudyId,
          round_no: round.round_no,
          study_row: studyRow,
          cells: [cellBody],
        },
        // 사유 창은 저장에 성공했을 때만 닫는다. 실패하면 입력한 사유를 두고 다시 저장하게 한다.
        () => setPendingStudyChange(null),
      );
      return;
    }
    onStudyAttendanceChange?.({
      teamId: team.id,
      weekNum,
      memberKey: rawId,
      ...change,
    });
  }

  function studyRoundLabelOf(roundNo: number): string {
    return `${selectedTeam.name} ${roundNo}회차`;
  }

  /**
   * 스터디 출결 칸 저장(ATT-50). 실패하면 알리고, 성공하든 실패하든 출결표를 다시 읽는다.
   * 다시 읽기 전의 version·진행일로 또 저장하지 않게 읽기가 끝날 때까지 잠그고,
   * 읽지 못했으면 다시 불러올 때까지 칸을 잠가 둔다(isStudyReloadFailed).
   */
  function saveStudyCells(body: SaveStudyCellRequest, onSaved: () => void) {
    setIsSavingStudyCell(true);
    void saveStudyCell(body)
      .then(
        () => true,
        (error: unknown) => {
          alertApiError(error);
          return false;
        },
      )
      .then(async (isSaved) => {
        await reloadStudySheet();
        setIsSavingStudyCell(false);
        // 창은 칸의 잠금이 풀릴 때 함께 닫아야 누른 칸으로 포커스가 돌아간다.
        if (isSaved) onSaved();
      });
  }

  /** 진행일 창의 저장: 첫 입력이면 그 칸과 함께, 변경이면 기록이 있는 칸 모두를 사유와 함께 보낸다. */
  function saveStudyHeldOn(heldOn: string, reason: string) {
    if (!heldOnRequest || !activeStudyId) return;
    const round = studySheet?.rounds.find((item) => item.round_no === heldOnRequest.roundNo);
    if (!round) {
      setHeldOnRequest(null);
      return;
    }
    // 첫 입력인데 창을 연 사이 진행일이나 그 칸의 기록이 먼저 생겼으면, 진행일 변경이 되므로 저장하지 않는다.
    const { first } = heldOnRequest;
    const firstCell = first
      ? round.cells.find(
          (cell) => cell.enrollment_id === first.enrollmentId && cell.study_row === 'GENERAL',
        )
      : undefined;
    if (first && (round.held_on || !firstCell || firstCell.record)) {
      alert(
        '그사이 이 회차의 출결이 먼저 저장되었습니다. 최신 출결을 확인한 뒤 다시 입력해 주세요.',
      );
      setHeldOnRequest(null);
      setPendingStudyChange(null);
      return;
    }
    // 직접 입력이 막힌 회차(승인 대기 등)도 서버에 보내 409 안내를 그대로 보인다.
    const cells = first
      ? [
          {
            enrollment_id: first.enrollmentId,
            status: first.status,
            record_id: null,
            version: null,
          },
        ]
      : round.cells.flatMap((cell) =>
          cell.study_row === 'GENERAL' && cell.record
            ? [
                {
                  enrollment_id: cell.enrollment_id,
                  status: cell.record.status,
                  record_id: cell.record.record_id,
                  version: cell.record.version,
                  reason,
                },
              ]
            : [],
        );
    saveStudyCells(
      {
        group_id: activeStudyId,
        round_no: round.round_no,
        study_row: 'GENERAL',
        held_on: heldOn,
        cells,
      },
      () => {
        setHeldOnRequest(null);
        setPendingStudyChange(null);
      },
    );
  }

  function handleStatusChange(attendeeId: string, newStatus: AttendStatus, targetWeekNum?: number) {
    if (isArchivedView) return;
    const targetWeek = targetWeekNum || (selectedWeek === 0 ? latestWeekNum : selectedWeek);
    reportStudyChange(attendeeId, targetWeek, { status: newStatus });
  }

  /** 고른 주차의 ADV 출석부에서 이 회원의 칸. */
  const advMemberOf = (att: InternalAttendee) =>
    isAdvSheetView
      ? advTeam?.members.find((member) => String(member.enrollment_id) === att.id)
      : undefined;
  /** 고칠 때 보이는 상태. ADV는 저장된 기록이다. */
  const editStatusOf = (att: InternalAttendee): AttendStatus =>
    isAdvSheetView ? recordedStatusOf(advMemberOf(att)) : att.status;

  /** BASE·ADV 칸의 상태를 고르면: 기록이 있으면 사유 창을 띄우고, 첫 입력이면 바로 저장한다(ATT-38·42). */
  function requestSheetStatus(att: InternalAttendee, to: AttendStatus) {
    const from = editStatusOf(att);
    if (from === to) return;
    if (from === 'unmarked') {
      handleStatusChange(att.id, to, selectedWeek);
      return;
    }
    // 기록을 지우는 것(미정)도 사유를 받는다.
    setPendingStudyChange({
      rowId: att.id,
      weekNum: selectedWeek,
      status: to,
      title: '출결 정정',
      description: `${att.name} ${selectedWeek}주차를 ${withRoParticle(ATTEND_STATUS_LABEL[to])} 바꿉니다`,
    });
  }

  /** 출결표(ATT-48)에서 이 행·회차의 칸. */
  function studyCellOf(
    row: { id: string; studyTypeLabel: '멘멘' | '친바' | null },
    weekNum: number,
  ) {
    const [memberId] = row.id.split(':');
    const studyRow: StudyRow =
      row.studyTypeLabel === '멘멘'
        ? 'MENMEN'
        : row.studyTypeLabel === '친바'
          ? 'CHINBA'
          : 'GENERAL';
    return studySheet?.rounds
      .find((round) => round.round_no === weekNum)
      ?.cells.find(
        (item) => item.enrollment_id === Number(memberId) && item.study_row === studyRow,
      );
  }

  /** 고른 회차가 승인 대기면 이 칸의 제출 항목(ATT-44). */
  function pendingItemOf(
    row: { id: string; studyTypeLabel: '멘멘' | '친바' | null },
    weekNum: number,
  ) {
    // 회차가 없으면 ADV 제출이다.
    if (!pendingSubmission || pendingSubmission.round_no === null) return undefined;
    if (weekNum !== pendingSubmission.round_no) return undefined;
    const cell = studyCellOf(row, weekNum);
    return cell
      ? pendingSubmission.items.find(
          (item) => item.enrollment_id === cell.enrollment_id && item.study_row === cell.study_row,
        )
      : undefined;
  }

  /** 승인 대기 주차면 이 ADV 팀원의 제출 항목(ATT-44). */
  const pendingAdvItemOf = (att: InternalAttendee) =>
    pendingSubmission?.round_no === null
      ? pendingSubmission.items.find((item) => String(item.enrollment_id) === att.id)
      : undefined;

  /** 사유 창의 승인. 창에 보인 제출이나 기존 기록이 달라졌으면 보내지 않고 바뀐 건수를 먼저 보인다. */
  function approveWithReason(shown: SubmissionDetail, reason: string) {
    const latest =
      pendingSubmission?.submission_id === shown.submission_id ? pendingSubmission : undefined;
    if (latest && isSameApproval(shown, latest)) {
      void approveSubmission(latest, reason);
      return;
    }
    const notice = '그사이 제출이 바뀌었습니다. 바뀐 내용을 확인한 뒤 다시 승인해 주세요.';
    const changedCount = latest ? changedRecordCountOf(latest) : 0;
    // 더는 승인 대기가 아니거나 사유가 필요 없으면 창을 닫는다. 승인 버튼이 다시 확인한다.
    if (!latest || !needsApprovalReason(latest)) {
      setApprovalReasonFor(null);
      window.alert(
        latest ? notice : '지금은 이 제출을 승인할 수 없습니다. 출결표에서 상태를 확인해 주세요.',
      );
      return;
    }
    setApprovalReasonFor(latest);
    if (changedCount === 0) {
      window.alert(notice);
      return;
    }
    const directCount = directRecordCountOf(latest);
    const directNotice =
      directCount > 0 ? `, 직접 입력한 기록 ${directCount}건을 제출 값으로 바꿉니다` : '';
    window.alert(
      `${notice}\n\n기존 기록 ${changedCount}건이 ${directCount > 0 ? '바뀌고' : '바뀝니다'}${directNotice}.`,
    );
  }

  /** 승인 대기 제출 승인(ATT-46). */
  async function approveSubmission(submission: SubmissionDetail, reason?: string) {
    if (isApproving) return;
    if (reason === undefined && needsApprovalReason(submission)) {
      setApprovalReasonFor(submission);
      return;
    }
    setIsApproving(true);
    try {
      await approveStudySubmission(
        submission.submission_id,
        submission.version,
        directRecordCountOf(submission) > 0,
        reason,
      );
      setApprovalReasonFor(null);
    } catch (cause) {
      // 실패하면 사유 창을 닫지 않아 입력한 사유가 남는다(R10-4).
      alertApiError(cause);
      if (isApiError(cause, { status: 409 }) && !RELOADABLE_APPROVAL_CONFLICTS.has(cause.code))
        setBlockedApprovalId(submission.submission_id);
    } finally {
      setIsApproving(false);
      if (category === 'ADV') reloadAdvSheet();
      else void reloadStudySheet();
      reloadSubmission();
    }
  }

  /** 스터디 칸의 상태를 고르면: 기록이 있으면 사유 창을 띄우고, 첫 입력이면 바로 저장한다(ATT-50). */
  function requestStudyStatus(
    row: { id: string; name: string; studyTypeLabel: '멘멘' | '친바' | null },
    week: { weekNum: number; label: string },
    from: AttendStatus,
    to: AttendStatus,
  ) {
    const cell = studyCellOf(row, week.weekNum);
    if (!cell?.record) {
      if (to === 'unmarked') return;
      if (confirmStatusEdit(`${row.name} ${week.label}`, from, to, STUDY_STATUS_LABEL))
        handleStatusChange(row.id, to, week.weekNum);
      return;
    }
    if (cell.record.status === studyStatusOf(to)) return;
    // 결석을 출석으로 바꾸는 것은 직접 입력으로 받지 않는다(ATT-50, 출결 담당 결정 2026-12-19).
    if (cell.record.status === 'ABSENT_STUDY' && studyStatusOf(to) === 'PRESENT') {
      alert('결석을 출석으로 바꾸려면 스터디장이 사진을 붙여 다시 제출해야 합니다.');
      return;
    }
    const type = row.studyTypeLabel ? ` ${row.studyTypeLabel} 스터디` : '';
    // 기록을 지우는 것(미기록)도 사유를 받는다(ATT-50).
    setPendingStudyChange({
      rowId: row.id,
      weekNum: week.weekNum,
      status: to,
      title: '출결 정정',
      description: `${row.name}${type} ${week.label}를 ${STUDY_STATUS_LABEL[to] ?? ATTEND_STATUS_LABEL[to]}으로 바꿉니다`,
    });
  }

  const { defaultModalCols, previewRows, defaultExportFilename } = useMemo(() => {
    const periodLabel = termPeriod === 'VACATION' ? '방학' : '학기';

    /** 열 목록에 미리보기 칸과 CSV 값을 붙인다. */
    const withCells = <Kind extends string>(
      columns: readonly TableColumn<Kind>[],
      cells: Readonly<Record<Kind, CsvCells>>,
    ): ModalColItem[] =>
      columns.map((column) => ({
        id: column.id,
        kind: column.kind,
        label: column.label,
        ...(isWeekColumn(column) ? csvWeekCells(column.weekNum) : cells[column.kind]),
      }));

    if (category === 'STUDY') {
      // 멘멘 조 이름은 부문마다 겹쳐 파일 이름에는 부문을 앞에 붙인다.
      const trackPrefix = isMentoringStudy ? `${trackNameOf(selectedTeam.track, viewCohort)}_` : '';
      const teamNameClean = `${trackPrefix}${selectedTeam?.name || '개별스터디'}`.replace(
        /[^\w가-힣]/g,
        '_',
      );
      const isLeaderRow = (row: AttendanceExportRow) =>
        apiScoreOf(row.teamId ?? '', (row.id ?? '').split(':')[0], row.studyTypeLabel ?? undefined)
          ?.isLeader ?? false;
      const cells: Record<StudyCsvKind, CsvCells> = {
        term: {
          renderCell: (row) => (
            <span className={`font-mono ${TEXT_BODY} text-sm px-3 whitespace-nowrap`}>
              {row?.term ?? 28}기
            </span>
          ),
          exportValue: termValue,
        },
        name: {
          renderCell: (row) => (
            <span className="font-semibold text-slate-900 text-sm px-4 whitespace-nowrap">
              {row?.name ?? ''}
            </span>
          ),
          exportValue: nameValue,
        },
        type: { renderCell: (row) => row.studyTypeLabel, exportValue: studyTypeValue },
        attended: {
          renderCell: (row) => (
            <span className={`font-mono text-sm ${TEXT_BODY} font-normal whitespace-nowrap`}>
              {row.attendedCount === null ? '-' : `${row.attendedCount}회`}
            </span>
          ),
          exportValue: attendedCountValue,
        },
        leader: {
          renderCell: (row) => {
            const isLeader = isLeaderRow(row);
            return (
              <span
                className={`text-sm font-semibold font-mono whitespace-nowrap ${isLeader ? 'text-slate-900' : 'text-slate-500 font-normal'}`}
              >
                {isLeader ? '1' : '-'}
              </span>
            );
          },
          exportValue: (row) => leaderValue(isLeaderRow(row)),
        },
        total: {
          renderCell: (row) =>
            row.totalScore !== null && !row.hasAllStudyRounds ? null : (
              <ScoreValue score={row.totalScore} />
            ),
          exportValue: studyScoreValue,
        },
      };
      return {
        defaultModalCols: withCells(
          studyCsvColumns(displayedMatrixWeeks, isMentoringStudy, savedWeekDateMapping),
          cells,
        ),
        previewRows: displayedStudyTeamRows,
        defaultExportFilename: `BOAZ_스터디_${teamNameClean}_출결_${periodLabel}.csv`,
      };
    }

    const countCells = (
      key: 'absenceCount' | 'unexcusedAbsenceCount' | 'lateEarlyLeaveCount' | 'remoteCount',
    ): CsvCells => ({
      renderCell: (row) => (
        <span className="font-mono text-sm whitespace-nowrap">{row?.[key] ?? 0}</span>
      ),
      exportValue: (row) => countValue(row, key),
    });
    // 미리보기 창은 ADV만 연다. BASE는 바로 내려받아 renderCell을 쓰지 않는다.
    const cells: Record<MatrixCsvKind, CsvCells> = {
      term: {
        renderCell: (row) => (
          <span className={`font-mono ${TEXT_BODY} text-sm px-2 whitespace-nowrap`}>
            {row?.term ?? 28}기
          </span>
        ),
        exportValue: termValue,
      },
      track: {
        renderCell: (row) => (
          <span className={`${TEXT_BODY} text-sm px-2.5 whitespace-nowrap`}>
            {trackNameOf(row?.track, row?.term)}
          </span>
        ),
        exportValue: (row) =>
          trackValue(
            trackNameOf(row?.track, row?.term),
            category === 'SESSION' ? BLANK_CELL : undefined,
          ),
      },
      name: {
        renderCell: (row) => (
          <span className="font-semibold text-slate-900 text-sm px-3 whitespace-nowrap">
            {row?.name ?? ''}
          </span>
        ),
        exportValue: nameValue,
      },
      absence: countCells('absenceCount'),
      unexcusedAbsence: countCells('unexcusedAbsenceCount'),
      late: countCells('lateEarlyLeaveCount'),
      remote: countCells('remoteCount'),
      concurrent: {
        renderCell: (row) => (
          <span
            className={`text-sm font-semibold whitespace-nowrap ${
              row?.isConcurrent ? 'text-indigo-700' : 'text-slate-500'
            }`}
          >
            {concurrentLabel(row?.isConcurrent)}
          </span>
        ),
        exportValue: concurrentValue,
      },
      total: {
        renderCell: (row) => <ScoreValue score={row?.totalScore} />,
        exportValue: (row) => countValue(row, 'totalScore'),
      },
    };
    const trackNameClean = (selectedTeam?.name || getTrackLabel('ANALYSIS', viewCohort)).replace(
      /[^\w가-힣]/g,
      '_',
    );
    return {
      defaultModalCols: withCells(
        matrixCsvColumns(displayedMatrixWeeks, category === 'ADV', savedWeekDateMapping),
        cells,
      ),
      previewRows: filteredMatrixRows,
      defaultExportFilename:
        category === 'ADV'
          ? `BOAZ_ADV_출결통합집계_${periodLabel}.csv`
          : `BOAZ_BASE_${trackNameClean}_출결집계_${periodLabel}.csv`,
    };
  }, [
    category,
    displayedMatrixWeeks,
    isMentoringStudy,
    savedWeekDateMapping,
    displayedStudyTeamRows,
    apiScoreOf,
    filteredMatrixRows,
    selectedTeam,
    termPeriod,
    viewCohort,
  ]);

  const activeModalCols = useMemo(() => {
    if (!customColOrder) {
      return defaultModalCols;
    }
    const map = new Map(defaultModalCols.map((c) => [c.id, c]));
    const concurrentColumn = defaultModalCols.find((c) => c.kind === 'concurrent');
    if (concurrentColumn) map.delete(concurrentColumn.id);
    const ordered: ModalColItem[] = [];
    customColOrder.forEach((id) => {
      const item = map.get(id);
      if (item) {
        ordered.push(item);
        map.delete(id);
      }
    });
    map.forEach((item) => ordered.push(item));
    if (concurrentColumn) ordered.push(concurrentColumn);
    return ordered;
  }, [defaultModalCols, customColOrder]);

  function handleExportCsv() {
    // 앞 트랙의 표가 잠시 보이는 동안 새 트랙 이름으로 저장되지 않게 한다.
    if (isBaseSheetStale) return;
    const csvContent = buildAttendanceCsv(activeModalCols, previewRows);
    downloadCsv(csvContent, defaultExportFilename);
  }

  /** 팀 설정 변경 창을 연다. 팀 이름 칸은 그룹 이름(ATT-27의 name)을 고친다. */
  const openTeamSettings = (teamId: string) => {
    setTeamSettingsTeamId(teamId);
    clearSettingsDrafts();
  };

  /** 팀 카드의 휴지통 아이콘: 브라우저 확인 창으로 한 번 더 묻고 팀을 지운다. */
  const confirmAndDeleteTeam = async (teamId: string): Promise<boolean> => {
    if (!onDeleteTeam) return false;
    const team = (studyTeams ?? []).find((info) => info.id === teamId);
    const confirmed = window.confirm(
      category === 'STUDY'
        ? `${team ? studyDisplayName(team) + ' ' : ''}스터디를 삭제할까요?\n출결 기록이 있거나 승인 대기 제출이 있으면 삭제할 수 없습니다. 스터디장의 HOST 계정은 시작 전이거나 진행 중인 다른 스터디·팀을 맡고 있지 않을 때만 함께 삭제됩니다.`
        : `${team ? `'${studyDisplayName(team)}'` : '이'} 팀을 삭제할까요?\n출결 기록이 있거나 승인 대기 제출이 있으면 삭제할 수 없습니다. 팀장의 HOST 계정은 시작 전이거나 진행 중인 다른 스터디·팀을 맡고 있지 않을 때만 함께 삭제됩니다. 되돌릴 수 없습니다.`,
    );
    if (!confirmed || !(await onDeleteTeam(teamId))) return false;
    if (selectedTeamId === teamId) {
      setSelectedTeamId('ALL');
      setIsPeekOpen(false);
      // 다시 열 때 들어오는 움직임을 보이게 한다.
      setEnteredPeekKey(null);
    }
    return true;
  };

  const [openStudyMenuId, setOpenStudyMenuId] = useState<string | null>(null);
  const studyMenuHoverTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 마우스를 올려서 연 메뉴면 true. 클릭·키보드로 연 메뉴는 고정이라 마우스가 떠나도 닫지 않는다. */
  const isStudyMenuHoverOpenRef = useRef(false);
  const isStudyMenuPinned = () => openStudyMenuId !== null && !isStudyMenuHoverOpenRef.current;
  useEffect(() => () => clearTimeout(studyMenuHoverTimerRef.current), []);
  const isInStudyMenu = (target: EventTarget | null) =>
    target instanceof Element && target.closest('[data-study-menu]') !== null;
  const studyMenuTriggerOf = (teamId: string) =>
    document.querySelector(`[data-study-menu-trigger="${CSS.escape(teamId)}"]`);
  const [studyMenuSide, setStudyMenuSide] = useState<'right' | 'bottom'>('right');
  const positionStudyMenu = (trigger: HTMLButtonElement) => {
    const rightSpace = document.documentElement.clientWidth - trigger.getBoundingClientRect().right;
    setStudyMenuSide(
      rightSpace >= STUDY_MENU_WIDTH + STUDY_MENU_GAP + STUDY_MENU_EDGE_PADDING
        ? 'right'
        : 'bottom',
    );
  };
  useEffect(() => {
    if (openStudyMenuId === null) {
      isStudyMenuHoverOpenRef.current = false;
      return;
    }
    const closeOnScroll = () => {
      if (isStudyMenuHoverOpenRef.current) setOpenStudyMenuId(null);
    };
    window.addEventListener('scroll', closeOnScroll, true);
    return () => window.removeEventListener('scroll', closeOnScroll, true);
  }, [openStudyMenuId]);

  const teamSettingsButton = (team: TeamMeta) => {
    if (category === 'STUDY' && !canWriteGroups) return null;
    return (
      <Popover.Root
        open={openStudyMenuId === team.id}
        onOpenChange={(open) => setOpenStudyMenuId(open ? team.id : null)}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={`${team.name} ${category === 'STUDY' ? '스터디' : '팀'} 관리`}
            data-study-menu-trigger={team.id}
            onClick={(event) => {
              // 마우스를 올려 열린 메뉴를 누르면 닫지 않고 고정하고, 고정된 메뉴를 누르면 닫는다. 그래서 Radix의 여닫기는 막는다.
              event.preventDefault();
              event.stopPropagation();
              clearTimeout(studyMenuHoverTimerRef.current);
              const isClosing = isStudyMenuPinned() && openStudyMenuId === team.id;
              isStudyMenuHoverOpenRef.current = false;
              positionStudyMenu(event.currentTarget);
              setOpenStudyMenuId(isClosing ? null : team.id);
            }}
            onMouseEnter={(event) => {
              const trigger = event.currentTarget;
              clearTimeout(studyMenuHoverTimerRef.current);
              if (isStudyMenuPinned()) return;
              studyMenuHoverTimerRef.current = setTimeout(() => {
                isStudyMenuHoverOpenRef.current = true;
                positionStudyMenu(trigger);
                setOpenStudyMenuId(team.id);
              }, STUDY_MENU_HOVER_OPEN_MS);
            }}
            onMouseLeave={(event) => {
              clearTimeout(studyMenuHoverTimerRef.current);
              // 마우스를 올려 연 메뉴는 메뉴로 옮겨 가는 중이 아니면 바로 닫는다.
              if (isStudyMenuHoverOpenRef.current && !isInStudyMenu(event.relatedTarget)) {
                setOpenStudyMenuId(null);
              }
            }}
            className="shrink-0 cursor-pointer rounded-sm p-1.5 text-slate-500 transition-colors hover:bg-slate-300/30 hover:text-slate-700 focus-visible:bg-slate-300/30 data-[state=open]:bg-slate-200/70 data-[state=open]:text-slate-900"
          >
            <MoreHorizontal size={16} aria-hidden="true" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label={`${team.name} ${category === 'STUDY' ? '스터디' : '팀'} 관리`}
            side={studyMenuSide}
            align={studyMenuSide === 'right' ? 'start' : 'end'}
            sideOffset={STUDY_MENU_GAP}
            collisionPadding={STUDY_MENU_EDGE_PADDING}
            style={{ width: STUDY_MENU_WIDTH }}
            data-study-menu=""
            // 고정한 채 목록을 넘겨 ⋯ 버튼이 가려지면 메뉴도 숨긴다.
            hideWhenDetached
            // 마우스를 올려 연 메뉴는 포커스를 가져가지 않는다. 키보드로 열면 지금처럼 메뉴로 들어간다.
            onOpenAutoFocus={(event) => {
              if (isStudyMenuHoverOpenRef.current) event.preventDefault();
            }}
            onMouseLeave={(event) => {
              if (!isStudyMenuHoverOpenRef.current) return;
              const next = event.relatedTarget;
              const isBackToTrigger =
                next instanceof Node && Boolean(studyMenuTriggerOf(team.id)?.contains(next));
              if (!isBackToTrigger) setOpenStudyMenuId(null);
            }}
            onClick={(event) => event.stopPropagation()}
            className="z-50 rounded-md border border-slate-200 bg-white p-1 shadow-lg before:absolute before:-inset-1.5 before:-z-10 before:content-['']"
          >
            <Popover.Close asChild>
              <button
                type="button"
                onClick={() => openTeamSettings(team.id)}
                className="block w-full cursor-pointer rounded-sm px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100"
              >
                팀 설정 변경
              </button>
            </Popover.Close>
            {onDeleteTeam && canWriteGroups && (
              <Popover.Close asChild>
                <button
                  type="button"
                  onClick={() => void confirmAndDeleteTeam(team.id)}
                  className={`block w-full cursor-pointer rounded-sm px-3 py-2 text-left text-xs ${MENU_DANGER}`}
                >
                  팀 삭제
                </button>
              </Popover.Close>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  };

  /** 팀 하나가 아니라 여러 팀을 모아 보는 항목의 카드. */
  const renderSummaryCard = (title: string, isSelected: boolean, onSelect: () => void) => (
    <button
      type="button"
      onClick={() => {
        onSelect();
        setIsPeekOpen(true);
      }}
      aria-pressed={isSelected}
      className={`relative w-full text-left rounded-md border transition-all cursor-pointer p-4 group select-none ${
        isSelected
          ? 'bg-slate-100/80 border-slate-300 shadow-2xs'
          : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <h4 className="min-w-0 flex-1 text-sm font-semibold text-slate-900">
          <FadeOverflowText text={title} />
        </h4>
        <ChevronRight
          size={16}
          className={`shrink-0 transition-transform ${
            isSelected
              ? 'text-slate-500 translate-x-0.5'
              : 'text-slate-300 group-hover:text-slate-500'
          }`}
        />
      </div>
    </button>
  );

  // 스터디 점수 현황 항목(전체·멘멘 전체·일반 전체). 고르면 오른쪽에 점수 표가 나오고 주차 줄을 숨긴다.
  const renderStudyScoreCard = (view: StudyScoreView) =>
    renderSummaryCard(
      STUDY_SCORE_VIEW_TITLES[view],
      showStudyScore && studyScoreView === view && isPeekOpen,
      () => {
        setSelectedTeamId('ALL');
        setStudyScoreView(view);
      },
    );

  const renderStudyTeamCard = (team: TeamMeta) => {
    const isSelected = selectedTeamId === team.id && isPeekOpen;

    return (
      <div
        key={team.id}
        onClick={() => {
          setSelectedTeamId(team.id);
          setIsPeekOpen(true);
        }}
        className={`relative rounded-md border transition-all cursor-pointer p-4 group select-none ${
          isSelected
            ? 'bg-slate-100/80 border-slate-300 shadow-2xs'
            : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0 flex-1">
            <h4 className="text-sm font-semibold text-slate-900">
              <FadeOverflowText text={team.name} />
            </h4>
            {team.leader && (
              <p className="text-xs text-slate-500 font-normal">
                <FadeOverflowText text={`스터디장: ${team.leader}`} />
              </p>
            )}
          </div>
          {category === 'STUDY' && !isArchivedView && teamSettingsButton(team)}
        </div>
      </div>
    );
  };

  /** 스터디 개별 회차의 표 수정 버튼(연필). BASE와 ADV는 개별 주차의 weekEditButton으로만 고친다. */
  const studyEditButton = category === 'STUDY' &&
    !isAllSelected &&
    !isArchivedView &&
    selectedWeek !== 0 &&
    canWriteStudy && (
      // 칸을 고를 때마다 바로 저장하므로, 끝내는 이름은 저장을 뜻하지 않게 둔다.
      <EditToggleButton
        isEditing={isTableEditMode}
        doneLabel="수정 종료"
        onClick={() => setIsTableEditMode(!isTableEditMode)}
      />
    );
  /** 승인 대기 제출은 사진과 표의 제출 값을 보고 이 화면에서 바로 승인한다(ATT-46). */
  const reviewableSubmission =
    pendingSubmission?.is_reviewable &&
    (category === 'ADV' ? canWriteAdv : canWriteStudy) &&
    !isArchivedView
      ? pendingSubmission
      : undefined;
  /** 승인 버튼을 누를 수 있는지. 표 아래 안내도 이 값을 따른다. */
  const canApprove =
    reviewableSubmission !== undefined &&
    !isApproving &&
    blockedApprovalId !== reviewableSubmission.submission_id;
  const approveButton = reviewableSubmission ? (
    <button
      type="button"
      disabled={!canApprove}
      onClick={() => void approveSubmission(reviewableSubmission)}
      className={PILL_OUTLINE}
    >
      {isApproving ? '승인 중' : '출결 승인'}
    </button>
  ) : null;
  const approvalButton =
    approveButton ||
    // 승인이 끝난 회차와 주차는 같은 자리에 누를 수 없는 승인 완료를 둔다.
    (selectedSubmission?.status === 'CONFIRMED' && (
      <button type="button" disabled className={PILL_OUTLINE}>
        승인 완료
      </button>
    ));
  const csvExportButton = (
    <Tooltip label="CSV 다운로드">
      <button
        type="button"
        onClick={category === 'SESSION' ? handleExportCsv : handleOpenSettingsModal}
        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800"
        aria-label="CSV 다운로드"
      >
        <Download size={14} aria-hidden="true" />
      </button>
    </Tooltip>
  );

  // 본문 칸. 열 종류마다 하나씩 두어, 열을 더하고 칸을 빠뜨리면 타입 검사에서 걸린다.
  type MatrixRow = (typeof filteredMatrixRows)[number];
  const matrixCells: Record<MatrixColumnKind, (row: MatrixRow, index: number) => ReactNode> = {
    index: (_row, index) => indexCell(index),
    term: (row) => (
      <td className={NARROW_BODY_CELL}>
        <div className="h-5 flex items-center justify-center">{row.term}기</div>
      </td>
    ),
    track: (row) => (
      <td className={`${NARROW_BODY_CELL} font-sans`}>
        <div className="h-5 flex items-center justify-center font-normal">
          {trackNameOf(row.track, row.term)}
        </div>
      </td>
    ),
    name: (row) => (
      <td className={NAME_CELL}>
        <FadeOverflowText text={row.name} />
      </td>
    ),
    absence: (row) => (
      <td className={`${NUMBER_CELL} ${COUNT_BG.absence}`}>
        <div className="h-5 flex items-center justify-center">
          <CountValue count={row.absenceCount} />
        </div>
      </td>
    ),
    unexcusedAbsence: (row) => (
      <td className={`${NUMBER_CELL} ${COUNT_BG.unexcusedAbsence}`}>
        <div className="h-5 flex items-center justify-center">
          <CountValue count={row.unexcusedAbsenceCount} />
        </div>
      </td>
    ),
    late: (row) => (
      <td className={`${NUMBER_CELL} ${COUNT_BG.late}`}>
        <div className="h-5 flex items-center justify-center">
          <CountValue count={row.lateEarlyLeaveCount} />
        </div>
      </td>
    ),
    remote: (row) => (
      <td className={`${NUMBER_CELL} ${COUNT_BG.remote}`}>
        <div className="h-5 flex items-center justify-center">
          <CountValue count={row.remoteCount} />
        </div>
      </td>
    ),
    concurrent: (row) => (
      <td className={`${BODY_CELL} font-sans ${COUNT_BG.concurrent}`}>
        <div className="flex h-5 items-center justify-center">
          <span
            className={`text-sm font-semibold ${row.isConcurrent ? 'text-indigo-700' : 'text-slate-500'}`}
          >
            {concurrentLabel(row.isConcurrent)}
          </span>
        </div>
      </td>
    ),
    total: (row) => (
      <td className={`${NUMBER_CELL} ${TOTAL_BG}`}>
        <div className="h-5 flex items-center justify-center">
          <ScoreValue score={row.totalScore} unit="점" />
        </div>
      </td>
    ),
  };
  const matrixWeekCell = (row: MatrixRow, week: WeekTableColumn) => {
    const cell = row.weekData[week.weekNum];
    const st = cell?.status || 'unmarked';
    const isMissing = missingCells.has(missingCellKey(row.teamId, row.id, week.weekNum));
    const statusLabel = ATTEND_STATUS_LABEL[st] || ATTEND_STATUS_LABEL.unmarked;
    const rawDate = savedWeekDateMapping[week.weekNum]?.trim();
    const hasDate = Boolean(rawDate && rawDate !== '-');

    return (
      <td className={STATUS_CELL}>
        <div className="h-8 flex items-center justify-center w-full">
          <div className="relative w-[66px] h-[30px] flex items-center justify-center">
            <span
              title={`${row.name} - ${week.label}${hasDate ? ` (${rawDate})` : ''}: ${statusLabel}${isMissing ? '(미제출)' : ''}`}
              className={`text-sm whitespace-nowrap select-none ${isMissing ? faintStatusText(st) : ATTEND_STATUS_TEXT[st] || ATTEND_STATUS_TEXT.unmarked}`}
            >
              {statusLabel}
            </span>
          </div>
        </div>
      </td>
    );
  };

  type StudyTeamRow = (typeof displayedStudyTeamRows)[number];
  /** 멘멘 스터디는 한 사람의 멘멘·친바 두 줄을 합친 칸으로 그린다. 둘째 줄에서는 그 칸을 그리지 않는다. */
  const studyMergedCell = (row: StudyTeamRow, className: string, children: ReactNode) =>
    row.studyTypeIndex === 0 && (
      <td
        rowSpan={isMentoringStudy ? 2 : 1}
        className={`${className} ${isMentoringStudy ? 'border-b border-b-slate-200' : ''}`}
      >
        {children}
      </td>
    );
  const studyTeamCells: Record<
    StudyTeamColumnKind,
    (row: StudyTeamRow, index: number) => ReactNode
  > = {
    index: (row, index) =>
      studyMergedCell(
        row,
        `relative px-1 py-4 text-center font-normal ${TEXT_BODY} text-sm`,
        <div className="h-5 flex items-center justify-center">
          {isMentoringStudy ? Math.floor(index / 2) + 1 : index + 1}
        </div>,
      ),
    term: (row) =>
      studyMergedCell(
        row,
        NARROW_BODY_CELL,
        <div className="h-5 flex items-center justify-center">{row.term}기</div>,
      ),
    name: (row) => studyMergedCell(row, NAME_CELL, <FadeOverflowText text={row.name} />),
    type: (row) => <td className={`${BODY_CELL} font-sans`}>{row.studyTypeLabel}</td>,
    reason: (row) => reasonCell(row.weekData[selectedWeek]?.memo),
    attended: (row) => (
      <td className={`${BODY_CELL} font-sans`}>
        <div className="h-5 flex items-center justify-center font-mono">
          <CountValue count={row.attendedCount} unit="회" />
        </div>
      </td>
    ),
    leader: (row) =>
      studyMergedCell(
        row,
        `${BODY_CELL} border-l border-slate-200 font-sans`,
        <div className="h-5 flex items-center justify-center font-mono">
          {apiScoreOf(row.teamId, row.id.split(':')[0], row.studyTypeLabel ?? undefined)
            ?.isLeader ? (
            <span className="text-sm font-semibold text-slate-900">O</span>
          ) : (
            <span className="text-slate-500">-</span>
          )}
        </div>,
      ),
    total: (row) => (
      <td className={`${NUMBER_CELL} border-l border-slate-200 ${TOTAL_BG}`}>
        <div className="h-5 flex items-center justify-center">
          {(row.totalScore === null || row.hasAllStudyRounds) && (
            <ScoreValue score={row.totalScore} unit="점" />
          )}
        </div>
      </td>
    ),
  };
  const studyRoundCell = (row: StudyTeamRow, week: WeekTableColumn) => {
    const cell = row.weekData[week.weekNum];
    const st = cell?.status || 'unmarked';
    const statusLabel = ATTEND_STATUS_LABEL[st];
    const rawDate = savedWeekDateMapping[week.weekNum]?.trim();
    const hasDate = Boolean(rawDate && rawDate !== '-');
    const canEditRound = studySheet?.rounds.find(
      (round) => round.round_no === week.weekNum,
    )?.can_direct_edit;
    // 수정할 때는 판정 결과가 아니라 저장된 기록을 보인다. 기록이 없으면 미기록.
    const editValue = studyEditValueOf(studyCellOf(row, week.weekNum)?.record?.status);
    const submittedItem = pendingItemOf(row, week.weekNum);

    return (
      <td className={STATUS_CELL}>
        <div className="h-[34px] flex items-center justify-center w-full">
          {selectedWeek !== 0 && isTableEditMode && canWriteStudy ? (
            <StatusSegment
              ariaLabel={`${row.name} ${row.studyTypeLabel ?? ''} ${week.label} 출결`}
              value={editValue}
              options={STUDY_STATUS_OPTIONS}
              styles={ATTEND_STATUS_STYLES}
              disabled={!canEditRound || isSavingStudyCell || isStudyReloadFailed}
              onChange={(next) => requestStudyStatus(row, week, editValue, next)}
            />
          ) : submittedItem ? (
            // 승인 전 제출 값은 흐리게 보이고, 기존 공식 기록이 다르면 아래에 적는다.
            <div
              title={`${row.name} - ${week.label}: 제출 ${SUBMITTED_STATUS_LABEL[submittedItem.status]}(승인 전)`}
              className="flex flex-col items-center leading-tight"
            >
              <span
                className={`text-sm whitespace-nowrap select-none ${faintStatusText(studyEditValueOf(submittedItem.status))}`}
              >
                {SUBMITTED_STATUS_LABEL[submittedItem.status]}
              </span>
              {submittedItem.existing_record &&
                submittedItem.existing_record.status !== submittedItem.status && (
                  <span className="text-[10px] text-slate-500">
                    기존 {SUBMITTED_STATUS_LABEL[submittedItem.existing_record.status]}
                  </span>
                )}
            </div>
          ) : (
            <div className="relative w-[66px] h-[30px] flex items-center justify-center">
              <span
                title={`${row.name} - ${week.label}${hasDate ? ` (${rawDate})` : ''}: ${statusLabel}${cell?.memo ? `\n사유: ${cell.memo}` : ''}`}
                className={`text-sm whitespace-nowrap select-none ${ATTEND_STATUS_TEXT[st]}`}
              >
                {statusLabel}
              </span>
            </div>
          )}
        </div>
      </td>
    );
  };

  const isSheetLocked = isBaseLocked || (isAdvSheetView && isAdvLocked);
  /** 주차 하나 표의 출결 글자. 승인 전 제출 값은 흐리게, 마감 뒤 미제출은 흐린 무단결석으로 보인다. */
  const rosterStatusText = (att: InternalAttendee) => {
    const item = pendingAdvItemOf(att);
    if (item) {
      const submitted = SCREEN_STATUS_OF[item.status];
      const label = ATTEND_STATUS_LABEL[submitted];
      return (
        <div
          title={`${att.name}: 제출 ${label}(승인 전)`}
          className="flex flex-col items-center font-sans leading-tight"
        >
          <span className={`text-sm ${faintStatusText(submitted)}`}>{label}</span>
          {item.existing_record && item.existing_record.status !== item.status && (
            <span className="text-[10px] text-slate-500">
              기존 {ATTEND_STATUS_LABEL[SCREEN_STATUS_OF[item.existing_record.status]]}
            </span>
          )}
        </div>
      );
    }
    // 주차 출석부를 읽는 동안에는 전체 출석부의 값을 쓴다.
    const isMissing =
      advMemberOf(att)?.is_missing_submission ??
      missingCells.has(missingCellKey(att.teamId, att.id, selectedWeek));
    const label = ATTEND_STATUS_LABEL[att.status] || att.status;
    return (
      <span
        title={isMissing ? `${att.name}: ${label}(미제출)` : undefined}
        className={`text-sm font-sans ${isMissing ? faintStatusText(att.status) : ATTEND_STATUS_TEXT[att.status] || ATTEND_STATUS_TEXT.unmarked}`}
      >
        {label}
      </span>
    );
  };
  const rosterCells: Record<
    WeekRosterColumnKind,
    (att: InternalAttendee, index: number) => ReactNode
  > = {
    index: (_att, index) => indexCell(index),
    name: (att) => (
      <td className={NAME_CELL}>
        <FadeOverflowText text={att.name} />
      </td>
    ),
    term: (att) => <td className={`${BODY_CELL} whitespace-nowrap`}>{att.term}기</td>,
    track: (att) => (
      <td className={`${BODY_CELL} font-sans whitespace-nowrap`}>
        {trackNameOf(att.track, att.term) || '-'}
      </td>
    ),
    status: (att) =>
      isBaseWeekSelectable(att.weekNum) && !isTableEditMode && !att.isInactive ? (
        <td className="relative px-2 py-1.5 text-center">
          <div className="flex items-center justify-center w-full px-1">
            <StatusSegment
              ariaLabel="출결 상태"
              value={editStatusOf(att)}
              options={inlineStatusOptions}
              styles={ATTEND_STATUS_STYLES}
              disabled={isSheetLocked}
              onChange={(next) =>
                usesSheetWeeks
                  ? requestSheetStatus(att, next)
                  : handleStatusChange(att.originalId || att.id, next, att.weekNum)
              }
            />
          </div>
        </td>
      ) : isTableEditMode && !att.isInactive ? (
        <td className="relative px-2 py-1.5 text-center">
          <div className="flex items-center justify-center w-full px-1">
            <StatusSegment
              ariaLabel={`${att.name} 출결`}
              value={editStatusOf(att) || 'unmarked'}
              options={editStatusOptions}
              styles={ATTEND_STATUS_STYLES}
              disabled={isSheetLocked}
              onChange={(next) => {
                // BASE와 ADV 출석부의 기존 기록은 확인 창 대신 사유 창으로 묻는다.
                if (usesSheetWeeks && editStatusOf(att) !== 'unmarked') {
                  requestSheetStatus(att, next);
                  return;
                }
                const weekLabel =
                  weekList.find((week) => week.weekNum === att.weekNum)?.label ?? '';
                if (
                  confirmStatusEdit(
                    `${att.name} ${weekLabel}`.trim(),
                    editStatusOf(att) || 'unmarked',
                    next,
                  )
                ) {
                  handleStatusChange(att.originalId || att.id, next, att.weekNum);
                }
              }}
            />
          </div>
        </td>
      ) : (
        <td className="relative px-2 py-1.5 text-center whitespace-nowrap">
          <div className="flex items-center justify-center w-full">
            <div className="relative w-[70px] h-[30px] flex items-center justify-center">
              {rosterStatusText(att)}
            </div>
          </div>
        </td>
      ),
    // 읽지 못한 동안은 이력이 없다고 적지 않고 비워 둔다.
    reason: (att) =>
      reasonCell(
        att.reason,
        att.reason === undefined ? null : (
          <span className="block text-center text-slate-500">{NO_CORRECTION_TEXT}</span>
        ),
      ),
  };
  /** 수정 버튼으로 고치는 주차인지. BASE는 지난 주차만이고, 진행 중 주차는 바로 입력한다. */
  const canCorrectWeek =
    category === 'ADV'
      ? viewAdvTrack
        ? canCorrectTrackWeek
        : advEditMode === 'BUTTON'
      : category === 'SESSION' &&
        weekStatusOf(weeks, selectedWeek) === 'CLOSED' &&
        canEditBaseWeek(selectedWeek);
  /** 이 주차 출결 전체 수정 버튼. 표가 가로로 넘쳐도 늘 보이게 표 위 오른쪽 끝에 둔다. */
  const weekEditButton = selectedWeek !== 0 &&
    !isAllSelected &&
    !isArchivedView &&
    canCorrectWeek && (
      <EditToggleButton
        isEditing={isTableEditMode}
        doneLabel="수정 종료"
        onClick={() => setIsTableEditMode(!isTableEditMode)}
      />
    );
  /** 표 위에 수정·승인 버튼 줄이 있는지. 스터디는 이 줄을 쓰지 않는다. */
  const hasWeekActions =
    category !== 'STUDY' && !isAllSelected && Boolean(weekEditButton || approvalButton);

  const tableRowCount =
    category === 'STUDY'
      ? displayedStudyTeamRows.length
      : isMatrixMode
        ? filteredMatrixRows.length
        : filteredAttendees.length;
  // 보여줄 출결 기록이 하나도 없으면 표 없이 안내 글자만 보여 준다.
  const isTableEmpty = tableRowCount === 0;
  /** 표를 패널의 남는 높이 안에서 넘기는지. 상자는 내용보다 커지지 않는다. */
  const fitsTableToPanel = (category === 'STUDY' && selectedWeek === 0) || isAdvTotalView;
  // 짧은 표는 줄이지 않고 내용 높이로 둔다. 긴 표만 줄어들며, 낮은 화면에서도 14rem은 지킨다.
  const shrinksTable = fitsTableToPanel && tableRowCount > SHORT_TABLE_ROWS;

  // 확장하면 머리 줄·버튼 줄을 숨기고 표 패널이 화면 위쪽까지 차지한다.
  const isExpanded = isFullScreen && isPeekOpen;
  const peekKey = isExpanded ? 'expanded' : 'split';
  const peekEnterClass =
    enteredPeekKey === peekKey ? '' : isExpanded ? SPLIT_PANEL_EXPAND : SPLIT_PANEL_ENTER;
  /** 창 자신의 움직임이 끝났을 때만 기억한다(안쪽 드롭다운 등의 움직임은 무시). */
  const markPeekEntered = (event: React.AnimationEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) setEnteredPeekKey(peekKey);
  };
  const createButton = isArchivedView ? null : category === 'ADV' && canWriteGroups ? (
    <CreateButton
      label="ADV"
      aria-label="ADV 팀 개설"
      onClick={() => setShowCreateAdvModal(true)}
    />
  ) : category === 'STUDY' && canWriteGroups ? (
    <CreateButton
      label="스터디"
      aria-label={`${termPeriod === 'VACATION' ? '방학' : '학기'} 스터디 생성`}
      onClick={openCreateStudyModal}
    />
  ) : null;

  const periodTabs = (
    <AttendancePeriodTabs
      unit={category === 'STUDY' ? '회차' : '주차'}
      entries={roundColumns.map((week) => ({
        id: week.id,
        weekNum: week.weekNum,
        label: week.label,
        upcoming: isUpcomingAdvWeek(week.weekNum),
        isPending: week.isPendingReview,
        isVoid: week.isVoid,
      }))}
      selectedWeek={selectedWeek}
      onSelect={handleSelectWeek}
    />
  );
  // 회차 목록을 처음 읽는 동안은 '전체 회차' 하나만 있는 줄이 보였다 바뀌지 않게 자리만 잡아 둔다.
  const weekBar =
    (isLoadingStudySheet && !shownStudySheet) ||
    (isLoadingBaseSheet && !shownBaseSheet) ||
    (isAdvSheetView && isLoadingAdvSheet && !advDashboard) ? (
      <div className="invisible" aria-hidden="true" inert>
        {periodTabs}
      </div>
    ) : (
      periodTabs
    );

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 space-y-3 w-full">
      {/* ─── 1. Top Header & Global Actions ─── */}
      {!isExpanded && (
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 gap-3 shrink-0">
          <div className="flex min-w-0 items-center gap-3.5">
            <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
              <FadeOverflowText text={config.title} />
            </h2>

            <SegmentedToggle
              label="기간"
              items={TERM_PERIOD_ITEMS}
              value={termPeriod}
              onChange={(period) => {
                if (period === 'SEMESTER') {
                  moveToSemester();
                  return;
                }
                setTermPeriod('VACATION');
                rememberWeekInHistory('VACATION', selectedWeekVacation);
              }}
            />
          </div>

          {/* 활동 기수 (맨 오른쪽): 기수를 고르면 그 기수의 출결만 보인다 */}
          <div className="flex shrink-0 items-center gap-2">
            <CohortSelect
              value={viewCohort}
              cohorts={cohortOptions}
              labels={cohortLabels}
              onChange={handleChangeCohort}
            />
          </div>
        </div>
      )}

      {/* ─── 2. 주차 선택 토글 바 (확장 중에는 표 패널 안에 둔다) ─── */}
      {!isExpanded &&
        (() => {
          // 점수 집계를 볼 때도 주차 막대 자리를 비워 둬, 아래 화면이 위아래로 튀지 않게 한다.
          const bar =
            showStudyScore || isAdvTotalView ? (
              <div className="invisible" aria-hidden="true" inert>
                {weekBar}
              </div>
            ) : (
              weekBar
            );
          return createButton ? (
            // 만들기 버튼(ADV·스터디)은 주차 막대와 같은 줄 오른쪽 끝에 둔다.
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">{bar}</div>
              <div className="shrink-0 pb-2.5">{createButton}</div>
            </div>
          ) : (
            bar
          );
        })()}

      {/* ─── 3. Team-Centric Notion Split View ─── */}
      <div
        ref={containerRef}
        className={`relative w-full flex-1 min-h-0 transition-all ${
          isPeekOpen
            ? isFullScreen
              ? 'block h-full'
              : 'flex flex-row gap-0 h-full min-w-0'
            : 'block h-full'
        }`}
      >
        {/* ─── LEFT PANE: 팀별 목록 (Team List) ─── */}
        {(!isFullScreen || !isPeekOpen) && (
          <div
            style={isPeekOpen ? listStyle : undefined}
            className={`shrink-0 space-y-2.5 h-full overflow-y-auto ${isPeekOpen ? 'pr-2' : 'w-full'}`}
          >
            {/* Master '전체' 통합 Card (ADV 전용, STUDY는 일반 스터디 그룹에 표시) */}
            {category === 'ADV' &&
              renderSummaryCard(ADV_SCORE_SUMMARY_TITLE, isAllSelected && isPeekOpen, () =>
                setSelectedTeamId('ALL'),
              )}

            {/* Team Cards List */}
            {category === 'ADV' ? (
              <div className="space-y-4">
                {TRACKS.map((track) => {
                  const trackTeams = config.teams.filter((t) => t.track === track);

                  return (
                    <div key={track} className="space-y-2">
                      <div className="px-1 text-xs font-bold text-slate-500 select-none">
                        {advTrackName(track)}
                      </div>

                      {renderSummaryCard(
                        advTrackViewTitle(track),
                        viewAdvTrack === track && isPeekOpen,
                        () => setSelectedTeamId(advTrackViewId(track)),
                      )}

                      {trackTeams.length === 0 ? (
                        <EmptyState variant="group" title="등록된 팀이 없습니다." />
                      ) : (
                        <div className="space-y-2">
                          {trackTeams.map((team) => {
                            const isSelected = selectedTeamId === team.id && isPeekOpen;

                            return (
                              <div
                                key={team.id}
                                onClick={() => {
                                  setSelectedTeamId(team.id);
                                  setIsPeekOpen(true);
                                }}
                                className={`relative rounded-md border transition-all cursor-pointer p-3.5 group select-none ${
                                  isSelected
                                    ? 'bg-slate-100/80 border-slate-300 shadow-2xs'
                                    : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div className="space-y-1 min-w-0 flex-1">
                                    <h4 className="text-sm font-semibold text-slate-900">
                                      <FadeOverflowText text={team.name} />
                                    </h4>

                                    {team.leader && (
                                      <p className="text-xs text-slate-500 font-normal">
                                        <FadeOverflowText text={`팀장: ${team.leader}`} />
                                      </p>
                                    )}
                                  </div>

                                  {/* 지난 반기는 고칠 수 없어 설정 버튼 대신 이동 표시만 둔다. */}
                                  {isArchivedView ? (
                                    <ChevronRight
                                      size={16}
                                      className={`shrink-0 transition-transform ${
                                        isSelected
                                          ? 'text-slate-500 translate-x-0.5'
                                          : 'text-slate-300 group-hover:text-slate-500'
                                      }`}
                                    />
                                  ) : (
                                    teamSettingsButton(team)
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : category === 'STUDY' ? (
              <div className="space-y-5">
                {renderStudyScoreCard('ALL')}
                {studyTeamGroups
                  .filter((group) => group.label !== '멘멘 스터디' || termPeriod === 'VACATION')
                  .map((group) => (
                    <section key={group.label} className="space-y-2.5">
                      <h3 className="px-1 text-xs font-bold text-slate-500 select-none">
                        {group.label}
                      </h3>
                      {group.label === '일반 스터디' && renderStudyScoreCard('GENERAL')}
                      {group.label === '멘멘 스터디' ? (
                        <div className="space-y-4 pl-2">
                          {renderStudyScoreCard('MENTORING')}
                          {mentoringStudyTrackGroups.map((trackGroup) => (
                            <div key={trackGroup.track} className="space-y-2">
                              <h4 className="px-1 text-xs font-bold text-slate-500 select-none">
                                {shortTrackName(trackGroup.track, viewCohort)}
                              </h4>
                              {trackGroup.items.length === 0 ? (
                                <EmptyState variant="group" title="등록된 스터디가 없습니다." />
                              ) : (
                                <div className="space-y-2.5">
                                  {trackGroup.items.map(renderStudyTeamCard)}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : group.teams.length === 0 ? (
                        <EmptyState variant="group" title={`등록된 ${group.label}가 없습니다.`} />
                      ) : (
                        <div className="space-y-2.5">{group.teams.map(renderStudyTeamCard)}</div>
                      )}
                    </section>
                  ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {availableTeams.map((team) => {
                  const isSelected = selectedTeamId === team.id && isPeekOpen;

                  return (
                    <div
                      key={team.id}
                      onClick={() => {
                        setSelectedTeamId(team.id);
                        setIsPeekOpen(true);
                      }}
                      className={`relative rounded-md border transition-all cursor-pointer p-4 group select-none ${
                        isSelected
                          ? 'bg-slate-100/80 border-slate-300 shadow-2xs'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <h4 className="text-sm font-semibold text-slate-900">
                            <FadeOverflowText text={team.name} />
                          </h4>

                          {category !== 'SESSION' && team.leader && (
                            <p className="text-xs text-slate-500 font-normal">
                              <FadeOverflowText
                                text={`${category === 'STUDY' ? '스터디장' : '팀장'}: ${team.leader}`}
                              />
                            </p>
                          )}
                        </div>

                        <ChevronRight
                          size={16}
                          className={`shrink-0 transition-transform ${
                            isSelected
                              ? 'text-slate-500 translate-x-0.5'
                              : 'text-slate-300 group-hover:text-slate-500'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {isPeekOpen && !isFullScreen && <SplitDivider {...divider} />}

        {category === 'STUDY' && (
          <Activity mode={isPeekOpen && showStudyScore ? 'visible' : 'hidden'}>
            <div
              // key를 주지 않는다. 다시 마운트하면 입력 중이던 값·스크롤·포커스가 사라진다.
              // 움직임이 끝나면 클래스를 비우므로, 확장·축소 때 다시 붙어 재생된다.
              onAnimationEnd={markPeekEntered}
              className={`rounded-md border border-slate-200/90 bg-white p-6 lg:p-7 pb-4! flex flex-col gap-4 ${peekEnterClass} min-w-0 flex-1 h-full overflow-y-auto overscroll-x-none`}
            >
              <StudyScoreSummary
                view={studyScoreView}
                semester={viewSemester?.semester}
                period={scorePeriod}
                cohort={viewCohort}
                refreshKey={attendance}
                headerAction={
                  <ExpandButton
                    isExpanded={isExpanded}
                    onToggle={() => setIsFullScreen(!isFullScreen)}
                    hidesOnNarrow
                  />
                }
              />
            </div>
          </Activity>
        )}

        {/* ─── RIGHT PANE: 인원 목록 & 활동 사진 (Side Peek Detail) ─── */}
        {isPeekOpen && !showStudyScore && (
          <div
            // key를 주지 않는다. 다시 마운트하면 입력 중이던 값·스크롤·포커스가 사라진다.
            // 움직임이 끝나면 클래스를 비우므로, 확장·축소 때 다시 붙어 재생된다.
            onAnimationEnd={markPeekEntered}
            className={`rounded-md border border-slate-200/90 bg-white p-6 lg:p-7 space-y-4 ${peekEnterClass} min-w-0 flex-1 h-full overflow-y-auto overscroll-x-none ${fitsTableToPanel ? 'flex flex-col [&>*]:shrink-0' : ''}`}
          >
            {/* Peek Detail Header */}
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
              <div className="flex min-w-0 items-center gap-2">
                <h3 className="min-w-0 text-xl sm:text-2xl font-bold text-slate-950 tracking-tight leading-snug">
                  <FadeOverflowText text={selectedTeam.name} />
                </h3>
                {selectedWeek === 0 &&
                  !isTableEmpty &&
                  !(category === 'ADV' && !isAllSelected) &&
                  csvExportButton}
                {category === 'ADV' && pendingSubmission?.is_late && (
                  <span className="ml-1 shrink-0 text-xs text-amber-700">지각 제출</span>
                )}
                {/* 스터디 개별 회차는 제목 오른쪽에 진행일 변경과 지각 제출을 둔다. 진행일은 표 머리에 있다. */}
                {category === 'STUDY' && selectedWeek !== 0 && selectedStudyRound && (
                  <div className="ml-1 flex shrink-0 items-center gap-2">
                    {canWriteStudy &&
                      !isArchivedView &&
                      selectedTeam.studyKind !== 'MENTORING' &&
                      selectedStudyRound.held_on &&
                      selectedStudyRound.can_direct_edit &&
                      // 기록이 하나도 없으면 바꿀 칸이 없다(ATT-50은 칸을 하나 이상 받는다).
                      selectedStudyRound.cells.some(
                        (cell) => cell.study_row === 'GENERAL' && cell.record,
                      ) && (
                        <button
                          type="button"
                          disabled={isSavingStudyCell || isStudyReloadFailed}
                          onClick={() =>
                            setHeldOnRequest({
                              roundNo: selectedStudyRound.round_no,
                              description: studyRoundLabelOf(selectedStudyRound.round_no),
                              currentHeldOn: selectedStudyRound.held_on,
                            })
                          }
                          className="cursor-pointer rounded-sm px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-wait disabled:opacity-60"
                        >
                          진행일 변경
                        </button>
                      )}
                    {pendingSubmission?.is_late && (
                      <span className="text-xs text-amber-700">지각 제출</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <ExpandButton
                  isExpanded={isExpanded}
                  onToggle={() => setIsFullScreen(!isFullScreen)}
                  hidesOnNarrow
                />
              </div>
            </div>
            {category === 'STUDY' && (approvalButton || studyEditButton) && (
              <div className="flex items-center justify-end gap-2">
                {studyEditButton}
                {approvalButton}
              </div>
            )}
            {isExpanded && !isAdvTotalView && weekBar}
            {studySheetError && (
              <div role="alert" className="px-2 text-sm text-rose-700">
                {studySheetError}{' '}
                <button type="button" onClick={reloadStudySheet} className="underline">
                  다시 불러오기
                </button>
              </div>
            )}

            {baseSheetFailure && (
              <InlineLoadFailure
                failure={baseSheetFailure}
                title="출결 정보를 불러오지 못했습니다."
                onRetry={reloadBaseSheet}
              />
            )}

            {advSheetFailure && (
              <InlineLoadFailure
                failure={advSheetFailure}
                title="출결 정보를 불러오지 못했습니다."
                onRetry={reloadAdvSheet}
              />
            )}

            {scoreFailure && (
              <InlineLoadFailure
                failure={scoreFailure}
                title="점수를 불러오지 못했습니다."
                onRetry={() => setScoreReloadCount((count) => count + 1)}
              />
            )}

            {/* Photo Section: 원래처럼 사진만 깔끔하게 노출 */}
            {(() => {
              const currentWeekKey = selectedWeek === 0 ? latestWeekNum : selectedWeek;
              const teamUploadedPhoto = liveEvidenceUrl(submissionDetail?.evidences.photo);
              const currentDisplayPhoto = teamUploadedPhoto || '';

              if (selectedWeek === 0 || isAllSelected || viewAdvTrack || category === 'SESSION') {
                return null;
              }

              if (!currentDisplayPhoto) {
                return (
                  <div className="flex w-full justify-center py-1">
                    <div
                      className={`flex ${category === 'STUDY' ? 'h-56 sm:h-64' : 'h-24'} w-full max-w-[540px] items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50/70 text-sm font-normal text-slate-500`}
                      aria-busy={isLoadingEvidence}
                    >
                      {isLoadingEvidence
                        ? '사진을 불러오는 중입니다.'
                        : submissionError
                          ? '사진을 불러오지 못했습니다.'
                          : isEvidenceUrlStale(submissionDetail?.evidences.photo)
                            ? '사진을 다시 불러오는 중입니다.'
                            : submissionDetail?.evidences.photo?.is_expired
                              ? '보관 기간이 지나 사진을 볼 수 없습니다.'
                              : '등록된 사진이 없습니다.'}
                    </div>
                  </div>
                );
              }

              return (
                <div className="flex justify-center w-full py-1">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomPhoto({
                        url: currentDisplayPhoto,
                        weekLabel:
                          roundColumns.find((column) => column.weekNum === currentWeekKey)?.label ??
                          `${currentWeekKey}주차`,
                      })
                    }
                    className="relative group w-fit max-w-[480px] sm:max-w-[540px] rounded-md overflow-hidden border border-slate-200/90 bg-white shadow-2xs hover:border-slate-300 transition-all duration-300 cursor-zoom-in select-none"
                    title="클릭하여 원본 사진 크게 보기"
                  >
                    <img
                      src={currentDisplayPhoto}
                      alt={`${selectedTeam.name} ${selectedWeek === 0 ? '활동' : (studyRoundLabel ?? `${selectedWeek}주차`)} 사진`}
                      className={`block w-full object-contain transition-transform duration-300 ease-out group-hover:scale-[1.03] ${category === 'STUDY' ? 'h-56 sm:h-64' : 'h-auto max-h-56 sm:max-h-64'}`}
                    />
                  </button>
                </div>
              );
            })()}

            {/* 멘멘 스터디: 해당 주차에 첨부된 PDF 자료 */}
            {(() => {
              if (
                category !== 'STUDY' ||
                selectedWeek === 0 ||
                isAllSelected ||
                selectedTeam.studyKind !== 'MENTORING'
              ) {
                return null;
              }
              const pdfUrl = liveEvidenceUrl(submissionDetail?.evidences.pdf);
              return (
                <div className="flex w-full justify-center py-1">
                  {pdfUrl ? (
                    <div className="flex h-14 w-full max-w-[540px] items-center gap-3 rounded-sm border border-slate-200 bg-white px-4 shadow-2xs">
                      <Folder
                        size={20}
                        strokeWidth={1.3}
                        className="shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPdfPreview({
                            url: pdfUrl,
                            name: '활동 PDF',
                          })
                        }
                        className="min-w-0 flex-1 cursor-pointer text-left text-sm text-slate-800 hover:underline"
                        title="활동 PDF 미리보기"
                      >
                        <FadeOverflowText text="활동 PDF" />
                      </button>
                      <Check
                        size={20}
                        strokeWidth={2.4}
                        className="shrink-0 text-[#0f5132]"
                        aria-label="업로드 완료"
                      />
                    </div>
                  ) : (
                    <div className="flex h-14 w-full max-w-[540px] items-center gap-3 rounded-sm border border-dashed border-slate-300 bg-white px-4">
                      <Folder
                        size={20}
                        strokeWidth={1.3}
                        className="shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 text-sm text-slate-500">
                        <FadeOverflowText
                          text={
                            submissionError && !isLoadingEvidence
                              ? 'PDF를 불러오지 못했습니다.'
                              : isLoadingEvidence ||
                                  isEvidenceUrlStale(submissionDetail?.evidences.pdf)
                                ? 'PDF를 불러오는 중입니다.'
                                : submissionDetail?.evidences.pdf?.is_expired
                                  ? '보관 기간이 지나 PDF를 볼 수 없습니다.'
                                  : selectedWeek === selectedTeam.plannedSessions
                                    ? '마지막 회차는 PDF 첨부가 선택입니다.'
                                    : '등록된 파일이 없습니다.'
                          }
                        />
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 수정·승인 버튼이 없으면 제목 아래에 표를 바로 표시한다. */}
            {!isTableEmpty && hasWeekActions && (
              <div className="flex items-center justify-end gap-2 pt-1.5 pb-1 px-0.5">
                {weekEditButton}
                {approvalButton}
              </div>
            )}

            {/* Table Container: 상단 모서리 깨짐 없는 깔끔한 솔리드 라운드 박스 */}
            {(category === 'SESSION' && !shownBaseSheet) || (isAdvSheetView && !advDashboard) ? (
              // 읽기 실패는 위 안내가 알린다. 기록이 없는 것으로 보이지 않게 빈 표 안내를 띄우지 않는다.
              (isLoadingBaseSheet || isLoadingAdvSheet) && (
                <p role="status" className="py-8 text-center text-xs text-slate-400">
                  출결 정보를 불러오는 중입니다.
                </p>
              )
            ) : isTableEmpty || isVoidWeek ? (
              <div className="flex min-h-[50vh] flex-col justify-center">
                <EmptyState
                  variant="first"
                  title={isVoidWeek ? '휴강 주차' : '등록된 출결 기록이 없습니다.'}
                />
              </div>
            ) : (
              <div
                aria-busy={isStudySheetStale || isBaseSheetStale}
                inert={isStudySheetStale || isBaseSheetStale}
                className={`rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs transition-opacity ${shrinksTable ? 'flex min-h-56 shrink! flex-col' : ''} ${isStudySheetStale || isBaseSheetStale ? 'pointer-events-none opacity-50' : ''}`}
              >
                <ScrollTableBox
                  className={`select-none relative ${shrinksTable ? 'min-h-0' : ''}`}
                  reservedPx={
                    fitsTableToPanel
                      ? undefined
                      : INTERNAL_TABLE_RESERVED_PX -
                        (isExpanded ? EXPANDED_SAVED_PX - WEEK_BAR_PX : 0) -
                        (category === 'STUDY' || hasWeekActions ? 0 : WEEK_ACTIONS_PX)
                  }
                >
                  <table
                    className="w-full text-sm table-fixed border-collapse"
                    style={resizableTableStyle(tableMinWidth)}
                  >
                    <AttendanceTableHead
                      columns={tableColumns}
                      resize={tableResize}
                      isTall={category === 'STUDY' || showsMatrixSummary}
                      weekDates={savedWeekDateMapping}
                      voidWeekNums={voidWeekNums}
                    />
                    {category === 'STUDY' ? (
                      <tbody className="divide-y divide-slate-200 font-mono">
                        {displayedStudyTeamRows.map((row, index) => (
                          <tr
                            key={row.id}
                            className={`${pairRowClass(row.studyTypeIndex, isMentoringStudy ? 2 : 1)} ${row.studyTypeIndex === 1 ? '[&>td]:border-b [&>td]:border-b-slate-200' : ''}`}
                          >
                            {studyTableColumns.map((column) => (
                              <Fragment
                                key={isWeekColumn(column) ? `week-${column.weekNum}` : column.id}
                              >
                                {isWeekColumn(column)
                                  ? studyRoundCell(row, column)
                                  : studyTeamCells[column.kind](row, index)}
                              </Fragment>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    ) : isMatrixMode ? (
                      <tbody className="divide-y divide-slate-200 font-mono">
                        {filteredMatrixRows.map((row, index) => (
                          <tr
                            key={`${row.teamId}:${row.id}`}
                            className={row.isInactive ? INACTIVE_ROW_CLASS : ROW_CLASS}
                          >
                            {matrixTableColumns.map((column) => (
                              <Fragment
                                key={isWeekColumn(column) ? `week-${column.weekNum}` : column.id}
                              >
                                {isWeekColumn(column)
                                  ? matrixWeekCell(row, column)
                                  : matrixCells[column.kind](row, index)}
                              </Fragment>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    ) : (
                      <tbody className="divide-y divide-slate-200 font-mono">
                        {filteredAttendees.map((att, index) => (
                          <tr
                            key={`${att.teamId}:${att.id}`}
                            className={att.isInactive ? INACTIVE_ROW_CLASS : ROW_CLASS}
                          >
                            {rosterTableColumns.map((column) => (
                              <Fragment key={column.id}>
                                {rosterCells[column.kind](att, index)}
                              </Fragment>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    )}
                  </table>
                </ScrollTableBox>
              </div>
            )}
            {selectedSubmission?.status === 'PENDING' && (
              <p role="status" className="px-0.5 pt-2 text-sm text-slate-600">
                승인 대기 중인 제출입니다.
                {canApprove
                  ? ' 흐린 출결은 제출 값이며, 사진과 함께 확인한 뒤 출결 승인을 눌러 주세요.'
                  : pendingSubmission && ' 흐린 출결은 제출 값입니다.'}
              </p>
            )}
          </div>
        )}
      </div>

      {toastNode}

      {/* ─── Modal: ADV 팀 개설 (부문 → 팀원 선택) ─── */}
      {showCreateAdvModal && category === 'ADV' && (
        <BaseAttendanceCreateModal
          titleLabel="ADV 팀 개설"
          submitLabel="팀 개설"
          cohort={currentCohort}
          cohortLabel={cohortLabelOf(cohortLabels, currentCohort)}
          tracks={tracks}
          candidates={advCandidates}
          hasLoadError={seasonRosterError !== null}
          onClose={() => setShowCreateAdvModal(false)}
          onCreate={handleCreateAdvTeam}
        />
      )}

      {heldOnRequest && (
        <StudyHeldOnDialog
          description={heldOnRequest.description}
          currentHeldOn={heldOnRequest.currentHeldOn}
          isSaving={isSavingStudyCell}
          onCancel={() => {
            if (!isSavingStudyCell) setHeldOnRequest(null);
          }}
          onSave={saveStudyHeldOn}
        />
      )}

      {/* ─── Modal: 스터디 생성 ─── */}
      {pendingStudyChange && (
        <StudyReasonDialog
          title={pendingStudyChange.title}
          description={pendingStudyChange.description}
          isSaving={isSavingStudyCell || isSavingBaseCell || isSavingAdvCell}
          onCancel={() => {
            if (!isSavingStudyCell && !isSavingBaseCell && !isSavingAdvCell)
              setPendingStudyChange(null);
          }}
          onSave={(reason) => {
            const { rowId, weekNum, status } = pendingStudyChange;
            reportStudyChange(rowId, weekNum, { status }, reason);
          }}
        />
      )}

      {approvalReasonFor && (
        <StudyReasonDialog
          title="출결 승인"
          description={[
            needsLateReason(approvalReasonFor) && '지각 제출입니다',
            changedRecordCountOf(approvalReasonFor) > 0 &&
              `기존 기록 ${changedRecordCountOf(approvalReasonFor)}건이 바뀝니다`,
          ]
            .filter(Boolean)
            .join('. ')}
          isSaving={isApproving}
          saveLabel="승인"
          onCancel={() => {
            if (!isApproving) setApprovalReasonFor(null);
          }}
          onSave={(reason) => approveWithReason(approvalReasonFor, reason)}
        />
      )}

      {showCreateStudyModal && category === 'STUDY' && (
        <Dialog
          title={`${termPeriod === 'VACATION' ? '방학' : '학기'} 스터디 생성`}
          width="xl"
          onClose={() => setShowCreateStudyModal(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowCreateStudyModal(false)}
                className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleCreateStudy}
                disabled={!canCreateStudy || isCreatingStudy}
                className={PILL_OUTLINE}
              >
                생성
              </button>
            </>
          }
        >
          <div className="grid gap-5 text-xs lg:grid-cols-2 lg:gap-6">
            <div className="flex min-w-0 flex-col gap-6">
              {termPeriod === 'VACATION' && (
                // 멘멘 스터디를 고르면 배치 부문을 스터디 종류 오른쪽 칸에 제목과 함께 보인다.
                <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
                  <div className="shrink-0">
                    <span className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
                      스터디 종류 <span className="text-slate-400">*</span>
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="스터디 종류"
                      className="flex h-[30px] items-center gap-4"
                    >
                      {(
                        [
                          ['GENERAL', '일반 스터디'],
                          ['MENTORING', '멘멘 스터디'],
                        ] as const
                      ).map(([kind, label]) => (
                        <label
                          key={kind}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-800"
                        >
                          <input
                            type="radio"
                            name="new-study-kind"
                            checked={newStudyKind === kind}
                            onChange={() => {
                              setNewStudyKind(kind);
                              setNewStudyPlannedError('');
                            }}
                            className="size-4 cursor-pointer accent-slate-500 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </div>
                  {canSelectStudyTrack && (
                    <div className="min-w-0 flex-1 basis-52">
                      <span className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
                        멘멘스터디 부문 <span className="text-slate-400">*</span>
                      </span>
                      <div
                        role="group"
                        aria-label="멘멘스터디 배치 부문"
                        className="grid w-full max-w-64 grid-cols-3 gap-1.5"
                      >
                        {TRACKS.map((track) => (
                          <button
                            key={track}
                            type="button"
                            aria-pressed={newStudyTrack === track}
                            onClick={() =>
                              setNewStudyTrack((current) => (current === track ? null : track))
                            }
                            className={`${SEGMENT_BUTTON} h-[30px] min-w-0 px-1! text-center ${newStudyTrack === track ? SEGMENT_ON : SEGMENT_OFF}`}
                          >
                            {getTrackLabel(track, currentCohort)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 스터디명과 계획 회차는 한 줄에 둔다. */}
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <label htmlFor="new-study-name" className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
                    스터디명 <span className="text-slate-400">*</span>
                  </label>
                  <input
                    id="new-study-name"
                    value={newStudyName}
                    onChange={(event) => {
                      setNewStudyName(event.target.value);
                      setNewStudyNameError(undefined);
                    }}
                    placeholder="스터디명 입력"
                    aria-required="true"
                    aria-invalid={Boolean(newStudyNameError)}
                    aria-describedby="new-study-name-error"
                    className={`${FIELD_INPUT} ${newStudyNameError ? 'border-red-600!' : ''}`}
                  />
                  <FieldError id="new-study-name-error" error={newStudyNameError} />
                </div>

                <div className="shrink-0">
                  <label htmlFor="new-study-planned" className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
                    계획 회차 <span className="text-slate-400">*</span>
                  </label>
                  <StepperInput
                    id="new-study-planned"
                    value={newStudyPlanned}
                    min={newStudyPlannedMin}
                    stepMin={0}
                    max={newStudyPlannedMax}
                    onStep={(next) => {
                      setNewStudyPlanned(next);
                      setNewStudyPlannedError('');
                    }}
                    placeholder={`회차 입력 (${newStudyPlannedMin} 이상)`}
                    onChange={(event) => {
                      const raw = event.target.value;
                      const next = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                      if (/\D/.test(raw)) {
                        setNewStudyPlannedError('숫자만 입력해주세요');
                      } else if (Number(next) > newStudyPlannedMax) {
                        setNewStudyPlannedError(`${newStudyPlannedMax}회차 이하로 입력해주세요`);
                        return;
                      } else {
                        setNewStudyPlannedError('');
                      }
                      if (Number(next) <= newStudyPlannedMax) setNewStudyPlanned(next);
                    }}
                    aria-invalid={newStudyPlannedError !== ''}
                    aria-describedby="new-study-planned-error"
                    className={`${FIELD_INPUT} w-48! ${newStudyPlannedError ? 'border-rose-500!' : ''}`}
                  />
                  <p
                    id="new-study-planned-error"
                    role="alert"
                    className="mt-1 text-xs text-rose-600"
                  >
                    {newStudyPlannedError}
                  </p>
                </div>
              </div>

              {/* 목록이 남는 높이를 받도록 flex 칸으로 감싼다(보통 div면 목록 높이가 0이 된다). */}
              <div className="flex flex-col lg:min-h-0 lg:grow lg:basis-0">
                <SelectedStudyMembers
                  value={newStudySelection}
                  onChange={(next) => {
                    setNewStudySelection(next);
                    setNewStudyLeaderError(undefined);
                  }}
                />
                <FieldError id="new-study-leader-error" error={newStudyLeaderError} />
              </div>
            </div>
            {/* 왼쪽 스터디 정보와 오른쪽 스터디원 고르기를 세로 선으로 나눈다. */}
            <div className="min-w-0 space-y-3 lg:border-l lg:border-slate-200 lg:pl-6">
              <StudyMemberPicker
                value={newStudySelection}
                onChange={setNewStudySelection}
                trackOptions={tracks}
                candidates={rosterCandidates}
                hasLoadError={seasonRosterError !== null}
              />
            </div>
          </div>
        </Dialog>
      )}

      {/* ─── Modal: 새 회차 생성 ─── */}

      {/* ─── Modal: 활동/스터디 사진 크게 보기 (Zoom Modal) ─── */}
      {zoomPhoto && (
        <DialogOverlay
          label="사진 크게 보기"
          onClose={() => setZoomPhoto(null)}
          closesOnBackdrop
          className="fixed inset-0 bg-slate-950/80 z-50 flex items-center justify-center p-4 backdrop-blur-sm cursor-zoom-out"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-slate-900 rounded-lg overflow-hidden shadow-2xl border border-white/10 p-2"
          >
            <button
              type="button"
              onClick={() => setZoomPhoto(null)}
              aria-label="닫기"
              className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
            <img
              src={zoomPhoto.url}
              alt={selectedTeam.name}
              className="w-full h-auto max-h-[80vh] object-contain rounded-md"
            />
            <div className="p-3 text-white flex items-center justify-between text-xs font-normal">
              <span className="font-bold">{selectedTeam.name}</span>
              <span className="text-slate-400">{zoomPhoto.weekLabel}</span>
            </div>
          </div>
        </DialogOverlay>
      )}

      {/* ─── Modal: 주차 매핑 및 CSV 열 순서 드래그 설정 (Settings Modal) ─── */}
      {teamSettingsTeamId && (category === 'STUDY' || category === 'ADV') && (
        <Dialog
          title="팀 설정 변경"
          width="xl"
          onClose={() => {
            if (!isSavingSettings) setTeamSettingsTeamId(null);
          }}
          closeLabel="팀 설정 변경 닫기"
          footer={
            <>
              {/* 창 전체 아래 줄: 삭제는 왼쪽 끝, 취소와 저장은 오른쪽(아카이빙 편집 창과 같은 모양). */}
              <div className="mr-auto flex min-w-0 items-center gap-2">
                {onDeleteTeam && canWriteGroups && teamSettingsTeamId !== null && (
                  <button
                    type="button"
                    disabled={isSavingSettings}
                    onClick={async () => {
                      if (await confirmAndDeleteTeam(teamSettingsTeamId))
                        setTeamSettingsTeamId(null);
                    }}
                    className={PILL_DANGER}
                  >
                    삭제
                  </button>
                )}
                {settingsFailure ? (
                  <InlineLoadFailure
                    failure={settingsFailure}
                    title="팀 정보를 불러오지 못했습니다."
                    onRetry={() => void groupSettings.reload()}
                  />
                ) : (isGroupSettings ? settingsDetail && rosterCandidates : true) &&
                  settingsSelection.leaderId === null ? (
                  <p className="text-xs text-slate-600">
                    저장하려면 {isGroupSettings ? '스터디장' : '팀장'}을 지정해 주세요.
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                disabled={!hasSettingsChanges || isSavingSettings}
                onClick={clearSettingsDrafts}
                className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button
                type="button"
                disabled={!canSaveSettings}
                onClick={() => void saveSettingsSelection()}
                className={PILL_OUTLINE}
              >
                저장
              </button>
            </>
          }
        >
          {/* 왼쪽은 팀 정보(이름, 계획 회차), 오른쪽은 팀원 명단이다. */}
          <div className="grid gap-5 text-xs lg:grid-cols-2 lg:gap-6">
            <div className="flex min-w-0 flex-col gap-6">
              <div className={isGroupSettings ? 'flex items-start gap-3' : 'grid gap-4'}>
                <div className="min-w-0 flex-1">
                  <label htmlFor="team-settings-name" className={`block ${EDIT_FIELD_LABEL}`}>
                    {isGroupSettings ? (
                      <>
                        스터디명 <span className="text-slate-400">*</span>
                      </>
                    ) : (
                      '팀 이름'
                    )}
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id="team-settings-name"
                      value={teamNameValue}
                      onChange={(e) => setTeamNameDraft(e.target.value)}
                      className={`${FIELD_INPUT} min-w-0 flex-1`}
                    />
                  </div>
                </div>

                {isGroupSettings && groupSettings.detail?.planned_sessions != null && (
                  <div className="shrink-0">
                    <label htmlFor="team-settings-planned" className={`block ${EDIT_FIELD_LABEL}`}>
                      계획 회차 <span className="text-slate-400">*</span>
                    </label>
                    <div className="mt-1.5">
                      <StepperInput
                        id="team-settings-planned"
                        value={plannedDraft ?? String(groupSettings.detail.planned_sessions)}
                        onChange={(e) => setPlannedDraft(e.target.value.replace(/\D/g, ''))}
                        min={plannedMin}
                        stepMin={0}
                        max={plannedMax}
                        onStep={setPlannedDraft}
                        aria-invalid={Boolean(plannedDraftError)}
                        aria-describedby="team-settings-planned-error"
                        placeholder={`회차 입력 (${plannedMin} 이상)`}
                        className={`${FIELD_INPUT} w-48! ${plannedDraftError ? 'border-rose-500!' : ''}`}
                      />
                    </div>
                    <p
                      id="team-settings-planned-error"
                      role="alert"
                      className="mt-1 text-xs text-rose-600"
                    >
                      {plannedDraftError}
                    </p>
                  </div>
                )}
              </div>
              <SelectedStudyMembers
                leaderLabel={isGroupSettings ? '스터디장' : '팀장'}
                value={settingsSelection}
                canClearLeader={false}
                onChange={changeSelection}
                canClearAll={false}
              />
            </div>
            <div className="min-w-0 space-y-3 lg:border-l lg:border-slate-200 lg:pl-6">
              <StudyMemberPicker
                label={isGroupSettings ? undefined : '팀원'}
                savedMemberIds={savedIds}
                value={settingsSelection}
                onChange={changeSelection}
                trackOptions={tracks}
                candidates={isGroupSettings ? rosterCandidates : advCandidates}
                hasLoadError={seasonRosterError !== null}
              />
            </div>
          </div>
        </Dialog>
      )}

      {showSettingsModal && (
        <DialogOverlay
          labelledBy="csv-settings-title"
          onClose={handleCloseOrCancelSettings}
          className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div
            className={`w-full max-w-6xl max-h-[92vh] flex flex-col rounded-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150 ${MODAL_SURFACE}`}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
              <div>
                <h3
                  id="csv-settings-title"
                  className="text-base font-bold text-slate-900 flex items-center gap-2"
                >
                  <Settings size={18} className="text-slate-700" />
                  <span>CSV 추출 및 열 순서 설정</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseOrCancelSettings}
                className="p-1.5 rounded-sm text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="닫기"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1 min-h-0 text-xs">
              {/* 표 구성 미리보기 */}
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800">표 구성 미리보기</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCustomColOrder(null)}
                    className="text-xs text-slate-500 hover:text-slate-900 flex items-center gap-1 font-normal cursor-pointer transition-colors"
                  >
                    <RotateCcw size={12} />
                    <span>순서 초기화</span>
                  </button>
                </div>

                {/* Status Mapping Legend */}
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-500 px-0.5">
                  <span>
                    출석 <strong className="text-slate-900 font-bold font-mono">1</strong>
                  </span>
                  <span>
                    지각 <strong className="text-slate-900 font-bold font-mono">2</strong>
                  </span>
                  <span>
                    조퇴 <strong className="text-slate-900 font-bold font-mono">3</strong>
                  </span>
                  <span>
                    결석 <strong className="text-slate-900 font-bold font-mono">4</strong>
                  </span>
                  <span>
                    인정결석 <strong className="text-slate-900 font-bold font-mono">5</strong>
                  </span>
                  <span>
                    비대면 <strong className="text-slate-900 font-bold font-mono">6</strong>
                  </span>
                  <span className="text-slate-300 font-normal">|</span>
                  <span>
                    무단지각 <strong className="text-slate-900 font-bold font-mono">0</strong>
                  </span>
                  <span>
                    무단결석 <strong className="text-slate-900 font-bold font-mono">X</strong>
                  </span>
                </div>

                {/* Table Container with Horizontal Scroll and min-width */}
                <div className="rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs">
                  <ScrollTableBox>
                    <table
                      className="w-full text-sm border-collapse table-auto whitespace-nowrap"
                      style={{ minWidth: '1150px' }}
                    >
                      <thead className="select-none divide-x divide-slate-200 border-b border-slate-200">
                        <tr className="h-12 divide-x divide-slate-200">
                          <th
                            className={`w-10 text-center py-4 px-1 text-sm ${TEXT_BODY} font-mono font-semibold bg-slate-100`}
                          >
                            #
                          </th>
                          {activeModalCols.map((col, idx) => {
                            const isBeingDragged = draggedColIdx === idx;
                            const isDropLeft =
                              dropTarget?.index === idx && dropTarget?.position === 'left';
                            const isDropRight =
                              dropTarget?.index === idx && dropTarget?.position === 'right';

                            const headerBg = `${COUNT_HEAD_BG[col.kind] ?? 'bg-slate-100'} ${TEXT_BODY}`;

                            return (
                              <th
                                key={col.id}
                                draggable={true}
                                onDragStart={(e) => handleColDragStart(e, idx)}
                                onDragOver={(e) => handleColDragOver(e, idx)}
                                onDrop={handleColDrop}
                                onDragEnd={handleColDragEnd}
                                className={`relative px-2.5 py-4 text-center text-sm font-semibold transition-all select-none cursor-grab active:cursor-grabbing ${headerBg} ${
                                  isBeingDragged ? 'opacity-20 bg-slate-200' : 'hover:brightness-95'
                                }`}
                                title="마우스로 드래그하여 순서 변경"
                              >
                                {isDropLeft && (
                                  <div className="absolute top-0 bottom-0 left-0 w-1 bg-slate-800 z-30 pointer-events-none rounded-full -ml-0.5" />
                                )}
                                {isDropRight && (
                                  <div className="absolute top-0 bottom-0 right-0 w-1 bg-slate-800 z-30 pointer-events-none rounded-full -mr-0.5" />
                                )}
                                <div className="flex items-center justify-center">
                                  <span className="font-semibold text-sm leading-none whitespace-nowrap">
                                    {col.label}
                                  </span>
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className={`divide-y divide-slate-200 font-sans text-sm ${TEXT_BODY}`}>
                        {previewRows.slice(0, 5).map((row, rIdx) => (
                          <tr
                            key={row.id ? `${row.teamId}:${row.id}` : rIdx}
                            className="h-12 hover:bg-slate-50/70 transition-colors divide-x divide-slate-200"
                          >
                            <td
                              className={`text-center ${TEXT_BODY} font-mono text-sm font-normal px-1 py-4`}
                            >
                              {rIdx + 1}
                            </td>
                            {activeModalCols.map((col) => (
                              <td
                                key={col.id}
                                className={`text-center px-2.5 py-4 whitespace-nowrap ${col.kind === 'total' ? `${TOTAL_BG} font-semibold` : ''}`}
                              >
                                {col.renderCell(row)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollTableBox>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-3.5 bg-slate-50/80 border-t border-slate-100 shrink-0">
              <span className="text-xs text-slate-500 font-normal">
                * 상위 5개 행 데이터 미리보기
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="px-4 py-2 rounded-sm text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 shadow-2xs transition-colors cursor-pointer"
                >
                  {isSavedFeedback ? '저장 완료 ✓' : '설정 저장'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveAndExportCsv}
                  // 검정 채움 대신, 옆 설정 저장 버튼과 같은 흰 바탕에 테두리만 조금 진하게 해 주 버튼임을 보인다.
                  className="px-4 py-2 rounded-sm text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:border-slate-400 hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>CSV 다운로드</span>
                </button>
              </div>
            </div>
          </div>
        </DialogOverlay>
      )}

      {pdfPreview && (
        <PdfPreviewModal
          key={pdfPreview.url}
          url={pdfPreview.url}
          name={pdfPreview.name}
          onClose={() => setPdfPreview(null)}
        />
      )}
    </div>
  );
}
