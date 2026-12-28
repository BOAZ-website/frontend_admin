import { fetchSeasonIdOfTerm, fetchSeasonWeeks } from '@/entities/cohort/api/seasonApi';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import * as Popover from '@radix-ui/react-popover';
import { Activity, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readStorage, removeStorage, writeStorage } from '@/shared/lib/storage';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronRight,
  Download,
  Edit3,
  Folder,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Rocket,
  RotateCcw,
  Settings,
  X,
  Send,
} from 'lucide-react';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { TrashIcon } from '@/shared/ui/TrashIcon';

import { sessionKey } from '@/entities/attendance/model/lib';
import type { AttendanceState } from '@/entities/attendance/model/types';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';
import {
  ADV_DIRECT_SELECT_LAST_WEEK,
  defaultWeekNum,
  isHeldWeek,
  weekStatusOf,
  type WeekInfo,
} from '@/entities/attendance/model/week';
import {
  getStudyCell,
  studyDisplayName,
  type AttendanceChange,
  type CreateAdvTeamInput,
  type CreateBaseAttendanceInput,
} from '@/entities/study-team/model/db';
import type { Member, StudyTeamInfo } from '@/entities/study-team/model/types';
import {
  PLANNED_SESSIONS_MAX,
  PLANNED_SESSIONS_MIN,
  type CreateStudyGroupInput,
} from '@/entities/study-team/model/groupDto';
import { useSeasonRoster } from '@/entities/cohort/model/useSeasonRoster';
import { getTrackLabel, TRACKS, trackLabelOf, type Track } from '@/entities/track/model/track';

import {
  shouldShowConcurrentColumn,
  shouldShowMatrixTrack,
  sortConcurrentMembersLast,
} from '../model/baseAttendanceConcurrent';
import {
  STUDY_REASON_MIN_WIDTH,
  STUDY_ROUND_WIDTH,
  STUDY_SINGLE_ROUND_WIDTH,
  studyColWidth,
} from '../model/studyRoundColumns';
import { buildWeekSubmission, countUnmarked, submissionKey } from '../model/weekSubmission';
import { useLoaded } from '@/shared/lib/useLoaded';
import { useSplitRatio } from '@/shared/lib/useSplitRatio';
import { MODAL_SURFACE } from '@/shared/ui/modalStyles';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { StatusSegment } from '@/shared/ui/StatusSegment';
import { nameColumnWidth } from '@/shared/ui/table/nameColumn';
import { measureColumnWidth } from '@/shared/ui/table/measureColumnWidth';
import { StudyReasonDialog } from './StudyReasonDialog';
import {
  EDIT_FIELD_LABEL,
  FIELD_INPUT,
  PILL_BTN,
  PILL_DANGER,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';
import { StepperInput } from '@/shared/ui/field/StepperInput';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { Tooltip } from '@/shared/ui/Tooltip';
import { alertApiError } from '@/shared/lib/alertApiError';
import { useToast } from '@/shared/ui/useToast';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { SplitDivider } from '@/shared/ui/SplitView';
import { ColumnResizeHandle } from '@/shared/ui/table/ColumnResizeHandle';
import type { ColumnResizeHandleProps } from '@/shared/ui/table/ColumnResizeHandle';
import { CreateButton } from '@/shared/ui/CreateButton';
import { PdfPreviewModal } from '@/shared/ui/PdfPreviewModal';
import { EMPTY_MEMBER_SELECTION, type MemberSelection } from '@/entities/user/model/lib';
import { FieldError } from '@/shared/ui/field/FieldError';
import type { UserProfile } from '@/entities/user/model/types';
import { fetchSeasonScores } from '@/entities/attendance/api/seasonScoreApi';
import {
  approveStudySubmission,
  fetchStudySubmissionDetail,
  type StudySubmissionDetail,
  type StudySubmissionEvidence,
} from '@/entities/attendance/api/studySubmissionReviewApi';
import { ApiError } from '@/shared/api/apiError';
import {
  saveStudyCell,
  type SaveStudyCellRequest,
  type StudyRow,
} from '@/entities/attendance/api/studyAttendanceApi';
import { submitWeekAttendance } from '@/entities/attendance/api/submitWeekApi';
import { fetchAttendanceScores } from '@/entities/attendance/api/attendanceApi';
import type { MemberScoreDto } from '@/entities/attendance/model/dto';
import { cohortLabelOf, cohortsOf, isPastCohort } from '@/entities/cohort/model/lib';
import type { SemesterDto } from '@/entities/cohort/model/dto';
import { CohortSelect } from '@/entities/cohort/ui/CohortSelect';
import { useStudySheet } from '../model/useStudySheet';
import { buildStudyAttendance, buildStudyView } from '../model/studyView';
import { buildBaseTrackTeams } from '../model/baseAttendanceCreate';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { BLANK_CELL, downloadCsv } from '@/shared/lib/csv';
import {
  attendedCountValue,
  concurrentValue,
  parallelScoreValue,
  countValue,
  EXPORT_ATTEND_STATUS_CODE,
  leaderValue,
  memoValue,
  nameValue,
  studyScoreValue,
  studyTypeValue,
  teamScoreValue,
  termValue,
  trackValue,
  weekStatusValue,
  type AttendanceExportRow,
} from '../model/attendanceExportValues';
import { buildAttendanceCsv, type CsvColumn } from '../model/attendanceCsv';
import { CATEGORY_TITLES } from '../model/categoryTitles';
import { AttendancePeriodTabs } from './AttendancePeriodTabs';
import { BaseAttendanceCreateModal } from './BaseAttendanceCreateModal';
import { SelectedStudyMembers } from './SelectedStudyMembers';
import { StudyMemberPicker } from './StudyMemberPicker';
import { useGroupSettings } from '../model/useGroupSettings';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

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

function confirmStatusEdit(
  target: string,
  from: AttendStatus,
  to: AttendStatus,
  labels: Partial<Record<AttendStatus, string>> = {},
): boolean {
  if (from === to) return false;
  const labelOf = (status: AttendStatus) =>
    labels[status] ?? (ATTEND_STATUS_CFG[status]?.label || status);
  return window.confirm(
    `${target} 출결을 '${labelOf(from)}'에서 '${withRoParticle(labelOf(to))}' 수정할까요?`,
  );
}

/** 점수 API 결과를 찾는 키: 팀 · 팀원 · 멘멘 스터디 줄 구분(일반 팀은 빈 문자열). */
function memberScoreKey(teamId: string, memberId: string, subType: string): string {
  return `${teamId}|${memberId}|${subType}`;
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
  eventId: string;
  teamId: string;
  teamName: string;
  name: string;
  term: number;
  track: string;
  status: AttendStatus;
  checkedInAt: string;
  memo?: string;
  weekNum?: number;
  weekLabel?: string;
  /** 활동 기수. 없으면 기본(현재) 기수의 목 데이터로 본다. */
  cohort?: number;
}

const NO_WEEKS: readonly WeekInfo[] = [];
const TERM_PERIOD_ITEMS = [
  { id: 'VACATION', label: '방학' },
  { id: 'SEMESTER', label: '학기' },
] as const;
/** 키보드 ←·→ 한 번에 바뀌는 열 너비(px). 다른 표(useColumnResize)와 같다. */
const RESIZE_STEP_PX = 16;
const NO_WEEK_DATES: Readonly<Record<number, string>> = {};

const CATEGORY_CONFIG: Record<
  InternalCategory,
  {
    title: string;
    subTitle: string;
    icon: any;
    themeColor: string;
    badgeBg: string;
    badgeBorder: string;
    teamLabel: string;
    teams: TeamMeta[];
    initialAttendees: InternalAttendee[];
  }
> = {
  SESSION: {
    title: CATEGORY_TITLES.SESSION,
    subTitle: '분석, 시각화, 엔지니어링 3개 트랙별 BASE 출석 현황을 실시간으로 관리합니다.',
    icon: Calendar,
    themeColor: '#0f172a',
    badgeBg: '#f8fafc',
    badgeBorder: '#e2e8f0',
    teamLabel: '트랙',
    // 트랙과 트랙원·출결은 DB(teams/team_members/attendance_*)에서 온다.
    teams: [],
    initialAttendees: [],
  },
  STUDY: {
    title: CATEGORY_TITLES.STUDY,
    subTitle: '멘멘 스터디와 일반 스터디의 회차별 출석 및 인증 내역을 관리합니다.',
    icon: BookOpen,
    themeColor: '#0f172a',
    badgeBg: '#f8fafc',
    badgeBorder: '#e2e8f0',
    teamLabel: '스터디 팀',
    // 스터디 팀·명단은 임시 DB(db/group-seed.sql)에서 내려받은 값으로 채운다.
    teams: [],
    initialAttendees: [],
  },
  ADV: {
    title: CATEGORY_TITLES.ADV,
    subTitle: '산학 연계 및 실무 프로젝트 어드브 팀별 마일스톤 및 멘토링 출결을 관리합니다.',
    icon: Rocket,
    themeColor: '#0f172a',
    badgeBg: '#f8fafc',
    badgeBorder: '#e2e8f0',
    teamLabel: '프로젝트 팀',
    // 팀·팀원·출결은 DB(teams/team_members/attendance_*)에서 온다.
    teams: [],
    initialAttendees: [],
  },
};

const ATTEND_STATUS_CFG: Record<
  AttendStatus,
  { label: string; code: string; color: string; bg: string; border: string }
> = {
  present: { label: '출석', code: '0', color: '#0f5132', bg: '#def2e6', border: '#b6e3c9' },
  late: { label: '지각', code: '1', color: '#7c4a03', bg: '#fceed2', border: '#f5d5a4' },
  earlyLeave: { label: '조퇴', code: '1E', color: '#7c4a03', bg: '#fef3c7', border: '#fde68a' },
  absent: { label: '결석', code: '2', color: '#8a1c32', bg: '#fce4e6', border: '#f8b4bc' },
  excusedAbsent: {
    label: '인정결석',
    code: '3',
    color: '#1e40af',
    bg: '#eff6ff',
    border: '#bfdbfe',
  },
  remote: { label: '비대면', code: 'ON', color: '#4338ca', bg: '#eef2ff', border: '#c7d2fe' },
  unexcusedLate: {
    label: '무단지각',
    code: '4',
    color: '#c2410c',
    bg: '#fff7ed',
    border: '#fed7aa',
  },
  unexcusedAbsent: {
    label: '무단결석',
    code: '5',
    color: '#991b1b',
    bg: '#fee2e2',
    border: '#fca5a5',
  },
  unmarked: { label: '미정', code: '-', color: '#334155', bg: '#e9eef4', border: '#cbd5e1' },
};

/** 스터디 관리(…) 버튼에 마우스를 이만큼 올려 두면 메뉴가 열린다. 지나가기만 할 때는 열리지 않는다. */
const STUDY_MENU_HOVER_OPEN_MS = 300;
const ADV_SCORE_SUMMARY_TITLE = 'ADV 총점수 집계';
/** 출결 관리 화면마다 처음 열었을 때 왼쪽 목록의 기본 비율(%). 항목 길이에 맞추고 가운데 막대로 다시 조절할 수 있다. */
const INITIAL_SPLIT_RATIO: Record<InternalCategory, number> = {
  SESSION: 13.5,
  ADV: 19.4,
  STUDY: 18,
};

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

const ATTEND_STATUS_STYLES: Record<AttendStatus, { active: string; inactive: string }> = {
  present: {
    active: 'bg-[#def2e6] text-[#0f5132] font-bold border border-[#b6e3c9] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#0f5132] hover:bg-white/60 border border-transparent font-normal',
  },
  late: {
    active: 'bg-[#fceed2] text-[#7c4a03] font-bold border border-[#f5d5a4] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#7c4a03] hover:bg-white/60 border border-transparent font-normal',
  },
  earlyLeave: {
    active: 'bg-[#fef3c7] text-[#7c4a03] font-bold border border-[#fde68a] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#7c4a03] hover:bg-white/60 border border-transparent font-normal',
  },
  absent: {
    active: 'bg-[#fce4e6] text-[#8a1c32] font-bold border border-[#f8b4bc] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#8a1c32] hover:bg-white/60 border border-transparent font-normal',
  },
  excusedAbsent: {
    active: 'bg-[#eff6ff] text-[#1e40af] font-bold border border-[#bfdbfe] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#1e40af] hover:bg-white/60 border border-transparent font-normal',
  },
  remote: {
    active: 'bg-[#eef2ff] text-[#4338ca] font-bold border border-[#c7d2fe] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#4338ca] hover:bg-white/60 border border-transparent font-normal',
  },
  unexcusedLate: {
    active: 'bg-[#fff7ed] text-[#c2410c] font-bold border border-[#fed7aa] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#c2410c] hover:bg-white/60 border border-transparent font-normal',
  },
  unexcusedAbsent: {
    active: 'bg-[#fee2e2] text-[#991b1b] font-bold border border-[#fca5a5] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#991b1b] hover:bg-white/60 border border-transparent font-normal',
  },
  unmarked: {
    active: 'bg-[#e9eef4] text-slate-800 font-bold border border-slate-300 shadow-2xs',
    inactive:
      'text-slate-500 hover:text-slate-700 hover:bg-white/60 border border-transparent font-normal',
  },
};

const EXPORT_ATTEND_STATUS_STYLE: Record<AttendStatus, string> = {
  present: 'text-[#4b4d52] font-normal',
  late: 'text-[#4b4d52] font-normal',
  earlyLeave: 'text-[#4b4d52] font-normal',
  absent: 'text-[#4b4d52] font-normal',
  excusedAbsent: 'text-[#4b4d52] font-normal',
  remote: 'text-[#4b4d52] font-normal',
  unexcusedLate: 'text-[#4b4d52] font-normal',
  unexcusedAbsent: 'text-[#4b4d52] font-normal',
  unmarked: 'text-slate-500 font-normal',
};

export interface ExportColumnConfig {
  id:
    | 'term'
    | 'name'
    | 'week'
    | 'absence'
    | 'unexcusedAbsence'
    | 'lateEarlyLeave'
    | 'remote'
    | 'totalScore'
    | 'track'
    | 'teamName'
    | 'status'
    | 'checkedInAt'
    | 'memo';
  label: string;
  enabled: boolean;
}

interface ModalColItem extends CsvColumn<AttendanceExportRow> {
  id: string;
  subLabel?: string;
  renderCell: (row: any) => React.ReactNode;
}

const DEFAULT_EXPORT_COLUMNS: ExportColumnConfig[] = [
  { id: 'term', label: '기수', enabled: true },
  { id: 'name', label: '이름', enabled: true },
  { id: 'week', label: '날짜', enabled: true },
  { id: 'absence', label: '결석', enabled: true },
  { id: 'unexcusedAbsence', label: '무단결석', enabled: true },
  { id: 'lateEarlyLeave', label: '지각조퇴', enabled: true },
  { id: 'remote', label: '비대면 횟수', enabled: true },
  { id: 'totalScore', label: '총점', enabled: true },
];

/** 팀 생성 결과: 서버가 만든 팀 id, 또는 실패. 실패는 API 오류이거나, 요청 전에 막은 사유 문구다. */
export type CreateTeamResult = { teamId: string } | { error: unknown };

export interface InternalCategoryAttendancePageProps {
  category: InternalCategory;
  attendance?: AttendanceState;
  /** 공용 저장소(DB)의 팀·팀원(스터디 화면은 스터디 팀, BASE 화면은 BASE 트랙). 이 화면은 이 값에서 파생해 조회한다. */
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
  /** 기수별 주차 날짜 매핑(DB). 출결 생성 창에서 정한 날짜를 BASE 표 머리와 CSV가 읽어서 쓴다. */
  weekDates?: Readonly<Record<number, Readonly<Record<number, string>>>>;
  /** 기수별 주차 진행 상태(반기 주차 API). 고른 기수의 반기 상태로 입력 가능 주차를 정한다. 없으면 weeks를 쓴다. */
  weeksByCohort?: Readonly<Record<number, readonly WeekInfo[]>>;
  /** 기수별 반기(반기 API). 지금 주차와 기간(방학·학기)을 이 값에서 읽는다. */
  semesterByCohort?: Readonly<Record<number, SemesterDto>>;
  /** ADV 팀 개설: 그 기수·부문의 다음 번호 팀과 팀원, 주차별 미정 출결을 만든다. */
  onCreateAdvTeam?: (input: CreateAdvTeamInput) => Promise<CreateTeamResult>;
  /** BASE 출결 생성: 그 기수·트랙 팀과 트랙원, 주차별 미정 출결을 만든다. */
  onCreateBaseAttendance?: (input: CreateBaseAttendanceInput) => Promise<CreateTeamResult>;
  /** BASE·ADV 주차 제출이 서버에서 성공하면 그 팀·주차를 DB에 제출 완료로 저장한다. */
  onSubmitWeek?: (teamId: string, weekNum: number, submittedAt: string) => void;
  /** 스터디 명단에서 팀원을 빼면 DB의 팀 소속과 그 팀원의 출결 기록도 함께 지운다. */
  onRemoveStudyMember?: (teamId: string, memberId: string) => void;
  /** 팀 삭제(팀 카드의 휴지통 아이콘). 성공하면 true. */
  onDeleteTeam?: (teamId: string) => Promise<boolean>;
  onSaveAdvSettings?: (
    teamId: string,
    changes: TeamInfoChanges,
    add: readonly number[],
    remove: readonly string[],
  ) => Promise<boolean>;
  /** 출결 그룹 관리 권한(ATTENDANCE_GROUP_WRITE). 없으면 스터디 생성·설정·삭제 버튼을 숨긴다. */
  canWriteGroups?: boolean;
  canWriteStudy?: boolean;
  /** 스터디 설정 창에서 그룹 API로 바꾼 뒤 출결 표를 다시 읽는다. */
  onGroupChanged?: () => void;
}

/** 팀 설정 창에서 저장하는 값. 바뀐 항목만 보낸다. leaderId는 팀원의 member.id이며 null이면 팀장 해제. */
export interface TeamInfoChanges {
  teamName?: string;
  /** ADV 프로젝트 이름. ADV는 팀 이름(분석 1팀)이 번호로 정해져 있어 이 값을 바꾼다. */
  studyName?: string;
  leaderId?: number | null;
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
  onRemoveStudyMember,
  onDeleteTeam,
  onSaveAdvSettings,
  canWriteGroups = true,
  canWriteStudy = true,
  onGroupChanged,
  weekDates: weekDatesProp,
  weeksByCohort,
  semesterByCohort,
  onCreateAdvTeam,
  onCreateBaseAttendance,
  onSubmitWeek,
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

  // BASE 주차 출결 제출: 제출 여부는 DB의 출결 세션(submitted)에 저장되고, 제출한 주차는 수정 모드가 아니면 고를 수 없다.
  const [isSubmittingWeek, setIsSubmittingWeek] = useState(false);
  // 제출한 주차를 다시 고칠 때 켜지는 수정 모드(비고 옆 수정 아이콘). 수정 완료 시 다시 제출한다.
  const [editingWeekKey, setEditingWeekKey] = useState<string | null>(null);
  const { showToast, toastNode } = useToast();

  // 주차 진행 상태는 고른 기수의 반기 값(DB)을 따른다. 지난 기수는 모든 주차가 끝난 상태로 보여 주고 수정할 수 없다.
  const viewWeeks = weeksByCohort?.[viewCohort] ?? weeksProp;
  // 지금 주차와 기간(방학·학기)은 반기 API가 정한다.
  const viewSemester = semesterByCohort?.[viewCohort] ?? null;
  const weeks = useMemo<readonly WeekInfo[]>(
    () =>
      isArchivedView
        ? viewWeeks.map((week) => ({ ...week, status: 'CLOSED' as const }))
        : viewWeeks,
    [viewWeeks, isArchivedView],
  );

  // 스터디·BASE·ADV는 화면 안 목 데이터가 아니라 DB(공용 저장소)에서 팀·명단·출결을 읽고 쓴다.
  const isDbCategory = category === 'STUDY' || category === 'SESSION' || category === 'ADV';
  const studyView = useMemo(
    () =>
      buildStudyView(
        (studyTeams ?? []).filter((team) => team.cohort === viewCohort),
        studyMembers ?? {},
        '',
      ),
    [studyTeams, studyMembers, viewCohort],
  );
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

  // 스터디는 방학/학기 모두 1~8주차, 그 외 카테고리는 학기에 9~16주차를 사용.
  // 처음 여는 탭은 반기 API가 알려 주는 지금 기간이다.
  const [termPeriod, setTermPeriod] = useState<'VACATION' | 'SEMESTER'>(() => {
    const saved = readStorage(`boaz_${category}_period`, 'session');
    if (saved === 'VACATION' || saved === 'SEMESTER') return saved;
    return viewSemester?.currentPeriod === '학기' ? 'SEMESTER' : 'VACATION';
  });
  useEffect(() => {
    writeStorage(`boaz_${category}_period`, termPeriod, 'session');
  }, [category, termPeriod]);
  const usesOneToEightWeeks = termPeriod === 'VACATION';
  const vacationWeeks = useMemo(() => weeks.filter((w) => w.weekNum <= 8), [weeks]);
  const semesterWeeks = useMemo(() => weeks.filter((w) => w.weekNum > 8), [weeks]);
  const weekList = usesOneToEightWeeks ? vacationWeeks : semesterWeeks;
  /** 처음·기본으로 다루는 주차: 반기 API의 지금 주차. 보고 있는 기간 밖이면 그 기간의 기본 주차. */
  const apiCurrentWeekNum = viewSemester?.currentWeekNum ?? null;
  const latestWeekNum =
    apiCurrentWeekNum !== null && weekList.some((w) => w.weekNum === apiCurrentWeekNum)
      ? apiCurrentWeekNum
      : defaultWeekNum(weekList);
  const [selectedTeamId, setSelectedTeamId] = useState<string>(() => {
    const saved = readStorage(`boaz_${category}_selected_team`);
    if (saved) return saved;
    return category === 'ADV' || category === 'STUDY' ? 'ALL' : config.teams[0]?.id || '';
  });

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
  const roundColumns = useMemo<readonly (WeekInfo & { isPendingReview?: boolean })[]>(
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
  const attendance = useMemo<AttendanceState | undefined>(() => {
    if (!shownStudySheet || activeStudyId === null) return attendanceProp;
    return buildStudyAttendance(shownStudySheet, activeStudyId);
  }, [activeStudyId, attendanceProp, shownStudySheet]);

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
  useEffect(() => {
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
  const selectedWeek =
    category === 'STUDY' &&
    !isLoadingStudySheet &&
    !roundColumns.some((column) => column.weekNum === storedWeek)
      ? 0
      : storedWeek;
  const evidenceSubmissionId = studySheet?.rounds.find((round) => round.round_no === selectedWeek)
    ?.submission.submission_id;
  const {
    data: studySubmission,
    isLoading: isLoadingStudySubmission,
    error: studySubmissionError,
    reload: reloadStudySubmission,
  } = useLoaded(
    evidenceSubmissionId == null ? null : String(evidenceSubmissionId),
    fetchStudySubmissionDetail,
    true,
  );
  const studyEvidenceLoading =
    isLoadingStudySheet || (isLoadingStudySubmission && !studySubmission);
  // 사진·PDF 주소는 5분만 쓸 수 있으므로 가장 먼저 끝나는 시각에 상세를 다시 읽는다(ATT-44).
  const evidenceExpiresAt = [studySubmission?.evidences.photo, studySubmission?.evidences.pdf]
    .map((evidence) => (evidence?.url_expires_at ? Date.parse(evidence.url_expires_at) : NaN))
    .filter((time) => !Number.isNaN(time))
    .sort((a, b) => a - b)[0];
  // 다시 읽기에 실패하면(옛 값이 남는다) 최소 간격 뒤에 또 읽는다.
  useEffect(() => {
    if (evidenceExpiresAt === undefined && !studySubmissionError) return;
    // 다시 해도 같은 오류(제출 없음, 권한 없음 등)면 멈춘다. 시간 초과와 요청 과다만 다시 한다.
    if (
      studySubmissionError instanceof ApiError &&
      studySubmissionError.status >= 400 &&
      studySubmissionError.status < 500 &&
      studySubmissionError.status !== 408 &&
      studySubmissionError.status !== 429
    )
      return;
    const timer = window.setTimeout(
      reloadStudySubmission,
      studySubmissionError || evidenceExpiresAt === undefined
        ? MIN_URL_REFRESH_MS
        : Math.max(MIN_URL_REFRESH_MS, evidenceExpiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [evidenceExpiresAt, studySubmissionError, reloadStudySubmission]);
  const selectedStudyRound = studySheet?.rounds.find((round) => round.round_no === selectedWeek);
  /** 고른 회차의 검토 대기 제출. 다른 회차의 상세가 남아 있으면 쓰지 않는다. */
  const pendingStudySubmission =
    studySubmission?.status === 'PENDING' &&
    studySubmission.submission_id === selectedStudyRound?.submission.submission_id
      ? studySubmission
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
    if (week !== 0) {
      setIsTableEditMode(false);
    }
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
  const [isFullScreen, setIsFullScreen] = useState(false);

  // Draggable Split Pane State
  const { containerRef, listStyle, divider } = useSplitRatio(INITIAL_SPLIT_RATIO[category]);

  // Events and Attendees
  // 명단은 DB에서 기수별로 이미 걸러진 값을 그대로 쓴다.
  // 스터디 목록(ATT-24)에는 구성원이 없다. 고른 스터디의 행은 출결표(ATT-48)의 구성원으로 그린다.
  const attendees = useMemo(() => {
    if (category !== 'STUDY') return studyView.attendees;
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
  }, [activeStudyId, category, shownStudySheet, studyTeams, studyView.attendees]);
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
  const mentoringStudyTrackGroups = TRACKS.map((track) => ({
    label: shortTrackName(track, viewCohort),
    teams: availableTeams.filter((team) => team.studyKind === 'MENTORING' && team.track === track),
  }));

  // Controls in Peek
  const [attendeeSearch] = useState('');
  const [attendStatusFilter] = useState<'ALL' | AttendStatus>('ALL');
  const [isTableEditMode, setIsTableEditMode] = useState(false);
  // 단일 팀 표의 관리(삭제) 열. 수정 모드가 아니어도 자리를 잡아 둔다(ADV는 삭제가 없다).
  const showsManageColumn = category !== 'ADV' && !isArchivedView;
  /** 사유를 받는 중인 스터디 상태 변경. */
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
  const [isApprovingStudy, setIsApprovingStudy] = useState(false);
  // 승인으로 기존 기록이 바뀌어 정정 사유를 받는 중인 제출(ATT-46).
  const [approvalReasonFor, setApprovalReasonFor] = useState<StudySubmissionDetail | null>(null);
  /** 다시 눌러도 같은 409가 나는 승인 거부를 받은 제출. 이 화면을 다시 열 때까지 승인 버튼을 막는다. */
  const [blockedApprovalId, setBlockedApprovalId] = useState<number | null>(null);

  // Modals
  /** 크게 보기 창에 띄울 사진. 썸네일과 같은 사진(그 팀·주차의 DB 사진)과 그 주차 이름을 담는다. */
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; weekLabel: string } | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; name: string } | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [teamSettingsTeamId, setTeamSettingsTeamId] = useState<string | null>(null);
  const [teamNameDraft, setTeamNameDraft] = useState('');
  // 팀 설정 변경 창의 팀장은 API가 돌려준 팀 정보(leaderId)를 그대로 쓴다. 바꾸면 바로 저장하고 다시 읽는다.
  const teamSettingsLeaderId =
    (studyTeams ?? []).find((info) => info.id === teamSettingsTeamId)?.leaderId ?? null;
  // 팀 이름 칸은 저장 버튼(또는 Enter)으로 저장한다. ADV는 화면 제목인 study_name을, 스터디는 team_name을 고친다.
  const teamSettingsNameKey = category === 'ADV' ? 'studyName' : 'teamName';
  const teamSettingsSavedName =
    (studyTeams ?? []).find((info) => info.id === teamSettingsTeamId)?.[teamSettingsNameKey] ?? '';
  // 스터디 설정 창은 그룹 API(ATT-25·27·29~32)를 쓴다. ADV는 아직 팀 API를 쓴다.
  const isGroupSettings = category === 'STUDY';
  const groupSettings = useGroupSettings(isGroupSettings ? teamSettingsTeamId : null, () =>
    onGroupChanged?.(),
  );
  // 스터디 설정 창의 팀원과 스터디장은 창을 열 때 읽은 그룹 상세(ATT-25)로 그린다.
  const settingsDetail = groupSettings.detail;
  const isTeamNameChanged =
    teamNameDraft.trim() !== '' &&
    teamNameDraft.trim() !== (settingsDetail?.name ?? teamSettingsSavedName);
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
        : (studyMembers?.[teamSettingsTeamId ?? ''] ?? []);
  const settingsLeaderId =
    isGroupSettings && settingsDetail
      ? settingsDetail.leader
        ? settingsDetail.leader.member_id
        : null
      : teamSettingsLeaderId;
  // 스터디 팀원 후보는 이 반기 명단(ATT-18)이다.
  const { data: currentSeasonId, error: currentSeasonError } = useLoaded(
    category === 'STUDY' ? String(currentCohort) : null,
    loadSeasonIdOfTerm,
  );
  const { members: seasonRoster, error: rosterError } = useSeasonRoster(currentSeasonId);
  const seasonRosterError = currentSeasonError ?? rosterError;
  // null이면 손대지 않음(저장된 값을 보임), ''이면 칸을 비운 상태다.
  const [plannedDraft, setPlannedDraft] = useState<string | null>(null);
  const plannedMin = settingsDetail?.min_allowed ?? 1;
  // 이미 상한보다 많은 회차를 쓴 스터디도 저장할 수 있게 하한보다 작아지지 않게 한다.
  const plannedMax = Math.max(
    PLANNED_SESSIONS_MAX[settingsDetail?.period_type ?? 'SEMESTER'],
    plannedMin,
  );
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
  const [showCreateAttendanceModal, setShowCreateAttendanceModal] = useState(false);
  const [showCreateAdvModal, setShowCreateAdvModal] = useState(false);
  const notifyCreated = (cohort: number, what: string) => {
    showToast(
      `${cohortLabelOf(cohortLabels, cohort)} 반기에 ${withObjectParticle(what)} 만들었습니다.`,
    );
  };

  // 현재(진행 중) 주차 제출: 그 팀·주차의 상태값을 서버로 보내고, 성공하면 제출 완료로 바꾼다.
  const handleSubmitWeek = async () => {
    if (isSubmittingWeek || !showsSubmitControl(selectedWeek) || isAllSelected) return;
    const submission = buildWeekSubmission(
      category === 'ADV' ? 'ADV' : 'BASE',
      viewCohort,
      selectedWeek,
      selectedTeam.id,
      currentTeamAttendees,
    );
    const unmarked = countUnmarked(submission);
    if (
      unmarked > 0 &&
      !window.confirm(`출결이 미정인 인원이 ${unmarked}명 있습니다.\n그대로 제출할까요?`)
    ) {
      return;
    }
    const key = submissionKey(viewCohort, selectedTeam.id, selectedWeek);
    const wasEditing = editingWeekKey === key;
    setIsSubmittingWeek(true);
    try {
      const result = await submitWeekAttendance(submission);
      onSubmitWeek?.(selectedTeam.id, selectedWeek, result.submittedAt);
      setEditingWeekKey(null);
      showToast(
        wasEditing
          ? `${selectedWeek}주차 수정 내용을 제출했습니다.`
          : `${selectedWeek}주차 출결을 제출했습니다.`,
      );
    } catch (error) {
      alertApiError(error);
    } finally {
      setIsSubmittingWeek(false);
    }
  };

  // ADV 팀 개설: 현재 반기에 등록된 명단으로 팀을 만든다.
  const handleCreateAdvTeam = async (
    cohort: number,
    track: Track,
    picked: UserProfile[],
    dates: Record<number, string>,
    leaderId: number | null,
    teamName: string | null,
  ) => {
    const leaderName = picked.find((user) => user.id === leaderId)?.name ?? null;
    const result = await onCreateAdvTeam?.({
      cohort,
      track,
      members: picked,
      weekDates: dates,
      weekNums: weekList.map((week) => week.weekNum),
      leaderName,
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
    setEditingWeekKey(null);
    setChosenCohort(next);
    const nextTeamId =
      category === 'SESSION' ? (buildBaseTrackTeams([], next, tracks)[0]?.id ?? '') : 'ALL';
    setSelectedTeamId(nextTeamId);
    if (category === 'STUDY') setStudyScoreView('ALL');
    setIsPeekOpen(true);
  };

  const handleCreateBaseAttendance = async (
    cohort: number,
    track: Track,
    picked: UserProfile[],
    dates: Record<number, string>,
  ) => {
    const result = await onCreateBaseAttendance?.({
      cohort,
      track,
      members: picked,
      weekDates: dates,
      weekNums: weekList.map((week) => week.weekNum),
    });
    if (!result) return;
    if ('error' in result) {
      if (typeof result.error === 'string') alert(result.error);
      else alertApiError(result.error);
      return;
    }
    setShowCreateAttendanceModal(false);
    notifyCreated(cohort, `${getTrackLabel(track, cohort)} BASE 출결`);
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
  const [selectionDraft, setSelectionDraft] = useState<MemberSelection | null>(null);
  const settingsSelection = selectionDraft ?? savedSelection;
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
    teamNameDraft.trim() !== '' &&
    settingsSelection.leaderId !== null &&
    !isSavingSettings;
  const saveSettingsSelection = async () => {
    if (!canSaveSettings || settingsSelection.leaderId === null) return;
    if (!isGroupSettings) {
      if (!teamSettingsTeamId || !onSaveAdvSettings) return;
      if (!window.confirm('팀 설정 변경(이름·팀장·팀원)을 적용할까요?')) return;
      setIsSavingSettings(true);
      try {
        const saved = await onSaveAdvSettings(
          teamSettingsTeamId,
          {
            studyName: isTeamNameChanged ? teamNameDraft.trim() : undefined,
            leaderId: isLeaderChanged ? settingsSelection.leaderId : undefined,
          },
          addedMembers.map((user) => user.id),
          settingsMembers
            .filter((member) => removedMembers.some((user) => user.id === member.userId))
            .map((member) => member.id),
        );
        if (saved) setSelectionDraft(null);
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
        name: isTeamNameChanged ? teamNameDraft.trim() : null,
        plannedSessions: isPlannedChanged ? plannedValue : null,
        add: add.flatMap((id) => id ?? []),
        remove: remove.flatMap((id) => id ?? []),
        leader: leader ?? null,
      });
      if (saved) {
        setSelectionDraft(null);
        setPlannedDraft(null);
      }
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
  // 스터디 구성원은 서버가 정렬해 준 순서(기수 내림차순, 이름 순)를 그대로 쓴다(ATT-48).
  const sortOption = (category === 'STUDY' ? 'DEFAULT' : 'TERM_ASC') as
    'DEFAULT' | 'TERM_ASC' | 'TERM_DESC' | 'NAME_ASC';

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
        : legacyWeekDates,
    [category, legacyWeekDates, shownStudySheet],
  );
  const [savedExportColumns, setSavedExportColumns] =
    useState<ExportColumnConfig[]>(DEFAULT_EXPORT_COLUMNS);
  const [savedCustomColOrder, setSavedCustomColOrder] = useState<string[] | null>(null);

  const [exportColumns, setExportColumns] = useState<ExportColumnConfig[]>(DEFAULT_EXPORT_COLUMNS);
  const [customColOrder, setCustomColOrder] = useState<string[] | null>(null);

  // BASE·ADV는 주차 날짜가 DB의 기수별 매핑이다. 기수를 바꾸거나 DB 값이 바뀌면 화면 매핑도 그 값으로 맞춘다.
  const dbWeekDates = weekDatesProp ? (weekDatesProp[viewCohort] ?? NO_WEEK_DATES) : null;
  useEffect(() => {
    if (!dbWeekDates) return;
    setSavedWeekDateMapping({ ...dbWeekDates });
  }, [dbWeekDates]);

  const handleOpenSettingsModal = () => {
    setExportColumns(savedExportColumns.map((c) => ({ ...c })));
    setCustomColOrder(savedCustomColOrder ? [...savedCustomColOrder] : null);
    setDraggedColIdx(null);
    setDropTarget(null);
    setShowSettingsModal(true);
  };

  const handleCloseOrCancelSettings = () => {
    setExportColumns(savedExportColumns.map((c) => ({ ...c })));
    setCustomColOrder(savedCustomColOrder ? [...savedCustomColOrder] : null);
    setDraggedColIdx(null);
    setDropTarget(null);
    setShowSettingsModal(false);
  };

  const [isSavedFeedback, setIsSavedFeedback] = useState(false);

  const handleSaveSettings = () => {
    setSavedExportColumns(exportColumns.map((c) => ({ ...c })));
    setSavedCustomColOrder(customColOrder ? [...customColOrder] : null);
    setIsSavedFeedback(true);
    setTimeout(() => setIsSavedFeedback(false), 2000);
  };

  const handleSaveAndExportCsv = () => {
    setSavedExportColumns(exportColumns.map((c) => ({ ...c })));
    setSavedCustomColOrder(customColOrder ? [...customColOrder] : null);
    handleExportCsv();
    setShowSettingsModal(false);
  };

  // Table Column Resizing State
  /** 열마다 처음 끌 때 잰 너비. 이보다 좁게는 줄이지 못한다(좁히면 출결 버튼 등 칸 내용이 깨진다). */
  const minColWidths = useRef<Record<string, number>>({});
  const [colWidths, setColWidths] = useState<Record<string, number>>({
    week: 80,
    track: 80,
    teamName: 160,
    name: 100,
    term: 70,
    status: 564,
    memo: 240,
    matrix_index: 42,
    matrix_term: 52,
    matrix_name: 80,
    matrix_track: 72,
    matrix_team: 100,
    matrix_w_1: 92,
    matrix_w_2: 92,
    matrix_w_3: 92,
    matrix_w_4: 92,
    matrix_w_5: 92,
    matrix_w_6: 92,
    matrix_w_7: 92,
    matrix_w_8: 92,
    matrix_w_9: 92,
    matrix_w_10: 92,
    matrix_w_11: 92,
    matrix_w_12: 92,
    matrix_w_13: 92,
    matrix_w_14: 92,
    matrix_w_15: 92,
    matrix_w_16: 92,
    matrix_absence: 55,
    matrix_unexcusedAbsence: 68,
    matrix_late: 68,
    matrix_remote: 80,
    matrix_total: 70,
  });

  useEffect(() => {
    setColWidths((prev) => ({
      ...prev,
      status: category === 'SESSION' ? 360 : 110,
    }));
    // 표 구성이 바뀌면 가장 좁은 너비도 새 표에서 다시 잰다.
    minColWidths.current = {};
  }, [category, config.teams]);

  const [resizingColKey, setResizingColKey] = useState<string | null>(null);
  // 한 번이라도 열을 조절했으면, 줄여서 남는 폭은 다른 열에 나누지 않고 오른쪽 빈 칸이 채운다.
  const [hasResized, setHasResized] = useState(false);
  const fillStyle = hasResized ? { '--column-fill-last': 1 } : null;

  /** 손잡이가 든 머리 칸의 지금 너비와, 그 열의 가장 좁은 너비(처음 잰 너비). */
  const measureColumn = (handle: HTMLElement, key: string) => {
    const cell = handle.closest('th');
    if (!cell) return null;
    minColWidths.current[key] = measureColumnWidth(cell) ?? cell.offsetWidth;
    setHasResized(true);
    return { cell, width: cell.offsetWidth, minWidth: minColWidths.current[key] };
  };

  // 열 너비는 이 표들만의 방식으로 둔다(주차·팀 열의 기본·최소 너비, 표 최소 폭 계산이 너비에 묶여 있어
  // useColumnResize를 쓰지 않는다). 손잡이 모양과 가장 좁은 너비 규칙은 다른 표와 같다.
  const handleResizeStart = (e: React.PointerEvent<HTMLElement>, key: string) => {
    const measured = measureColumn(e.currentTarget, key);
    if (!measured) return;
    e.preventDefault();
    const { width: startWidth, minWidth } = measured;
    const startX = e.clientX;
    setResizingColKey(key);

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const targetWidth = Math.max(minWidth, startWidth + moveEvent.clientX - startX);
      setColWidths((prev) => ({ ...prev, [key]: targetWidth }));
    };

    const handlePointerUp = () => {
      setResizingColKey(null);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  /** 키보드 ←·→로 열 너비를 바꾼다(다른 표와 같은 16px씩). */
  const handleResizeKey = (e: React.KeyboardEvent<HTMLElement>, key: string) => {
    const step = { ArrowLeft: -RESIZE_STEP_PX, ArrowRight: RESIZE_STEP_PX }[e.key];
    const measured = step === undefined ? null : measureColumn(e.currentTarget, key);
    if (step === undefined || !measured) return;
    e.preventDefault();
    setColWidths((prev) => ({
      ...prev,
      [key]: Math.max(measured.minWidth, measured.width + step),
    }));
  };

  /** 머리 칸 손잡이(ColumnResizeHandle)의 속성. */
  const resizeHandleProps = (key: string, label: string): ColumnResizeHandleProps => ({
    label,
    width: colWidths[key],
    isActive: resizingColKey === key,
    onPointerDown: (e) => handleResizeStart(e, key),
    onAutoFit: (width) => {
      setHasResized(true);
      setColWidths((prev) => ({ ...prev, [key]: width }));
    },
    onKeyDown: (e) => handleResizeKey(e, key),
  });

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
        : availableTeams.find((t) => t.id === selectedTeamId) ||
          availableTeams[0] || {
            id: '',
            name: '선택된 팀',
            leader: '',
            description: '',
            memberCount: 0,
          },
    [attendees, availableTeams, category, isAllSelected, selectedTeamId],
  );
  const isMentoringStudy =
    category === 'STUDY' && termPeriod === 'VACATION' && selectedTeam.studyKind === 'MENTORING';

  // 선택한 팀·주차의 출결 명단
  const baseAttendees = isAllSelected
    ? attendees
    : attendees.filter((a) => a.teamId === (selectedTeam?.id || ''));

  const activeSubmittedWeeks = weekList.filter((w) => isHeldWeek(weeks, w.weekNum));

  // 점수는 화면에서 계산하지 않고 점수 API에서 받는다(API가 적용 중인 점수 규칙으로 계산한다).
  // 출결 기록(attendance)이 바뀌면 다시 읽어, 저장한 출결이 점수에 바로 반영된다.
  const scoreGroup = category === 'STUDY' ? 'STUDY' : category === 'ADV' ? 'ADV' : 'BASE';
  const scorePeriod = usesOneToEightWeeks ? '방학' : '학기';
  const [memberScores, setMemberScores] = useState<
    ReadonlyMap<string, MemberScoreDto & { hasAllStudyRounds?: boolean }>
  >(() => new Map());
  useEffect(() => {
    if (!isDbCategory) return;
    let isCancelled = false;
    const load = async (): Promise<
      Map<string, MemberScoreDto & { hasAllStudyRounds?: boolean }>
    > => {
      if (scoreGroup !== 'STUDY') {
        const response = await fetchAttendanceScores({
          semester: viewSemester?.semester,
          group: scoreGroup,
          period: scorePeriod,
        });
        return new Map(
          response.teams.flatMap((team) =>
            team.members.map((row) => [
              memberScoreKey(team.teamId, row.memberId, row.subType),
              row,
            ]),
          ),
        );
      }
      const response = await fetchSeasonScores(await fetchSeasonIdOfTerm(viewCohort), termPeriod);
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
        if (!isCancelled) setMemberScores(result);
      })
      .catch(() => {
        if (!isCancelled) setMemberScores(new Map());
      });
    return () => {
      isCancelled = true;
    };
  }, [
    attendance,
    isDbCategory,
    scoreGroup,
    scorePeriod,
    termPeriod,
    viewCohort,
    viewSemester?.semester,
  ]);
  /** 회원 한 줄의 API 점수. 멘멘 스터디는 줄 구분(멘멘·친바)이 있고, 구분을 모르면 멘멘 줄을 쓴다. */
  const apiScoreOf = useCallback(
    (teamId: string, memberId: string, subType?: '멘멘' | '친바' | null) =>
      memberScores.get(memberScoreKey(teamId, memberId, subType ?? '')) ??
      (subType ? undefined : memberScores.get(memberScoreKey(teamId, memberId, '멘멘'))),
    [memberScores],
  );

  // 주차별 상태·비고는 화면에서 만들지 않고 DB의 출결 기록(주차별 세션)에서 그대로 읽는다.
  // 그래서 ADV 출결 입력 탭이나 이 화면에서 바꾼 값이 그대로 보인다.
  const resolveStudyCell = useCallback(
    (
      teamId: string,
      weekNum: number,
      memberId: string,
      typeLabel?: '멘멘' | '친바',
    ): { status: AttendStatus; memo?: string } | undefined => {
      if (!isDbCategory || !attendance) return undefined;
      const team = studyTeams?.find((candidate) => candidate.id === teamId);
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
    [attendance, isDbCategory, studyTeams],
  );

  const toWeekAttendee = (
    attendee: InternalAttendee,
    weekNum: number,
    weekLabel: string,
    idWithWeek: boolean,
  ): InternalAttendee => {
    const cell = resolveStudyCell(attendee.teamId, weekNum, attendee.id);
    return {
      ...attendee,
      id: idWithWeek ? `${attendee.id}_w${weekNum}` : attendee.id,
      originalId: attendee.id,
      weekNum,
      weekLabel,
      status: (cell?.status ?? 'unmarked') as AttendStatus,
      checkedInAt: '-',
      memo: cell?.memo,
    };
  };

  const derivedTeamAttendees: InternalAttendee[] =
    selectedWeek === 0
      ? activeSubmittedWeeks.flatMap((w) =>
          baseAttendees.map((a) => toWeekAttendee(a, w.weekNum, w.label, true)),
        )
      : baseAttendees.map((a) => toWeekAttendee(a, selectedWeek, `${selectedWeek}주차`, false));

  const currentTeamAttendees: InternalAttendee[] = derivedTeamAttendees;

  const filteredAttendees = useMemo(() => {
    let list = currentTeamAttendees.filter((a) => {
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
        const matchMemo = (a.memo || '').toLowerCase().includes(q);
        const matchTrack = trackNameOf(a.track, a.term).toLowerCase().includes(q);
        const matchTeam = (a.teamName || '').toLowerCase().includes(q);
        if (!matchName && !matchMemo && !matchTrack && !matchTeam) {
          return false;
        }
      }
      return true;
    });

    if (sortOption === 'TERM_ASC') {
      list = [...list].sort(
        (a, b) => (a.term || 0) - (b.term || 0) || a.name.localeCompare(b.name, 'ko'),
      );
    } else if (sortOption === 'TERM_DESC') {
      list = [...list].sort(
        (a, b) => (b.term || 0) - (a.term || 0) || a.name.localeCompare(b.name, 'ko'),
      );
    } else if (sortOption === 'NAME_ASC') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    }

    return list;
  }, [currentTeamAttendees, termFilter, attendStatusFilter, attendeeSearch, sortOption]);

  // ADV Overall Matrix Rows calculation & BASE Term (전체 주차) Matrix calculation
  const isMatrixMode =
    (category === 'ADV' && (isAllSelected || selectedWeek === 0)) ||
    (category === 'SESSION' && selectedWeek === 0);

  const distinctMembers = useMemo(() => {
    const map = new Map<string, InternalAttendee>();
    baseAttendees.forEach((a) => {
      const safeId = String(a.id || '');
      const baseId = a.originalId || (safeId.includes('_w') ? safeId.split('_w')[0] : safeId);
      if (!map.has(baseId)) {
        map.set(baseId, { ...a, id: baseId, originalId: baseId });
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

  // 진행된(종료·진행 중) 주차만 직접 출결 선택 가능.
  // BASE는 진행 중(OPEN)인 주차만 고를 수 있고, 지난(CLOSED) 주차는 선택된 상태값으로 확정돼 보이기만 한다.
  const isWeekDirectEditable = useCallback(
    (weekNum: number) => {
      // ADV: 진행 중인 주차가 3주차까지일 때만 이 화면에서 직접 고른다. 지난 주차는 결과만 보이고,
      // 4주차부터는 ADV 출결 입력 탭에서 팀이 작성한 값이 그대로 보인다.
      if (category === 'ADV') {
        return (
          !isArchivedView &&
          weekNum <= ADV_DIRECT_SELECT_LAST_WEEK &&
          weekStatusOf(weeks, weekNum) === 'OPEN'
        );
      }
      // BASE: 지난 주차만 잠기고, 진행 중·아직 오지 않은 주차는 이 화면에서 버튼으로 입력한다.
      if (category === 'SESSION')
        return !isArchivedView && weekStatusOf(weeks, weekNum) !== 'CLOSED';
      return !isArchivedView && usesOneToEightWeeks && isHeldWeek(weeks, weekNum);
    },
    [category, isArchivedView, usesOneToEightWeeks, weeks],
  );

  /** 이 화면에서 제출·수정할 수 있는 주차인가: BASE는 진행 중인 주차, ADV는 진행 중이면서 3주차까지. */
  const isSubmittableWeek = (weekNum: number) => {
    if (isArchivedView || weekNum === 0 || weekStatusOf(weeks, weekNum) !== 'OPEN') return false;
    if (category === 'SESSION') return true;
    return category === 'ADV' && weekNum <= ADV_DIRECT_SELECT_LAST_WEEK;
  };

  /**
   * 제출 버튼(제출했으면 "제출 완료")이 보이는 주차: BASE는 진행 중인 주차, ADV는 3주차까지 모든 주차.
   * ADV의 지난 주차는 입력은 잠겨 있고 제출 여부만 보인다.
   */
  const showsSubmitControl = (weekNum: number) => {
    if (isArchivedView || weekNum === 0) return false;
    if (category === 'ADV') return weekNum <= ADV_DIRECT_SELECT_LAST_WEEK;
    return isSubmittableWeek(weekNum);
  };

  /** DB의 출결 세션에서 그 팀·주차의 제출 여부를 읽는다. */
  const isWeekSubmittedInDb = (teamId: string, weekNum: number) =>
    Boolean(attendance?.[sessionKey(`w${weekNum}`, 'study', teamId)]?.submitted);

  // BASE 단일 팀 표: 지난(CLOSED) 주차가 아니면(진행 중·아직 오지 않은 주차 모두) 이 탭에서 버튼으로 상태·비고를 입력한다.
  // 지난 주차는 선택된 값이 확정돼 보이기만 한다.
  // weekNum이 없으면 지금 선택한 주차를 본다.
  // ADV: 3주차까지 진행 중인 주차만 이 탭에서 입력하고, 제출하면 수정 모드가 아닌 동안 잠긴다.
  const isBaseWeekSelectable = (weekNum?: number, teamId?: string) => {
    if (category !== 'SESSION' && category !== 'ADV') return false;
    // ADV 전체 주차 화면은 주차별 행이 섞여 있어(직접 입력 주차 행만 버튼이 나오는 어색함) 보기 전용이다. 주차를 골라 입력한다.
    if (category === 'ADV' && selectedWeek === 0) return false;
    const week = weekNum ?? selectedWeek;
    if (category === 'ADV' ? !isWeekDirectEditable(week) : weekStatusOf(weeks, week) === 'CLOSED') {
      return false;
    }
    const id = teamId ?? selectedTeam.id;
    return !isWeekSubmittedInDb(id, week) || editingWeekKey === submissionKey(viewCohort, id, week);
  };
  // 전체 주차 화면은 주차별 행이 섞여 있어 열 너비는 선택 가능한 폭으로 유지한다.
  const isBaseStatusColumnWide =
    category === 'SESSION'
      ? selectedWeek === 0 || isBaseWeekSelectable()
      : category === 'ADV' && !isAllSelected && selectedWeek !== 0 && isBaseWeekSelectable();

  // 매트릭스 표 최소 너비 계산 (각 컬럼이 찌그러지지 않도록 합산)
  const matrixTableMinWidth = useMemo(() => {
    let sum =
      (colWidths.matrix_index || 42) +
      (colWidths.matrix_term || 52) +
      (colWidths.matrix_name || 80) +
      (shouldShowMatrixTrack(category, 'ALL') ? colWidths.matrix_track || 72 : 0) +
      (colWidths.matrix_total || 75) +
      (shouldShowConcurrentColumn(category)
        ? (colWidths.matrix_concurrent || 82) + (colWidths.matrix_parallel || 82)
        : 0);

    if (selectedWeek === 0) {
      sum +=
        (colWidths.matrix_absence || 60) +
        (colWidths.matrix_unexcusedAbsence || 68) +
        (colWidths.matrix_late || 68) +
        (category === 'ADV' ? colWidths.matrix_remote || 80 : 0);
    }

    displayedMatrixWeeks.forEach((w) => {
      const isEditable = isWeekDirectEditable(w.weekNum) && selectedWeek !== 0;
      const colKey = `matrix_w_${w.weekNum}`;
      const minColWidth = isEditable ? 556 : 0;
      const defaultColWidth = isEditable ? 564 : 92;
      const effectiveWidth = Math.max(colWidths[colKey] || defaultColWidth, minColWidth);
      sum += effectiveWidth;
    });

    return Math.max(sum, selectedWeek === 0 ? 850 : 550);
  }, [
    category,
    colWidths,
    displayedMatrixWeeks,
    selectedWeek,
    termPeriod,
    savedWeekDateMapping,
    isWeekDirectEditable,
  ]);

  // 단일 팀 표 최소 너비 계산
  const singleTeamTableMinWidth = useMemo(() => {
    const isSingleTeamEditable =
      (category === 'SESSION' &&
        (selectedWeek === 0 || weekStatusOf(weeks, selectedWeek) !== 'CLOSED')) ||
      (category === 'ADV' && isWeekDirectEditable(selectedWeek) && selectedWeek !== 0);
    // 좁은 출결 열도 수정 모드의 드롭다운(76px)이 들어가는 폭이다(보기·수정 모드 너비가 같다).
    const statusMinWidth = isSingleTeamEditable ? 556 : 92;
    const statusDefaultWidth = isSingleTeamEditable ? 564 : 92;
    const statusEffectiveWidth = isSingleTeamEditable
      ? Math.max(colWidths.status || statusDefaultWidth, statusMinWidth)
      : colWidths.status && colWidths.status < 200
        ? Math.max(colWidths.status, statusMinWidth)
        : statusDefaultWidth;

    let sum =
      (colWidths.name || 70) +
      (colWidths.term || 50) +
      statusEffectiveWidth +
      (colWidths.memo || 240);
    if (selectedWeek === 0) {
      sum += colWidths.week || 60;
    }
    if (category !== 'SESSION' && isAllSelected) {
      sum += colWidths.track || 60;
    }
    if (isAllSelected && category !== 'SESSION') {
      sum += colWidths.teamName || 90;
    }
    if (category !== 'SESSION' && !isAllSelected) {
      sum += colWidths.track || 60;
    }
    // 관리 열은 수정 모드가 아니어도 자리를 잡아 둔다(수정을 눌러도 열이 다시 배치되지 않게).
    if (showsManageColumn) {
      sum += 40;
    }
    return Math.max(sum, 690);
  }, [
    category,
    selectedWeek,
    isAllSelected,
    showsManageColumn,
    colWidths,
    termPeriod,
    isWeekDirectEditable,
    weeks,
  ]);

  // 전체 스터디 표 최소 너비 계산 (각 컬럼이 정확히 합산되어 테이블 우측 여백이 남지 않도록)
  const studyAllTableMinWidth = useMemo(() => {
    let sum =
      (colWidths.study_all_index || 42) +
      (colWidths.study_all_term || 55) +
      (colWidths.study_all_track || 65) +
      (colWidths.study_all_name || 80) +
      (colWidths.study_all_score || 70);

    config.teams.forEach((team) => {
      const colKey = `study_all_col_${team.id}`;
      const defaultWidth = 160;
      const minWidth = 0;
      sum += Math.max(colWidths[colKey] || defaultWidth, minWidth);
    });

    return Math.max(sum, 780);
  }, [colWidths, config.teams]);

  // 병행은 그 반기 등록에 병행 부문이 있는 사람이다(member_enrollment.parallel_track).
  const concurrentMemberIds = useMemo(
    () =>
      new Set(
        Object.values(studyMembers ?? {})
          .flat()
          .filter((member) => member.parallelTrack)
          .map((member) => member.id),
      ),
    [studyMembers],
  );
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
        } else if (
          status === 'remote' ||
          (memo?.includes('비대면') ?? false) ||
          (memo?.includes('온라인') ?? false)
        ) {
          remoteCount++;
        }
      });

      // 총점은 점수 API가 계산한 값이다(스터디: 개근·수료·감점 + 팀장 가점, BASE·ADV: 감점 + 무단지각 3회 환산).
      const apiScore = apiScoreOf(member.teamId, member.id);
      const totalScore = apiScore?.totalScore ?? 0;

      return {
        id: member.id,
        name: member.name,
        term: member.term,
        track: member.track,
        teamId: member.teamId || '',
        teamName: member.teamName || '',
        weekData,
        absenceCount,
        unexcusedAbsenceCount,
        lateEarlyLeaveCount,
        remoteCount,
        totalScore,
        // 병행 점수는 총점에 이미 들어 있다(점수 API).
        parallelScore: apiScore?.parallelPoints ?? 0,
        isConcurrent:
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
  ]);

  const filteredMatrixRows = useMemo(() => {
    let rows = matrixRows.filter((row) => {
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

    // 스터디는 서버가 준 구성원 순서를 그대로 둔다(ATT-48).
    if (category !== 'STUDY') {
      if (sortOption === 'TERM_ASC') {
        rows = [...rows].sort(
          (a, b) => (a.term || 0) - (b.term || 0) || a.name.localeCompare(b.name, 'ko'),
        );
      } else if (sortOption === 'TERM_DESC') {
        rows = [...rows].sort(
          (a, b) => (b.term || 0) - (a.term || 0) || a.name.localeCompare(b.name, 'ko'),
        );
      } else if (sortOption === 'NAME_ASC') {
        rows = [...rows].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      }
    }

    if (category === 'SESSION') {
      rows = sortConcurrentMembersLast(rows);
    }

    return rows;
  }, [
    category,
    matrixRows,
    termFilter,
    attendeeSearch,
    attendStatusFilter,
    displayedMatrixWeeks,
    sortOption,
  ]);

  const studyTeamRows = useMemo(() => {
    if (category !== 'STUDY') {
      return [];
    }
    if (isAllSelected) {
      return filteredMatrixRows;
    }
    return filteredMatrixRows.filter((r) => r.teamId === (selectedTeam?.id || ''));
  }, [category, isAllSelected, filteredMatrixRows, selectedTeam]);

  // 개별 회차 표의 이름 열 너비는 고른 팀이 아니라 탭 전체의 이름으로 정한다. 팀을 옮겨도 비율이 그대로다.
  const studyName = useMemo(
    () => nameColumnWidth(category === 'STUDY' ? attendees.map((row) => row.name) : []),
    [attendees, category],
  );
  const studyColView = useMemo(
    () => ({
      isRoundView: selectedWeek !== 0,
      isMentoring: isMentoringStudy,
      nameWidth: studyName.width,
    }),
    [selectedWeek, isMentoringStudy, studyName.width],
  );

  // 각 스터디별 표 최소 너비 계산 (각 컬럼이 정확히 합산되어 테이블 우측 여백이 남지 않도록)
  const studyTeamTableMinWidth = useMemo(() => {
    let sum =
      studyColWidth(studyColView, colWidths, 'study_team_index', 42) +
      studyColWidth(studyColView, colWidths, 'study_team_term', 55) +
      studyColWidth(studyColView, colWidths, 'study_team_name', 80) +
      (isMentoringStudy ? studyColWidth(studyColView, colWidths, 'study_team_type', 72) : 0) +
      (selectedWeek === 0
        ? (colWidths.study_team_attended || 85) +
          (colWidths.study_team_leader || 85) +
          (colWidths.study_team_score || 80)
        : colWidths.study_team_memo || STUDY_REASON_MIN_WIDTH);

    sum +=
      displayedMatrixWeeks.length *
      (selectedWeek === 0 ? STUDY_ROUND_WIDTH : STUDY_SINGLE_ROUND_WIDTH);

    return selectedWeek === 0 ? Math.max(sum, 720) : sum;
  }, [colWidths, displayedMatrixWeeks, isMentoringStudy, selectedWeek, studyColView]);

  const displayedStudyTeamRows = useMemo(() => {
    if (!isMentoringStudy) {
      return studyTeamRows.map((row) => ({
        ...row,
        studyTypeLabel: null as '멘멘' | '친바' | null,
        studyTypeIndex: 0,
        attendedCount: apiScoreOf(row.teamId, row.id)?.attendedCount ?? 0,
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
          totalScore: score?.totalScore ?? 0,
          attendedCount: score?.attendedCount ?? 0,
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
  ]);

  /** 이 화면에서 바꾼 상태·비고를 공용 저장소(DB)에 저장한다. rawId는 멤버ID 또는 "멤버ID:멘멘"/"멤버ID:친바". */
  function reportStudyChange(
    rawId: string,
    weekNum: number,
    change: Partial<AttendanceChange>,
    reason?: string,
  ) {
    if (!isDbCategory || isArchivedView) return;
    const [memberId] = rawId.split(':');
    const teamId = attendees.find((a) => a.id === memberId)?.teamId;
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
    // 비고는 유형(멘멘/친바)과 관계없이 팀원 ID 하나에 저장한다.
    const isMemoOnly = change.memo !== undefined && change.status === undefined;
    onStudyAttendanceChange?.({
      teamId: team.id,
      weekNum,
      memberKey: isMemoOnly ? memberId : rawId,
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
          alert(error instanceof Error ? error.message : '출결을 저장하지 못했습니다.');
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
    // 직접 입력이 막힌 회차(검토 대기 등)도 서버에 보내 409 안내를 그대로 보인다.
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
    const rawId = attendeeId.includes('_w') ? attendeeId.split('_w')[0] : attendeeId;
    const targetWeek = targetWeekNum || (selectedWeek === 0 ? latestWeekNum : selectedWeek);
    reportStudyChange(rawId, targetWeek, { status: newStatus });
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

  /** 고른 회차가 검토 대기면 이 칸의 제출 항목(ATT-44). */
  function pendingItemOf(
    row: { id: string; studyTypeLabel: '멘멘' | '친바' | null },
    weekNum: number,
  ) {
    if (!pendingStudySubmission || weekNum !== pendingStudySubmission.round_no) return undefined;
    const cell = studyCellOf(row, weekNum);
    return cell
      ? pendingStudySubmission.items.find(
          (item) => item.enrollment_id === cell.enrollment_id && item.study_row === cell.study_row,
        )
      : undefined;
  }

  /** 승인하면 상태가 바뀌는 기존 기록 수. 하나라도 있으면 승인에 정정 사유가 필요하다(ATT-46). */
  const changedRecordCountOf = (submission: StudySubmissionDetail) =>
    submission.items.filter(
      (item) => item.existing_record && item.existing_record.status !== item.status,
    ).length;

  /** 승인하면 제출 값으로 바꾸게 되는 직접 입력 기록 수. */
  const directRecordCountOf = (submission: StudySubmissionDetail) =>
    submission.items.filter((item) => item.existing_record?.source === 'DIRECT').length;

  /** 사유 창의 승인. 창에 보인 제출과 version이 달라졌으면 보내지 않고 바뀐 건수를 먼저 보인다. */
  function approveWithReason(shown: StudySubmissionDetail, reason: string) {
    const latest =
      pendingStudySubmission?.submission_id === shown.submission_id
        ? pendingStudySubmission
        : undefined;
    if (latest?.version === shown.version) {
      void approveStudyRound(latest, reason);
      return;
    }
    const notice = '그사이 제출이 바뀌었습니다. 바뀐 내용을 확인한 뒤 다시 승인해 주세요.';
    const changedCount = latest ? changedRecordCountOf(latest) : 0;
    // 더는 검토 대기가 아니거나 바뀌는 기록이 없으면 창을 닫는다. 승인 버튼이 다시 확인한다.
    if (!latest || changedCount === 0) {
      setApprovalReasonFor(null);
      window.alert(
        latest ? notice : '지금은 이 제출을 승인할 수 없습니다. 출결표에서 상태를 확인해 주세요.',
      );
      return;
    }
    setApprovalReasonFor(latest);
    const directCount = directRecordCountOf(latest);
    const directNotice =
      directCount > 0 ? `, 직접 입력한 기록 ${directCount}건을 제출 값으로 바꿉니다` : '';
    window.alert(
      `${notice}\n\n기존 기록 ${changedCount}건이 ${directCount > 0 ? '바뀌고' : '바뀝니다'}${directNotice}.`,
    );
  }

  /**
   * 검토 대기 제출 승인(ATT-46). 기존 기록이 바뀌면 사유 창을 먼저 띄우고,
   * 바뀌지 않는 직접 입력 기록만 있으면 덮어쓸지 묻는다.
   */
  async function approveStudyRound(submission: StudySubmissionDetail, reason?: string) {
    if (isApprovingStudy) return;
    if (reason === undefined && changedRecordCountOf(submission) > 0) {
      setApprovalReasonFor(submission);
      return;
    }
    // ATT-46은 같은 칸에 직접 입력 기록이 하나라도 있으면 overwrite 없이 409다.
    const directCount = directRecordCountOf(submission);
    if (
      reason === undefined &&
      directCount > 0 &&
      !window.confirm(`직접 입력한 기록 ${directCount}건을 제출 값으로 바꿉니다. 승인할까요?`)
    )
      return;
    setIsApprovingStudy(true);
    try {
      await approveStudySubmission(
        submission.submission_id,
        submission.version,
        directCount > 0,
        reason,
      );
      setApprovalReasonFor(null);
    } catch (cause) {
      // 실패하면 사유 창을 닫지 않아 입력한 사유가 남는다(R10-4).
      alert(cause instanceof Error ? cause.message : '출결을 승인하지 못했습니다.');
      if (
        cause instanceof ApiError &&
        cause.status === 409 &&
        !RELOADABLE_APPROVAL_CONFLICTS.has(cause.code)
      )
        setBlockedApprovalId(submission.submission_id);
    } finally {
      setIsApprovingStudy(false);
      reloadStudySheet();
      reloadStudySubmission();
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
      description: `${row.name}${type} ${week.label}를 ${STUDY_STATUS_LABEL[to] ?? ATTEND_STATUS_CFG[to].label}으로 바꿉니다`,
    });
  }

  function handleMemoChange(attendeeId: string, memo: string, targetWeekNum?: number) {
    const targetWeek = targetWeekNum || (selectedWeek === 0 ? latestWeekNum : selectedWeek);
    reportStudyChange(attendeeId, targetWeek, { memo });
  }

  function handleDeleteAttendee(attendeeId: string) {
    const memberId = attendeeId.split('_w')[0];
    const name = attendees.find((a) => a.id === memberId)?.name ?? '이 부원';
    if (!window.confirm(`${name}님을 이 스터디 명단에서 제외할까요?`)) {
      return;
    }
    const teamId = attendees.find((a) => a.id === memberId)?.teamId;
    if (teamId) onRemoveStudyMember?.(teamId, memberId);
  }

  const { defaultModalCols, previewRows, defaultExportFilename } = useMemo(() => {
    const periodLabel = termPeriod === 'VACATION' ? '방학' : '학기';

    if (category === 'STUDY') {
      if (!isAllSelected) {
        const teamNameClean = (selectedTeam?.name || '개별스터디').replace(/[^\w가-힣]/g, '_');
        const cols: ModalColItem[] = [
          {
            id: 'term',
            label: '기수',
            renderCell: (row) => (
              <span className="font-mono text-[#4b4d52] text-sm px-3 whitespace-nowrap">
                {row?.term ?? 28}기
              </span>
            ),
            exportValue: termValue,
          },
          {
            id: 'name',
            label: '이름',
            renderCell: (row) => (
              <span className="font-semibold text-slate-900 text-sm px-4 whitespace-nowrap">
                {row?.name ?? ''}
              </span>
            ),
            exportValue: nameValue,
          },
          ...(isMentoringStudy
            ? [
                {
                  id: 'studyType',
                  label: '유형',
                  renderCell: (row: (typeof displayedStudyTeamRows)[number]) => row.studyTypeLabel,
                  exportValue: studyTypeValue,
                },
              ]
            : []),
          ...displayedMatrixWeeks.map((w) => {
            const rawDate = (savedWeekDateMapping[w.weekNum] || '')?.trim();
            const hasDate = Boolean(rawDate && rawDate !== '-');
            return {
              id: `w_${w.weekNum}`,
              label: hasDate ? `${rawDate} (${w.label})` : w.label,
              renderCell: (row: any) => {
                const cell = row?.weekData ? row.weekData[w.weekNum] : undefined;
                const st: AttendStatus = cell?.status || 'unmarked';
                const code = EXPORT_ATTEND_STATUS_CODE[st] || '-';
                const styleClass = EXPORT_ATTEND_STATUS_STYLE[st] || 'text-slate-500';
                return (
                  <span className={`font-mono text-sm whitespace-nowrap ${styleClass}`}>
                    {code}
                  </span>
                );
              },
              exportValue: (row: AttendanceExportRow) => weekStatusValue(row, w.weekNum),
            };
          }),
          ...(selectedWeek !== 0
            ? [
                {
                  id: 'memo',
                  label: '사유',
                  renderCell: (row: (typeof displayedStudyTeamRows)[number]) =>
                    row.weekData[selectedWeek]?.memo || '-',
                  exportValue: (row: AttendanceExportRow) => memoValue(row, selectedWeek),
                },
              ]
            : [
                {
                  id: 'attendedCount',
                  label: '참여 횟수',
                  renderCell: (row: (typeof displayedStudyTeamRows)[number]) => (
                    <span className="font-mono text-sm text-[#4b4d52] font-normal whitespace-nowrap">
                      {row?.attendedCount ?? 0}회
                    </span>
                  ),
                  exportValue: attendedCountValue,
                },
                {
                  id: 'isLeader',
                  label: '스터디장',
                  renderCell: (row: (typeof displayedStudyTeamRows)[number]) => {
                    const isLeader =
                      apiScoreOf(
                        row.teamId ?? '',
                        (row.id ?? '').split(':')[0],
                        row.studyTypeLabel ?? undefined,
                      )?.isLeader ?? false;
                    return (
                      <span
                        className={`text-sm font-semibold font-mono whitespace-nowrap ${isLeader ? 'text-slate-900' : 'text-slate-500 font-normal'}`}
                      >
                        {isLeader ? '1' : '-'}
                      </span>
                    );
                  },
                  exportValue: (row: AttendanceExportRow) => {
                    const isLeader =
                      apiScoreOf(
                        row.teamId ?? '',
                        (row.id ?? '').split(':')[0],
                        row.studyTypeLabel ?? undefined,
                      )?.isLeader ?? false;
                    return leaderValue(isLeader);
                  },
                },
                {
                  id: 'totalScore',
                  label: '점수',
                  renderCell: (row: (typeof displayedStudyTeamRows)[number]) => {
                    if (!row.hasAllStudyRounds) return null;
                    const score = row?.totalScore ?? 0;
                    return (
                      <span
                        className={`font-semibold font-mono whitespace-nowrap ${
                          score === 0
                            ? 'text-slate-500 font-normal'
                            : score < 0
                              ? 'text-rose-600'
                              : 'text-emerald-700'
                        }`}
                      >
                        {score}
                      </span>
                    );
                  },
                  exportValue: studyScoreValue,
                },
              ]),
        ];
        return {
          defaultModalCols: cols,
          previewRows: displayedStudyTeamRows,
          defaultExportFilename: `BOAZ_스터디_${teamNameClean}_출결_${periodLabel}.csv`,
        };
      } else {
        const cols: ModalColItem[] = [
          {
            id: 'term',
            label: '기수',
            renderCell: (row) => (
              <span className="font-mono text-[#4b4d52] text-sm px-3 whitespace-nowrap">
                {row?.term ?? 28}기
              </span>
            ),
            exportValue: termValue,
          },
          {
            id: 'track',
            label: '부문',
            renderCell: (row) => (
              <span className="text-[#4b4d52] text-sm px-3 whitespace-nowrap">
                {trackNameOf(row?.track, row?.term)}
              </span>
            ),
            exportValue: (row) => trackValue(trackNameOf(row?.track, row?.term)),
          },
          {
            id: 'name',
            label: '이름',
            renderCell: (row) => (
              <span className="font-semibold text-slate-900 text-sm px-4 whitespace-nowrap">
                {row?.name ?? ''}
              </span>
            ),
            exportValue: nameValue,
          },
          ...(config.teams || []).map((team) => ({
            id: `team_${team.id}`,
            label: team.name,
            renderCell: (row: any) => {
              const isMember = row?.teamId === team.id;
              if (!isMember) {
                return <span className="text-slate-500 whitespace-nowrap">-</span>;
              }
              const sc = row?.totalScore ?? 0;
              return (
                <span
                  className={`font-semibold font-mono whitespace-nowrap ${
                    sc === 0
                      ? 'text-slate-500 font-normal'
                      : sc < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                  }`}
                >
                  {sc}
                </span>
              );
            },
            exportValue: (row: AttendanceExportRow) => teamScoreValue(row, team.id),
          })),
          {
            id: 'totalScore',
            label: '총점',
            renderCell: (row) => {
              const score = row?.totalScore ?? 0;
              return (
                <span
                  className={`font-semibold font-mono whitespace-nowrap ${
                    score === 0
                      ? 'text-slate-500 font-normal'
                      : score < 0
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                  }`}
                >
                  {score}
                </span>
              );
            },
            exportValue: (row) => countValue(row, 'totalScore'),
          },
        ];
        return {
          defaultModalCols: cols,
          previewRows: filteredMatrixRows || [],
          defaultExportFilename: `BOAZ_스터디_전체통합_출결_${periodLabel}.csv`,
        };
      }
    } else if (category === 'ADV') {
      const cols: ModalColItem[] = [
        {
          id: 'term',
          label: '기수',
          renderCell: (row) => (
            <span className="font-mono text-[#4b4d52] text-sm px-2 whitespace-nowrap">
              {row?.term ?? 28}기
            </span>
          ),
          exportValue: termValue,
        },
        {
          id: 'name',
          label: '이름',
          renderCell: (row) => (
            <span className="font-semibold text-slate-900 text-sm px-3 whitespace-nowrap">
              {row?.name ?? ''}
            </span>
          ),
          exportValue: nameValue,
        },
        {
          id: 'track',
          label: '부문',
          renderCell: (row) => (
            <span className="text-[#4b4d52] text-sm px-2.5 whitespace-nowrap">
              {trackNameOf(row?.track, row?.term)}
            </span>
          ),
          exportValue: (row) => trackValue(trackNameOf(row?.track, row?.term)),
        },
        ...displayedMatrixWeeks.map((w) => {
          const rawDate = (savedWeekDateMapping[w.weekNum] || '')?.trim();
          const hasDate = Boolean(rawDate && rawDate !== '-');
          return {
            id: `w_${w.weekNum}`,
            label: hasDate ? rawDate : w.label,
            renderCell: (row: any) => {
              const cell = row?.weekData ? row.weekData[w.weekNum] : undefined;
              const st: AttendStatus = cell?.status || 'unmarked';
              const code = EXPORT_ATTEND_STATUS_CODE[st] || '-';
              const styleClass = EXPORT_ATTEND_STATUS_STYLE[st] || 'text-slate-500';
              return (
                <span className={`font-mono text-sm whitespace-nowrap ${styleClass}`}>{code}</span>
              );
            },
            exportValue: (row: AttendanceExportRow) => weekStatusValue(row, w.weekNum),
          };
        }),
        {
          id: 'absence',
          label: '결석',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">{row?.absenceCount ?? 0}</span>
          ),
          exportValue: (row) => countValue(row, 'absenceCount'),
        },
        {
          id: 'unexcusedAbsence',
          label: '무단결석',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">
              {row?.unexcusedAbsenceCount ?? 0}
            </span>
          ),
          exportValue: (row) => countValue(row, 'unexcusedAbsenceCount'),
        },
        {
          id: 'lateEarlyLeave',
          label: '지각조퇴',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">
              {row?.lateEarlyLeaveCount ?? 0}
            </span>
          ),
          exportValue: (row) => countValue(row, 'lateEarlyLeaveCount'),
        },
        {
          id: 'remote',
          label: '비대면 횟수',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">{row?.remoteCount ?? 0}</span>
          ),
          exportValue: (row) => countValue(row, 'remoteCount'),
        },
        {
          id: 'concurrent',
          label: '병행 여부',
          renderCell: (row) => (
            <span
              className={`text-sm font-semibold whitespace-nowrap ${
                row?.isConcurrent ? 'text-indigo-700' : 'text-slate-500'
              }`}
            >
              {row?.isConcurrent ? '병행' : '비병행'}
            </span>
          ),
          exportValue: concurrentValue,
        },
        {
          id: 'parallelScore',
          label: '병행 점수',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">
              {row?.isConcurrent ? (row.parallelScore ?? 0) : '-'}
            </span>
          ),
          exportValue: parallelScoreValue,
        },
        {
          id: 'totalScore',
          label: '총점',
          renderCell: (row) => {
            const score = row?.totalScore ?? 0;
            return (
              <span
                className={`font-semibold font-mono whitespace-nowrap ${
                  score === 0
                    ? 'text-slate-500 font-normal'
                    : score < 0
                      ? 'text-rose-600'
                      : 'text-emerald-700'
                }`}
              >
                {score}
              </span>
            );
          },
          exportValue: (row) => countValue(row, 'totalScore'),
        },
      ];
      return {
        defaultModalCols: cols,
        previewRows: filteredMatrixRows || [],
        defaultExportFilename: `BOAZ_ADV_출결통합집계_${periodLabel}.csv`,
      };
    } else {
      const trackNameClean = (selectedTeam?.name || getTrackLabel('ANALYSIS', viewCohort)).replace(
        /[^\w가-힣]/g,
        '_',
      );
      const cols: ModalColItem[] = [
        {
          id: 'term',
          label: '기수',
          renderCell: (row) => (
            <span className="font-mono text-[#4b4d52] text-sm px-3 whitespace-nowrap">
              {row?.term ?? 28}기
            </span>
          ),
          exportValue: termValue,
        },
        {
          id: 'track',
          label: '부문',
          renderCell: (row) => (
            <span className="px-3 text-sm font-normal whitespace-nowrap text-[#4b4d52]">
              {trackNameOf(row?.track, row?.term) || '-'}
            </span>
          ),
          exportValue: (row) => trackValue(trackNameOf(row?.track, row?.term), BLANK_CELL),
        },
        {
          id: 'name',
          label: '이름',
          renderCell: (row) => (
            <span className="font-semibold text-slate-900 text-sm px-4 whitespace-nowrap">
              {row?.name ?? ''}
            </span>
          ),
          exportValue: nameValue,
        },
        ...displayedMatrixWeeks.map((w) => {
          const rawDate = (savedWeekDateMapping[w.weekNum] || '')?.trim();
          const hasDate = Boolean(rawDate && rawDate !== '-');
          return {
            id: `w_${w.weekNum}`,
            label: hasDate ? rawDate : w.label,
            renderCell: (row: any) => {
              const cell = row?.weekData ? row.weekData[w.weekNum] : undefined;
              const st: AttendStatus = cell?.status || 'unmarked';
              const code = EXPORT_ATTEND_STATUS_CODE[st] || '-';
              const styleClass = EXPORT_ATTEND_STATUS_STYLE[st] || 'text-slate-500';
              return (
                <span className={`font-mono text-sm whitespace-nowrap ${styleClass}`}>{code}</span>
              );
            },
            exportValue: (row: AttendanceExportRow) => weekStatusValue(row, w.weekNum),
          };
        }),
        {
          id: 'absence',
          label: '결석',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">{row?.absenceCount ?? 0}</span>
          ),
          exportValue: (row) => countValue(row, 'absenceCount'),
        },
        {
          id: 'unexcusedAbsence',
          label: '무단결석',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">
              {row?.unexcusedAbsenceCount ?? 0}
            </span>
          ),
          exportValue: (row) => countValue(row, 'unexcusedAbsenceCount'),
        },
        {
          id: 'lateEarlyLeave',
          label: '지각조퇴',
          renderCell: (row) => (
            <span className="font-mono text-sm whitespace-nowrap">
              {row?.lateEarlyLeaveCount ?? 0}
            </span>
          ),
          exportValue: (row) => countValue(row, 'lateEarlyLeaveCount'),
        },
        ...(category === 'SESSION'
          ? [
              {
                id: 'concurrent',
                label: '병행 여부',
                renderCell: (row: { isConcurrent?: boolean }) => (
                  <span
                    className={`text-xs font-bold whitespace-nowrap ${
                      row?.isConcurrent ? 'text-indigo-700' : 'text-slate-500'
                    }`}
                  >
                    {row?.isConcurrent ? '병행' : '비병행'}
                  </span>
                ),
                exportValue: concurrentValue,
              },
              {
                id: 'parallelScore',
                label: '병행 점수',
                renderCell: (row: AttendanceExportRow) => (
                  <span className="font-mono text-sm whitespace-nowrap">
                    {row?.isConcurrent ? (row.parallelScore ?? 0) : '-'}
                  </span>
                ),
                exportValue: parallelScoreValue,
              },
            ]
          : []),
        {
          id: 'totalScore',
          label: '총점',
          renderCell: (row) => {
            const score = row?.totalScore ?? 0;
            return (
              <span
                className={`font-semibold font-mono whitespace-nowrap ${
                  score === 0
                    ? 'text-slate-500 font-normal'
                    : score < 0
                      ? 'text-rose-600'
                      : 'text-emerald-700'
                }`}
              >
                {score}
              </span>
            );
          },
          exportValue: (row) => countValue(row, 'totalScore'),
        },
      ];
      return {
        defaultModalCols: cols,
        previewRows: filteredMatrixRows || [],
        defaultExportFilename: `BOAZ_BASE_${trackNameClean}_출결집계_${periodLabel}.csv`,
      };
    }
  }, [
    category,
    isAllSelected,
    displayedMatrixWeeks,
    savedWeekDateMapping,
    displayedStudyTeamRows,
    selectedWeek,
    apiScoreOf,
    isMentoringStudy,
    filteredMatrixRows,
    selectedTeam,
    termPeriod,
    viewCohort,
    config.teams,
  ]);

  const activeModalCols = useMemo(() => {
    if (!customColOrder) {
      return defaultModalCols;
    }
    const map = new Map(defaultModalCols.map((c) => [c.id, c]));
    const concurrentColumn = map.get('concurrent');
    map.delete('concurrent');
    const ordered: ModalColItem[] = [];
    customColOrder.forEach((id) => {
      if (id === 'concurrent') return;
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
    const csvContent = buildAttendanceCsv(activeModalCols, previewRows);
    downloadCsv(csvContent, defaultExportFilename);
  }

  /** 팀 설정 변경 창을 연다. 팀 이름 칸은 화면 제목을 고친다(ADV는 study_name, 스터디는 team_name). */
  const openTeamSettings = (teamId: string) => {
    const info = (studyTeams ?? []).find((item) => item.id === teamId);
    setTeamSettingsTeamId(teamId);
    setTeamNameDraft((category === 'ADV' ? info?.studyName : info?.teamName) ?? '');
    setSelectionDraft(null);
    setPlannedDraft(null);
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
    }
    return true;
  };

  const [openStudyMenuId, setOpenStudyMenuId] = useState<string | null>(null);
  const studyMenuHoverTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isStudyMenuHoverOpenRef = useRef(false);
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
    if (openStudyMenuId === null) return;
    const closeOnScroll = () => setOpenStudyMenuId(null);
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
              clearTimeout(studyMenuHoverTimerRef.current);
              isStudyMenuHoverOpenRef.current = false;
              event.stopPropagation();
              positionStudyMenu(event.currentTarget);
            }}
            onMouseEnter={(event) => {
              const trigger = event.currentTarget;
              clearTimeout(studyMenuHoverTimerRef.current);
              studyMenuHoverTimerRef.current = setTimeout(() => {
                isStudyMenuHoverOpenRef.current = true;
                positionStudyMenu(trigger);
                setOpenStudyMenuId(team.id);
              }, STUDY_MENU_HOVER_OPEN_MS);
            }}
            onMouseLeave={(event) => {
              clearTimeout(studyMenuHoverTimerRef.current);
              // 메뉴로 옮겨 가는 중이 아니면 바로 닫는다.
              if (!isInStudyMenu(event.relatedTarget)) setOpenStudyMenuId(null);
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
            // 마우스를 올려 연 메뉴는 포커스를 가져가지 않는다. 키보드로 열면 지금처럼 메뉴로 들어간다.
            onOpenAutoFocus={(event) => {
              if (isStudyMenuHoverOpenRef.current) event.preventDefault();
            }}
            onMouseLeave={(event) => {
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
            {onDeleteTeam && (
              <Popover.Close asChild>
                <button
                  type="button"
                  onClick={() => void confirmAndDeleteTeam(team.id)}
                  className="block w-full cursor-pointer rounded-sm px-3 py-2 text-left text-xs text-red-600 hover:bg-red-50"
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

  // 스터디 점수 현황 항목(전체·멘멘 전체·일반 전체). 고르면 오른쪽에 점수 표가 나오고 주차 줄을 숨긴다.
  const renderStudyScoreCard = (view: StudyScoreView) => {
    const isSelected = showStudyScore && studyScoreView === view && isPeekOpen;
    return (
      <button
        type="button"
        onClick={() => {
          setSelectedTeamId('ALL');
          setStudyScoreView(view);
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
            <FadeOverflowText text={STUDY_SCORE_VIEW_TITLES[view]} />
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
  };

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

  /** 표 수정 버튼(연필). 스터디는 개별 회차에서, BASE와 ADV는 전체 주차에서 보인다. */
  const tableEditButton =
    !isAllSelected &&
    !isArchivedView &&
    (category === 'STUDY'
      ? selectedWeek !== 0 && canWriteStudy
      : selectedWeek === 0 && (category === 'SESSION' || category === 'ADV')) &&
    (category === 'STUDY' ? (
      // 스터디 회차 패널은 저장 버튼과 같은 알약 모양(PILL_OUTLINE)에 글자만 둔다.
      <button
        type="button"
        onClick={() => setIsTableEditMode((prev) => !prev)}
        aria-pressed={isTableEditMode}
        className={PILL_OUTLINE}
      >
        {/* 칸을 고를 때마다 바로 저장하므로, 수정 중 이름은 저장을 뜻하지 않게 둔다. */}
        {isTableEditMode ? '수정 종료' : '출결 수정'}
      </button>
    ) : (
      <Tooltip label={isTableEditMode ? '적용' : '전체 수정'}>
        <button
          type="button"
          onClick={() => setIsTableEditMode((prev) => !prev)}
          // 아이콘만 있는 버튼: 평소에는 연필(전체 수정), 수정 중에는 체크(적용).
          // 마우스를 올리면 하는 일이 바로 글자로 뜬다. 두 상태의 크기는 같다.
          aria-pressed={isTableEditMode}
          aria-label={isTableEditMode ? '적용' : '전체 수정'}
          className={`inline-flex size-8 cursor-pointer items-center justify-center rounded-sm transition-colors ${
            isTableEditMode
              ? 'bg-slate-100 text-slate-800 hover:bg-slate-200/70'
              : 'text-slate-400 hover:bg-slate-100 hover:text-slate-800'
          }`}
        >
          {isTableEditMode ? (
            <Check size={15} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Edit3 size={14} aria-hidden="true" />
          )}
        </button>
      </Tooltip>
    ));
  /** 검토 대기 제출은 사진과 표의 제출 값을 보고 이 화면에서 바로 승인한다(ATT-46). */
  const reviewableSubmission =
    pendingStudySubmission?.is_reviewable && canWriteStudy && !isArchivedView
      ? pendingStudySubmission
      : undefined;
  /** 승인 버튼을 누를 수 있는지. 표 아래 안내도 이 값을 따른다. */
  const canApproveStudy =
    reviewableSubmission !== undefined &&
    !isApprovingStudy &&
    blockedApprovalId !== reviewableSubmission.submission_id;
  const approveButton = reviewableSubmission ? (
    <button
      type="button"
      disabled={!canApproveStudy}
      onClick={() => void approveStudyRound(reviewableSubmission)}
      className={PILL_OUTLINE}
    >
      {isApprovingStudy ? '승인 중' : '출결 승인'}
    </button>
  ) : null;
  const studyApproveButton =
    approveButton ||
    // 승인이 끝난 회차는 같은 자리에 누를 수 없는 승인 완료를 둔다.
    (selectedStudyRound?.submission.status === 'CONFIRMED' && (
      <button type="button" disabled className={PILL_OUTLINE}>
        승인 완료
      </button>
    ));
  const csvExportButton = (
    <Tooltip label="CSV 추출">
      <button
        type="button"
        onClick={category === 'SESSION' ? handleExportCsv : handleOpenSettingsModal}
        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800"
        aria-label="CSV 추출"
      >
        <Download size={14} aria-hidden="true" />
      </button>
    </Tooltip>
  );

  // 보여줄 출결 기록이 하나도 없으면 표 없이 안내 글자만 보여 준다.
  const fillAvailableTableHeight =
    (category === 'STUDY' && selectedWeek === 0) || (category === 'ADV' && isAllSelected);

  const isTableEmpty =
    category === 'STUDY'
      ? isAllSelected
        ? filteredMatrixRows.length === 0
        : displayedStudyTeamRows.length === 0
      : isMatrixMode
        ? filteredMatrixRows.length === 0
        : filteredAttendees.length === 0;

  // 확장하면 머리 줄·버튼 줄을 숨기고 표 패널이 화면 위쪽까지 차지한다.
  const isExpanded = isFullScreen && isPeekOpen;
  const createButton = isArchivedView ? null : category === 'ADV' ? (
    <CreateButton
      label="ADV"
      aria-label="ADV 팀 개설"
      onClick={() => setShowCreateAdvModal(true)}
    />
  ) : category === 'SESSION' ? (
    <CreateButton
      label="BASE"
      aria-label="BASE 출결 생성"
      onClick={() => setShowCreateAttendanceModal(true)}
    />
  ) : category === 'STUDY' && canWriteGroups ? (
    <CreateButton
      label="스터디"
      aria-label={`${termPeriod === 'VACATION' ? '방학' : '학기'} 스터디 생성`}
      onClick={openCreateStudyModal}
    />
  ) : null;

  const weekBar = (
    <AttendancePeriodTabs
      unit={category === 'STUDY' ? '회차' : '주차'}
      entries={roundColumns.map((week) => ({
        id: week.id,
        weekNum: week.weekNum,
        label: week.label,
        upcoming: isUpcomingAdvWeek(week.weekNum),
        note: week.isPendingReview ? '검토 대기' : undefined,
      }))}
      selectedWeek={selectedWeek}
      onSelect={handleSelectWeek}
    />
  );

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 space-y-3 w-full">
      {/* ─── 1. Top Header & Global Actions ─── */}
      {!isExpanded && (
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 flex-wrap gap-3 shrink-0">
          <div className="flex items-center gap-3.5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">{config.title}</h2>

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
          <div className="flex items-center gap-2">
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
          const bar = showStudyScore ? (
            <div className="invisible" aria-hidden="true" inert>
              {weekBar}
            </div>
          ) : (
            weekBar
          );
          return createButton ? (
            // 만들기 버튼(BASE·ADV·스터디)은 주차 막대와 같은 줄 오른쪽 끝에 둔다.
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
            {category === 'ADV' && (
              <div
                onClick={() => {
                  setSelectedTeamId('ALL');
                  setIsPeekOpen(true);
                }}
                className={`relative rounded-md border transition-all cursor-pointer p-4 group select-none ${
                  isAllSelected && isPeekOpen
                    ? 'bg-slate-100/80 border-slate-300 shadow-2xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <h4 className="text-sm font-semibold text-slate-900">
                      <FadeOverflowText
                        text={category === 'ADV' ? ADV_SCORE_SUMMARY_TITLE : '전체'}
                      />
                    </h4>
                  </div>

                  <ChevronRight
                    size={16}
                    className={`shrink-0 transition-transform ${
                      isAllSelected && isPeekOpen
                        ? 'text-slate-500 translate-x-0.5'
                        : 'text-slate-300 group-hover:text-slate-500'
                    }`}
                  />
                </div>
              </div>
            )}

            {/* Team Cards List */}
            {category === 'ADV' ? (
              <div className="space-y-4">
                {TRACKS.map((track) => {
                  const trackTeams = config.teams.filter((t) => t.track === track);

                  return (
                    <div key={track} className="space-y-2">
                      <div className="px-1 text-xs font-bold text-slate-500 select-none">
                        {getTrackLabel(track, trackTeams[0]?.cohort ?? viewCohort)} 트랙
                      </div>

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
                            <div key={trackGroup.label} className="space-y-2">
                              <h4 className="px-1 text-xs font-bold text-slate-500 select-none">
                                {trackGroup.label}
                              </h4>
                              {trackGroup.teams.length === 0 ? (
                                <EmptyState variant="group" title="등록된 스터디가 없습니다." />
                              ) : (
                                <div className="space-y-2.5">
                                  {trackGroup.teams.map(renderStudyTeamCard)}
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
              // 확장·축소 때 key가 바뀌어 다시 그려지며, 확장은 가운데에서 커지고 분할은 오른쪽에서 들어온다.
              key={isExpanded ? 'expanded' : 'split'}
              className={`rounded-md border border-slate-200/90 bg-white p-6 lg:p-7 pb-4! flex flex-col gap-4 motion-reduce:animate-none ${
                isExpanded ? 'animate-in zoom-in-95 fade-in duration-200' : ''
              } min-w-0 flex-1 h-full overflow-y-auto overscroll-x-none`}
            >
              <StudyScoreSummary
                view={studyScoreView}
                semester={viewSemester?.semester}
                period={scorePeriod}
                cohort={viewCohort}
                refreshKey={attendance}
                headerAction={
                  <button
                    type="button"
                    onClick={() => setIsFullScreen(!isFullScreen)}
                    className="p-1.5 rounded-sm text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer hidden sm:flex items-center"
                    aria-label={isFullScreen ? '분할 뷰로 축소' : '전체 화면으로 확장'}
                  >
                    {isFullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                  </button>
                }
              />
            </div>
          </Activity>
        )}

        {/* ─── RIGHT PANE: 인원 목록 & 활동 사진 (Side Peek Detail) ─── */}
        {isPeekOpen && !showStudyScore && (
          <div
            // 확장·축소 때 key가 바뀌어 다시 그려지며, 확장은 가운데에서 커지고 분할은 오른쪽에서 들어온다.
            key={isExpanded ? 'expanded' : 'split'}
            className={`rounded-md border border-slate-200/90 bg-white p-6 lg:p-7 space-y-4 animate-in motion-reduce:animate-none ${
              isExpanded ? 'zoom-in-95 fade-in duration-200' : 'slide-in-from-right duration-150'
            } min-w-0 flex-1 h-full overflow-y-auto overscroll-x-none ${fillAvailableTableHeight ? 'flex flex-col [&>*]:shrink-0' : ''}`}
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
                    {pendingStudySubmission?.is_late && (
                      <span className="text-xs text-amber-700">지각 제출</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsFullScreen(!isFullScreen)}
                  className="p-1.5 rounded-sm text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer hidden sm:flex items-center gap-0.5 text-xs font-semibold"
                  title={isFullScreen ? '분할 뷰로 축소' : '전체 화면으로 확장'}
                >
                  {isFullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </div>
            </div>
            {category === 'STUDY' && (studyApproveButton || tableEditButton) && (
              <div className="flex items-center justify-end gap-2">
                {tableEditButton}
                {studyApproveButton}
              </div>
            )}
            {isExpanded && weekBar}
            {studySheetError && (
              <div role="alert" className="px-2 text-sm text-rose-700">
                {studySheetError}{' '}
                <button type="button" onClick={reloadStudySheet} className="underline">
                  다시 불러오기
                </button>
              </div>
            )}

            {/* Photo Section: 원래처럼 사진만 깔끔하게 노출 */}
            {(() => {
              const studyTeamId = selectedTeam.id;
              const currentWeekKey = selectedWeek === 0 ? latestWeekNum : selectedWeek;
              const teamUploadedPhoto =
                category === 'STUDY'
                  ? liveEvidenceUrl(studySubmission?.evidences.photo)
                  : category === 'ADV'
                    ? attendance?.[sessionKey(`w${currentWeekKey}`, 'study', studyTeamId)]?.photoUrl
                    : undefined;
              const currentDisplayPhoto = teamUploadedPhoto || '';

              if (selectedWeek === 0 || isAllSelected || category === 'SESSION') {
                return null;
              }

              if (!currentDisplayPhoto) {
                return (
                  <div className="flex w-full justify-center py-1">
                    <div
                      className={`flex ${category === 'STUDY' ? 'h-56 sm:h-64' : 'h-24'} w-full max-w-[540px] items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50/70 text-sm font-normal text-slate-500`}
                      aria-busy={category === 'STUDY' && studyEvidenceLoading}
                    >
                      {category === 'STUDY' && studyEvidenceLoading
                        ? '사진을 불러오는 중입니다.'
                        : category === 'STUDY' && studySubmissionError
                          ? '사진을 불러오지 못했습니다.'
                          : category === 'STUDY' &&
                              isEvidenceUrlStale(studySubmission?.evidences.photo)
                            ? '사진을 다시 불러오는 중입니다.'
                            : category === 'STUDY' && studySubmission?.evidences.photo?.is_expired
                              ? '보관 기간이 지나 사진을 볼 수 없습니다.'
                              : '등록된 사진이 없습니다.'}
                    </div>
                  </div>
                );
              }

              return (
                <div className="flex justify-center w-full py-1">
                  <div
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
                  </div>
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
              const pdfUrl = liveEvidenceUrl(studySubmission?.evidences.pdf);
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
                            studySubmissionError && !studyEvidenceLoading
                              ? 'PDF를 불러오지 못했습니다.'
                              : studyEvidenceLoading ||
                                  isEvidenceUrlStale(studySubmission?.evidences.pdf)
                                ? 'PDF를 불러오는 중입니다.'
                                : studySubmission?.evidences.pdf?.is_expired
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

            {/* ADV 총점수 집계는 제목 아래에 표를 바로 표시한다. */}
            {!isTableEmpty && !(category === 'ADV' && isAllSelected) && category !== 'STUDY' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5 pb-1 px-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-xs font-bold text-slate-900 tracking-tight whitespace-nowrap">
                      {termPeriod === 'VACATION'
                        ? selectedWeek === 0
                          ? '방학 전체 (1~8주차)'
                          : `방학 ${selectedWeek}주차`
                        : selectedWeek === 0
                          ? '학기 전체 (9~16주차)'
                          : `학기 ${selectedWeek}주차`}{' '}
                      출결 명단
                      {selectedWeek !== 0 && savedWeekDateMapping[selectedWeek] && (
                        <span className="ml-2 font-normal tabular-nums text-slate-500">
                          {savedWeekDateMapping[selectedWeek]}
                        </span>
                      )}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2">
                    {tableEditButton}

                    {/* 주차 제출 버튼: BASE는 진행 중인 주차, ADV는 3주차까지(지난 주차는 제출 완료 표시)의 팀별 화면 */}
                    {!isAllSelected &&
                      showsSubmitControl(selectedWeek) &&
                      (isWeekSubmittedInDb(selectedTeam.id, selectedWeek) ? (
                        <span className="text-xs font-normal text-slate-500 select-none">
                          {editingWeekKey ===
                          submissionKey(viewCohort, selectedTeam.id, selectedWeek)
                            ? '수정 중'
                            : '제출 완료'}
                        </span>
                      ) : (
                        // 제출: 종이비행기 아이콘 버튼(다른 아이콘 버튼처럼 배경 없음, 아이콘은 조금 더 진하게).
                        <Tooltip label={isSubmittingWeek ? '제출 중' : '제출'} align="end">
                          <button
                            type="button"
                            disabled={isSubmittingWeek}
                            onClick={handleSubmitWeek}
                            aria-label={isSubmittingWeek ? '제출 중' : '제출'}
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-wait disabled:opacity-60"
                          >
                            <Send size={14} aria-hidden="true" />
                          </button>
                        </Tooltip>
                      ))}
                  </div>
                </div>
              </>
            )}

            {/* Table Container: 상단 모서리 깨짐 없는 깔끔한 솔리드 라운드 박스 */}
            {isTableEmpty ? (
              <div className="flex min-h-[50vh] flex-col justify-center">
                <EmptyState variant="first" title="등록된 출결 기록이 없습니다." />
              </div>
            ) : (
              <div
                aria-busy={isStudySheetStale}
                inert={isStudySheetStale}
                className={`rounded-md border border-slate-200 bg-white overflow-hidden shadow-2xs transition-opacity ${fillAvailableTableHeight ? 'min-h-56 flex-1' : ''} ${isStudySheetStale ? 'pointer-events-none opacity-50' : ''}`}
              >
                <ScrollTableBox
                  className={`select-none relative ${fillAvailableTableHeight ? 'h-full' : ''}`}
                  reservedPx={
                    fillAvailableTableHeight
                      ? undefined
                      : INTERNAL_TABLE_RESERVED_PX -
                        (isExpanded ? EXPANDED_SAVED_PX - WEEK_BAR_PX : 0)
                  }
                >
                  {category === 'STUDY' ? (
                    isAllSelected ? (
                      /* ─── 전체 스터디 테이블 ─── */
                      /* 컬럼: 기수, 부문, 이름, 각 스터디명 컬럼들 (누적 점수 표시), 총점 */
                      <table
                        className="w-full text-sm table-fixed border-collapse"
                        style={{
                          ...fillStyle,
                          minWidth: hasResized ? '100%' : `${studyAllTableMinWidth}px`,
                        }}
                      >
                        <thead className="bg-slate-100 select-none">
                          <tr className="border-b border-slate-200 divide-x divide-slate-200 text-[#4b4d52] font-semibold text-sm whitespace-nowrap h-12">
                            <th
                              style={{ width: `${colWidths.study_all_index || 42}px` }}
                              className="relative text-center px-1 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">#</div>
                              <ColumnResizeHandle {...resizeHandleProps('study_all_index', '#')} />
                            </th>
                            <th
                              style={{ width: `${colWidths.study_all_term || 55}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">기수</div>
                              <ColumnResizeHandle
                                {...resizeHandleProps('study_all_term', '기수')}
                              />
                            </th>
                            <th
                              style={{ width: `${colWidths.study_all_track || 65}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">부문</div>
                              <ColumnResizeHandle
                                {...resizeHandleProps('study_all_track', '부문')}
                              />
                            </th>
                            <th
                              style={{ width: `${colWidths.study_all_name || 80}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">이름</div>
                              <ColumnResizeHandle
                                {...resizeHandleProps('study_all_name', '이름')}
                              />
                            </th>
                            {config.teams.map((team) => {
                              const colKey = `study_all_col_${team.id}`;
                              const defaultWidth = 160;
                              const minWidth = 0;
                              const effectiveWidth = Math.max(
                                colWidths[colKey] || defaultWidth,
                                minWidth,
                              );

                              return (
                                <th
                                  key={team.id}
                                  style={{ width: `${effectiveWidth}px` }}
                                  className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                                >
                                  <div className="h-5 flex flex-col items-center justify-center px-1">
                                    <FadeOverflowText
                                      text={team.name}
                                      className="font-semibold text-sm"
                                    />
                                  </div>
                                  <ColumnResizeHandle {...resizeHandleProps(colKey, team.name)} />
                                </th>
                              );
                            })}
                            <th
                              style={{ width: `${colWidths.study_all_score || 70}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">총점</div>
                              <ColumnResizeHandle
                                {...resizeHandleProps('study_all_score', '총점')}
                              />
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 font-mono">
                          {filteredMatrixRows.map((row, idx) => (
                            <tr
                              key={row.id}
                              className="hover:bg-slate-50/70 transition-colors divide-x divide-slate-200 h-12"
                            >
                              <td className="relative px-1 py-4 text-center font-normal text-[#4b4d52] text-sm">
                                <div className="h-5 flex items-center justify-center">
                                  {idx + 1}
                                </div>
                              </td>
                              <td className="relative px-1.5 py-4 text-center font-normal text-[#4b4d52] text-sm">
                                <div className="h-5 flex items-center justify-center">
                                  {row.term}기
                                </div>
                              </td>
                              <td className="relative px-2 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans">
                                <div className="h-5 flex items-center justify-center">
                                  {trackNameOf(row.track, row.term)}
                                </div>
                              </td>
                              <td className="relative px-2 py-4 text-center font-semibold text-slate-900 text-sm font-sans">
                                <FadeOverflowText text={row.name} />
                              </td>
                              {config.teams.map((team) => {
                                const isMember = row.teamId === team.id;

                                return (
                                  <td
                                    key={team.id}
                                    className="relative text-center px-1.5 py-1.5 font-mono bg-white"
                                  >
                                    <div className="h-8 flex items-center justify-center">
                                      {isMember ? (
                                        <span
                                          className={`text-sm font-semibold ${
                                            row.totalScore === 0
                                              ? 'text-slate-500 font-normal'
                                              : row.totalScore < 0
                                                ? 'text-rose-600 font-semibold'
                                                : 'text-emerald-700 font-semibold'
                                          }`}
                                        >
                                          {row.totalScore > 0
                                            ? `+${row.totalScore}점`
                                            : `${row.totalScore}점`}
                                        </span>
                                      ) : (
                                        <span className="text-slate-200 font-mono">-</span>
                                      )}
                                    </div>
                                  </td>
                                );
                              })}
                              <td className="relative text-center px-2 py-4 text-sm font-normal text-[#4b4d52] font-mono bg-slate-50/60">
                                <div className="h-5 flex items-center justify-center">
                                  <span
                                    className={`text-sm font-semibold ${
                                      row.totalScore === 0
                                        ? 'text-slate-500 font-normal'
                                        : row.totalScore < 0
                                          ? 'text-rose-600 font-semibold'
                                          : 'text-emerald-700 font-semibold'
                                    }`}
                                  >
                                    {row.totalScore > 0
                                      ? `+${row.totalScore}점`
                                      : `${row.totalScore}점`}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      /* ─── 각 스터디별 테이블 ─── */
                      /* 컬럼: 기수, 이름, 1주차~8주차, 참여 횟수, 스터디장, 점수 */
                      <table
                        className="w-full text-sm table-fixed border-collapse"
                        style={
                          // 개별 회차 표는 사유 열(또는 사유를 끈 뒤의 빈 칸)이 남는 폭을 받으므로 오른쪽 빈 칸 규칙을 쓰지 않는다.
                          selectedWeek !== 0
                            ? { minWidth: `${studyTeamTableMinWidth}px` }
                            : {
                                ...fillStyle,
                                minWidth: hasResized ? '100%' : `${studyTeamTableMinWidth}px`,
                              }
                        }
                      >
                        <thead className="bg-slate-100 select-none">
                          <tr className="border-b border-slate-200 divide-x divide-slate-200 text-[#4b4d52] font-semibold text-sm whitespace-nowrap h-12">
                            <th
                              style={{
                                width: studyColWidth(
                                  studyColView,
                                  colWidths,
                                  'study_team_index',
                                  42,
                                ),
                              }}
                              className="relative text-center px-1 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">#</div>
                              {selectedWeek === 0 && (
                                <ColumnResizeHandle
                                  {...resizeHandleProps('study_team_index', '#')}
                                />
                              )}
                            </th>
                            <th
                              style={{
                                width: studyColWidth(
                                  studyColView,
                                  colWidths,
                                  'study_team_term',
                                  55,
                                ),
                              }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">기수</div>
                              {selectedWeek === 0 && (
                                <ColumnResizeHandle
                                  {...resizeHandleProps('study_team_term', '기수')}
                                />
                              )}
                            </th>
                            <th
                              style={{
                                width: studyColWidth(
                                  studyColView,
                                  colWidths,
                                  'study_team_name',
                                  80,
                                ),
                              }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">이름</div>
                              {(selectedWeek === 0 || studyName.isOver) && (
                                <ColumnResizeHandle
                                  {...resizeHandleProps(
                                    selectedWeek === 0 ? 'study_team_name' : 'study_round_name',
                                    '이름',
                                  )}
                                />
                              )}
                            </th>
                            {isMentoringStudy && (
                              <th
                                style={{
                                  width: studyColWidth(
                                    studyColView,
                                    colWidths,
                                    'study_team_type',
                                    72,
                                  ),
                                }}
                                className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                              >
                                <div className="h-5 flex items-center justify-center">유형</div>
                                {selectedWeek === 0 && (
                                  <ColumnResizeHandle
                                    {...resizeHandleProps('study_team_type', '유형')}
                                  />
                                )}
                              </th>
                            )}
                            {displayedMatrixWeeks.map((w) => {
                              const rawDate = savedWeekDateMapping[w.weekNum]?.trim();
                              const hasDate = Boolean(rawDate && rawDate !== '-');
                              return (
                                <th
                                  key={w.id}
                                  style={{
                                    width:
                                      selectedWeek === 0
                                        ? STUDY_ROUND_WIDTH
                                        : STUDY_SINGLE_ROUND_WIDTH,
                                  }}
                                  className="relative text-center px-1.5 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                                >
                                  <div className="h-9 flex flex-col items-center justify-center">
                                    {hasDate ? (
                                      <>
                                        <div className="font-semibold text-slate-900 text-sm leading-none">
                                          {w.label}
                                        </div>
                                        <div className="font-mono text-xs text-[#73757b] font-normal leading-tight mt-1">
                                          {rawDate}
                                        </div>
                                      </>
                                    ) : (
                                      <div className="font-semibold text-[#4b4d52] text-sm leading-none">
                                        {w.label}
                                      </div>
                                    )}
                                  </div>
                                </th>
                              );
                            })}
                            {selectedWeek !== 0 ? (
                              <>
                                <th
                                  style={{ width: colWidths.study_team_memo }}
                                  className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                                >
                                  <div className="h-5 flex items-center justify-center">사유</div>
                                  <ColumnResizeHandle
                                    {...resizeHandleProps('study_team_memo', '사유')}
                                  />
                                </th>
                                {/* 상자에 남는 폭을 받는 빈 칸. 없으면 사유 열이 화면 끝까지 늘어나 끌 수 없다. */}
                                {colWidths.study_team_memo !== undefined && (
                                  <th aria-hidden="true" className="bg-slate-100 p-0" />
                                )}
                              </>
                            ) : (
                              <>
                                <th
                                  style={{ width: `${colWidths.study_team_attended || 85}px` }}
                                  className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                                >
                                  <div className="h-5 flex items-center justify-center">
                                    참여 횟수
                                  </div>
                                  <ColumnResizeHandle
                                    {...resizeHandleProps('study_team_attended', '참여 횟수')}
                                  />
                                </th>
                                <th
                                  style={{ width: `${colWidths.study_team_leader || 85}px` }}
                                  className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                                >
                                  <div className="h-5 flex items-center justify-center">
                                    스터디장
                                  </div>
                                  <ColumnResizeHandle
                                    {...resizeHandleProps('study_team_leader', '스터디장')}
                                  />
                                </th>
                                <th
                                  style={{ width: `${colWidths.study_team_score || 80}px` }}
                                  className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                                >
                                  <div className="h-5 flex items-center justify-center">점수</div>
                                  <ColumnResizeHandle
                                    {...resizeHandleProps('study_team_score', '점수')}
                                  />
                                </th>{' '}
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 font-mono">
                          {displayedStudyTeamRows.map((row, idx) => {
                            const isLeader =
                              apiScoreOf(
                                row.teamId,
                                row.id.split(':')[0],
                                row.studyTypeLabel ?? undefined,
                              )?.isLeader ?? false;
                            const effectiveScore = row.totalScore;

                            const isFirstTypeRow = !isMentoringStudy || row.studyTypeIndex === 0;
                            const isLastTypeRow = isMentoringStudy && row.studyTypeIndex === 1;

                            return (
                              <tr
                                key={row.id}
                                className={`hover:bg-slate-50/70 transition-colors divide-x divide-slate-200 h-12 ${
                                  isLastTypeRow ? '[&>td]:border-b [&>td]:border-b-slate-200' : ''
                                }`}
                              >
                                {isFirstTypeRow && (
                                  <>
                                    <td
                                      rowSpan={isMentoringStudy ? 2 : 1}
                                      className={`relative px-1 py-4 text-center font-normal text-[#4b4d52] text-sm bg-white ${
                                        isMentoringStudy ? 'border-b border-b-slate-200' : ''
                                      }`}
                                    >
                                      <div className="h-5 flex items-center justify-center">
                                        {isMentoringStudy ? Math.floor(idx / 2) + 1 : idx + 1}
                                      </div>
                                    </td>
                                    <td
                                      rowSpan={isMentoringStudy ? 2 : 1}
                                      className={`relative px-1.5 py-4 text-center font-normal text-[#4b4d52] text-sm bg-white ${
                                        isMentoringStudy ? 'border-b border-b-slate-200' : ''
                                      }`}
                                    >
                                      <div className="h-5 flex items-center justify-center">
                                        {row.term}기
                                      </div>
                                    </td>
                                    <td
                                      rowSpan={isMentoringStudy ? 2 : 1}
                                      className={`relative px-2 py-4 text-center font-semibold text-slate-900 text-sm font-sans bg-white ${
                                        isMentoringStudy ? 'border-b border-b-slate-200' : ''
                                      }`}
                                    >
                                      <FadeOverflowText text={row.name} />
                                    </td>
                                  </>
                                )}
                                {isMentoringStudy && (
                                  <td className="relative px-2 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans">
                                    {row.studyTypeLabel}
                                  </td>
                                )}
                                {displayedMatrixWeeks.map((w) => {
                                  const cell = row.weekData[w.weekNum];
                                  const st = cell?.status || 'unmarked';
                                  const cfg = ATTEND_STATUS_CFG[st] || ATTEND_STATUS_CFG.unmarked;
                                  const rawDate = savedWeekDateMapping[w.weekNum]?.trim();
                                  const hasDate = Boolean(rawDate && rawDate !== '-');
                                  const canEditRound = studySheet?.rounds.find(
                                    (round) => round.round_no === w.weekNum,
                                  )?.can_direct_edit;
                                  // 수정할 때는 판정 결과가 아니라 저장된 기록을 보인다. 기록이 없으면 미기록.
                                  const editValue = studyEditValueOf(
                                    studyCellOf(row, w.weekNum)?.record?.status,
                                  );
                                  const submittedItem = pendingItemOf(row, w.weekNum);

                                  return (
                                    <td
                                      key={w.id}
                                      className="relative text-center px-2.5 py-2 font-sans"
                                    >
                                      <div className="h-[34px] flex items-center justify-center w-full">
                                        {selectedWeek !== 0 && isTableEditMode && canWriteStudy ? (
                                          <StatusSegment
                                            ariaLabel={`${row.name} ${row.studyTypeLabel ?? ''} ${w.label} 출결`}
                                            value={editValue}
                                            options={STUDY_STATUS_OPTIONS}
                                            styles={ATTEND_STATUS_STYLES}
                                            disabled={
                                              !canEditRound ||
                                              isSavingStudyCell ||
                                              isStudyReloadFailed
                                            }
                                            onChange={(next) =>
                                              requestStudyStatus(row, w, editValue, next)
                                            }
                                          />
                                        ) : submittedItem ? (
                                          // 승인 전 제출 값은 흐리게 보이고, 기존 공식 기록이 다르면 아래에 적는다.
                                          <div
                                            title={`${row.name} - ${w.label}: 제출 ${SUBMITTED_STATUS_LABEL[submittedItem.status]}(승인 전)`}
                                            className="flex flex-col items-center leading-tight"
                                          >
                                            <span
                                              className={`text-sm whitespace-nowrap select-none ${
                                                submittedItem.status === 'ABSENT_STUDY'
                                                  ? 'text-rose-400'
                                                  : 'text-slate-400'
                                              }`}
                                            >
                                              {SUBMITTED_STATUS_LABEL[submittedItem.status]}
                                            </span>
                                            {submittedItem.existing_record &&
                                              submittedItem.existing_record.status !==
                                                submittedItem.status && (
                                                <span className="text-[10px] text-slate-500">
                                                  기존{' '}
                                                  {
                                                    SUBMITTED_STATUS_LABEL[
                                                      submittedItem.existing_record.status
                                                    ]
                                                  }
                                                </span>
                                              )}
                                          </div>
                                        ) : (
                                          <div className="relative w-[66px] h-[30px] flex items-center justify-center">
                                            <span
                                              title={`${row.name} - ${w.label}${hasDate ? ` (${rawDate})` : ''}: ${cfg.label}${cell?.memo ? `\n사유: ${cell.memo}` : ''}`}
                                              className={`text-sm whitespace-nowrap select-none font-normal ${
                                                st === 'present'
                                                  ? 'text-[#4b4d52]'
                                                  : st === 'late' || st === 'earlyLeave'
                                                    ? 'text-amber-700'
                                                    : st === 'absent'
                                                      ? 'text-rose-600'
                                                      : st === 'excusedAbsent'
                                                        ? 'text-blue-700'
                                                        : st === 'remote'
                                                          ? 'text-indigo-700'
                                                          : st === 'unexcusedLate'
                                                            ? 'text-orange-700'
                                                            : st === 'unexcusedAbsent'
                                                              ? 'text-red-700'
                                                              : 'text-slate-500'
                                              }`}
                                            >
                                              {cfg.label}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  );
                                })}
                                {selectedWeek !== 0 ? (
                                  <>
                                    <td className="px-3 py-4 text-sm font-sans font-normal text-[#4b4d52] whitespace-pre-wrap break-words">
                                      {row.weekData[selectedWeek]?.memo || (
                                        <span className="block text-center text-slate-200">-</span>
                                      )}
                                    </td>
                                    {colWidths.study_team_memo !== undefined && (
                                      <td aria-hidden="true" className="p-0" />
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <td className="relative px-2 py-4 text-center text-sm font-sans font-normal text-[#4b4d52]">
                                      <div className="h-5 flex items-center justify-center font-mono">
                                        {row.attendedCount}회
                                      </div>
                                    </td>
                                    {isFirstTypeRow && (
                                      <td
                                        rowSpan={isMentoringStudy ? 2 : 1}
                                        className={`relative border-l border-slate-200 px-2 py-4 text-sm font-normal text-[#4b4d52] text-center font-sans bg-white ${
                                          isMentoringStudy ? 'border-b border-b-slate-200' : ''
                                        }`}
                                      >
                                        <div className="h-5 flex items-center justify-center font-mono">
                                          {isLeader ? (
                                            <span className="text-xs font-bold text-slate-900">
                                              O
                                            </span>
                                          ) : (
                                            <span className="text-slate-200">-</span>
                                          )}
                                        </div>
                                      </td>
                                    )}
                                    <td className="relative border-l border-slate-200 text-center px-1.5 py-4 text-sm font-normal text-[#4b4d52] font-mono bg-slate-50/60">
                                      <div className="h-5 flex items-center justify-center">
                                        {row.hasAllStudyRounds && (
                                          <span
                                            className={`text-sm font-semibold ${
                                              effectiveScore === 0
                                                ? 'text-slate-500 font-normal'
                                                : effectiveScore < 0
                                                  ? 'text-rose-600 font-semibold'
                                                  : 'text-emerald-700 font-semibold'
                                            }`}
                                          >
                                            {effectiveScore > 0
                                              ? `+${effectiveScore}점`
                                              : `${effectiveScore}점`}
                                          </span>
                                        )}
                                      </div>
                                    </td>{' '}
                                  </>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )
                  ) : isMatrixMode ? (
                    <table
                      className="w-full text-sm table-fixed border-collapse"
                      style={{
                        ...fillStyle,
                        minWidth: hasResized ? '100%' : `${matrixTableMinWidth}px`,
                      }}
                    >
                      <thead className="bg-slate-100 select-none">
                        <tr className="border-b border-slate-200 divide-x divide-slate-200 text-[#4b4d52] font-semibold text-sm whitespace-nowrap h-12">
                          <th
                            style={{ width: `${colWidths.matrix_index || 42}px` }}
                            className="relative text-center px-1 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                          >
                            <div className="h-5 flex items-center justify-center">#</div>
                            <ColumnResizeHandle {...resizeHandleProps('matrix_index', '#')} />
                          </th>
                          <th
                            style={{ width: `${colWidths.matrix_term || 52}px` }}
                            className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                          >
                            <div className="h-5 flex items-center justify-center">기수</div>
                            <ColumnResizeHandle {...resizeHandleProps('matrix_term', '기수')} />
                          </th>
                          {shouldShowConcurrentColumn(category) && (
                            <th
                              style={{ width: `${colWidths.matrix_track || 72}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">부문</div>
                              <ColumnResizeHandle {...resizeHandleProps('matrix_track', '부문')} />
                            </th>
                          )}
                          <th
                            style={{ width: `${colWidths.matrix_name || 80}px` }}
                            className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                          >
                            <div className="h-5 flex items-center justify-center">이름</div>
                            <ColumnResizeHandle {...resizeHandleProps('matrix_name', '이름')} />
                          </th>
                          {category !== 'SESSION' && shouldShowMatrixTrack(category, 'ALL') && (
                            <th
                              style={{ width: `${colWidths.matrix_track || 72}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">부문</div>
                              <ColumnResizeHandle {...resizeHandleProps('matrix_track', '부문')} />
                            </th>
                          )}
                          {displayedMatrixWeeks.map((w) => {
                            const isEditable =
                              isWeekDirectEditable(w.weekNum) && selectedWeek !== 0;
                            const rawDate = savedWeekDateMapping[w.weekNum]?.trim();
                            const hasDate = Boolean(rawDate && rawDate !== '-');
                            const colKey = `matrix_w_${w.weekNum}`;
                            const minColWidth = isEditable ? 556 : 0;
                            const defaultColWidth = isEditable ? 564 : 92;
                            const effectiveColWidth = Math.max(
                              colWidths[colKey] || defaultColWidth,
                              minColWidth,
                            );
                            return (
                              <th
                                key={w.id}
                                style={{ width: `${effectiveColWidth}px` }}
                                className="relative text-center px-1.5 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                              >
                                <div className="h-9 flex flex-col items-center justify-center">
                                  {hasDate ? (
                                    <>
                                      <div className="font-semibold text-slate-900 text-sm leading-none">
                                        {w.label}
                                      </div>
                                      <div className="font-mono text-xs text-[#73757b] font-normal leading-tight mt-1">
                                        {rawDate}
                                      </div>
                                    </>
                                  ) : (
                                    <div className="font-semibold text-[#4b4d52] text-sm leading-none">
                                      {w.label}
                                    </div>
                                  )}
                                </div>
                                <ColumnResizeHandle {...resizeHandleProps(colKey, w.label)} />
                              </th>
                            );
                          })}
                          {selectedWeek === 0 && (
                            <>
                              <th
                                style={{ width: `${colWidths.matrix_absence || 60}px` }}
                                className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                              >
                                <div className="h-5 flex items-center justify-center">결석</div>
                                <ColumnResizeHandle
                                  {...resizeHandleProps('matrix_absence', '결석')}
                                />
                              </th>
                              <th
                                style={{ width: `${colWidths.matrix_unexcusedAbsence || 68}px` }}
                                className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                              >
                                <div className="h-5 flex items-center justify-center">무단결석</div>
                                <ColumnResizeHandle
                                  {...resizeHandleProps('matrix_unexcusedAbsence', '무단결석')}
                                />
                              </th>
                              <th
                                style={{ width: `${colWidths.matrix_late || 68}px` }}
                                className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                              >
                                <div className="h-5 flex items-center justify-center">지각조퇴</div>
                                <ColumnResizeHandle
                                  {...resizeHandleProps('matrix_late', '지각조퇴')}
                                />
                              </th>
                              {category === 'ADV' && (
                                <th
                                  style={{ width: `${colWidths.matrix_remote || 80}px` }}
                                  className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                                >
                                  <div className="h-5 flex items-center justify-center">
                                    비대면 횟수
                                  </div>
                                  <ColumnResizeHandle
                                    {...resizeHandleProps('matrix_remote', '비대면 횟수')}
                                  />
                                </th>
                              )}
                            </>
                          )}
                          {shouldShowConcurrentColumn(category) && (
                            <th
                              style={{ width: `${colWidths.matrix_concurrent || 82}px` }}
                              className="relative bg-slate-100 px-2 py-4 text-center font-semibold text-[#4b4d52]"
                            >
                              <div className="flex h-5 items-center justify-center">병행 여부</div>
                              <ColumnResizeHandle
                                {...resizeHandleProps('matrix_concurrent', '병행 여부')}
                              />
                            </th>
                          )}
                          {shouldShowConcurrentColumn(category) && (
                            <th
                              style={{ width: `${colWidths.matrix_parallel || 82}px` }}
                              className="relative bg-slate-100 px-2 py-4 text-center font-semibold text-[#4b4d52]"
                            >
                              <div className="flex h-5 items-center justify-center">병행 점수</div>
                              <ColumnResizeHandle
                                {...resizeHandleProps('matrix_parallel', '병행 점수')}
                              />
                            </th>
                          )}
                          <th
                            style={{ width: `${colWidths.matrix_total || 75}px` }}
                            className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                          >
                            <div className="h-5 flex items-center justify-center">
                              {selectedWeek === 0 ? '총점' : '점수'}
                            </div>
                            <ColumnResizeHandle
                              {...resizeHandleProps(
                                'matrix_total',
                                selectedWeek === 0 ? '총점' : '점수',
                              )}
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-mono">
                        {filteredMatrixRows.map((row, idx) => {
                          const availableStatuses: AttendStatus[] = [
                            'present',
                            'late',
                            'earlyLeave',
                            'absent',
                            'excusedAbsent',
                            'unexcusedLate',
                            'unexcusedAbsent',
                            'unmarked',
                          ];

                          const editDropdownStatuses: AttendStatus[] =
                            category === 'SESSION'
                              ? availableStatuses
                              : [
                                  'present',
                                  'late',
                                  'earlyLeave',
                                  'absent',
                                  'excusedAbsent',
                                  'remote',
                                  'unexcusedLate',
                                  'unexcusedAbsent',
                                  'unmarked',
                                ];
                          const editStatusOptions = editDropdownStatuses.map((status) => ({
                            value: status,
                            label: ATTEND_STATUS_CFG[status]?.label || status,
                          }));

                          // 주차를 고르면 그 주차의 점수(점수 API의 주차별 점수)를 보여 준다.
                          const effectiveScore =
                            selectedWeek === 0
                              ? row.totalScore
                              : (apiScoreOf(row.teamId, row.id)?.weeks.find(
                                  (week) => week.weekNum === selectedWeek,
                                )?.points ?? 0);

                          return (
                            <tr
                              key={row.id}
                              className="hover:bg-slate-50/70 transition-colors divide-x divide-slate-200 h-12"
                            >
                              <td className="relative px-1 py-4 text-center font-normal text-[#4b4d52] text-sm">
                                <div className="h-5 flex items-center justify-center">
                                  {idx + 1}
                                </div>
                              </td>
                              <td className="relative px-1.5 py-4 text-center font-normal text-[#4b4d52] text-sm">
                                <div className="h-5 flex items-center justify-center">
                                  {row.term}기
                                </div>
                              </td>
                              {shouldShowConcurrentColumn(category) && (
                                <td className="relative px-1.5 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans">
                                  <div className="h-5 flex items-center justify-center font-normal">
                                    {trackNameOf(row.track, row.term)}
                                  </div>
                                </td>
                              )}
                              <td className="relative px-2 py-4 text-center font-semibold text-slate-900 text-sm font-sans">
                                <FadeOverflowText text={row.name} />
                              </td>
                              {category !== 'SESSION' && shouldShowMatrixTrack(category, 'ALL') && (
                                <td className="relative px-1.5 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans">
                                  <div className="h-5 flex items-center justify-center font-normal">
                                    {trackNameOf(row.track, row.term)}
                                  </div>
                                </td>
                              )}
                              {displayedMatrixWeeks.map((w) => {
                                const isEditableDirect =
                                  isWeekDirectEditable(w.weekNum) && selectedWeek !== 0;
                                const cell = row.weekData[w.weekNum];
                                const st = cell?.status || 'unmarked';
                                const cfg = ATTEND_STATUS_CFG[st] || ATTEND_STATUS_CFG.unmarked;
                                const rawDate = savedWeekDateMapping[w.weekNum]?.trim();
                                const hasDate = Boolean(rawDate && rawDate !== '-');

                                if (isEditableDirect && !isTableEditMode) {
                                  return (
                                    <td key={w.id} className="relative px-2 py-1.5 text-center">
                                      <div className="flex items-center justify-center w-full px-1">
                                        <StatusSegment
                                          ariaLabel="출결 상태"
                                          value={st}
                                          options={availableStatuses.map((value) => ({
                                            value,
                                            label: ATTEND_STATUS_CFG[value].label,
                                          }))}
                                          styles={ATTEND_STATUS_STYLES}
                                          onChange={(next) =>
                                            handleStatusChange(row.id, next, w.weekNum)
                                          }
                                        />
                                      </div>
                                    </td>
                                  );
                                }

                                return (
                                  <td
                                    key={w.id}
                                    className={`relative text-center px-1 py-1.5 font-sans transition-colors ${isTableEditMode ? 'bg-slate-100/50' : ''}`}
                                  >
                                    <div className="h-8 flex items-center justify-center w-full">
                                      {isTableEditMode ? (
                                        // 행사 출결의 기수 드롭다운과 같은 모양의 선택 드롭다운
                                        <div className="w-[76px]">
                                          <SelectDropdown
                                            ariaLabel={`${row.name} ${w.label} 출결`}
                                            value={st}
                                            options={editStatusOptions}
                                            onChange={(next) => {
                                              if (
                                                confirmStatusEdit(
                                                  `${row.name} ${w.label}`,
                                                  st,
                                                  next,
                                                )
                                              ) {
                                                handleStatusChange(row.id, next, w.weekNum);
                                              }
                                            }}
                                            buttonClassName="h-[30px] w-full text-left"
                                          />
                                        </div>
                                      ) : (
                                        <div className="relative w-[66px] h-[30px] flex items-center justify-center">
                                          <span
                                            title={`${row.name} - ${w.label}${hasDate ? ` (${rawDate})` : ''}: ${cfg.label}${cell?.memo ? `\n비고: ${cell.memo}` : ''}`}
                                            className={`text-sm whitespace-nowrap select-none font-semibold ${
                                              st === 'present'
                                                ? 'text-emerald-700'
                                                : st === 'late' || st === 'earlyLeave'
                                                  ? 'text-amber-700'
                                                  : st === 'absent'
                                                    ? 'text-rose-600'
                                                    : st === 'excusedAbsent'
                                                      ? 'text-blue-700'
                                                      : st === 'remote'
                                                        ? 'text-indigo-700'
                                                        : st === 'unexcusedLate'
                                                          ? 'text-orange-700'
                                                          : st === 'unexcusedAbsent'
                                                            ? 'text-red-700'
                                                            : 'text-slate-500 font-normal'
                                            }`}
                                          >
                                            {cfg.label}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                );
                              })}
                              {selectedWeek === 0 && (
                                <>
                                  {/* 결석 카운트 */}
                                  <td className="relative text-center px-1.5 py-4 text-sm font-normal text-[#4b4d52] font-mono bg-pink-50/80">
                                    <div className="h-5 flex items-center justify-center">
                                      {row.absenceCount > 0 ? (
                                        <span className="text-sm font-semibold text-[#4b4d52]">
                                          {row.absenceCount}
                                        </span>
                                      ) : (
                                        <span className="text-slate-500 font-normal">0</span>
                                      )}
                                    </div>
                                  </td>
                                  {/* 무단결석 카운트 */}
                                  <td className="relative text-center px-1.5 py-4 text-sm font-normal text-[#4b4d52] font-mono bg-red-100/70">
                                    <div className="h-5 flex items-center justify-center">
                                      {row.unexcusedAbsenceCount > 0 ? (
                                        <span className="text-sm font-semibold text-[#4b4d52]">
                                          {row.unexcusedAbsenceCount}
                                        </span>
                                      ) : (
                                        <span className="text-slate-500 font-normal">0</span>
                                      )}
                                    </div>
                                  </td>
                                  {/* 지각조퇴 카운트 */}
                                  <td className="relative text-center px-1.5 py-4 text-sm font-normal text-[#4b4d52] font-mono bg-amber-50/80">
                                    <div className="h-5 flex items-center justify-center">
                                      {row.lateEarlyLeaveCount > 0 ? (
                                        <span className="text-sm font-semibold text-[#4b4d52]">
                                          {row.lateEarlyLeaveCount}
                                        </span>
                                      ) : (
                                        <span className="text-slate-500 font-normal">0</span>
                                      )}
                                    </div>
                                  </td>
                                  {/* 비대면 카운트 (ADV 전용) */}
                                  {category === 'ADV' && (
                                    <td className="relative text-center px-1.5 py-4 text-sm font-normal text-[#4b4d52] font-mono bg-indigo-50/80">
                                      <div className="h-5 flex items-center justify-center">
                                        {row.remoteCount > 0 ? (
                                          <span className="text-sm font-semibold text-[#4b4d52]">
                                            {row.remoteCount}
                                          </span>
                                        ) : (
                                          <span className="text-slate-500 font-normal">0</span>
                                        )}
                                      </div>
                                    </td>
                                  )}
                                </>
                              )}
                              {shouldShowConcurrentColumn(category) && (
                                <td className="relative bg-indigo-50/60 px-2 py-4 text-center text-sm font-normal text-[#4b4d52] font-sans">
                                  <div className="flex h-5 items-center justify-center">
                                    <span
                                      className={`text-sm font-semibold ${
                                        row.isConcurrent ? 'text-indigo-700' : 'text-slate-500'
                                      }`}
                                    >
                                      {row.isConcurrent ? '병행' : '비병행'}
                                    </span>
                                  </div>
                                </td>
                              )}
                              {shouldShowConcurrentColumn(category) && (
                                <td className="relative bg-indigo-50/60 px-2 py-4 text-center text-sm font-normal text-[#4b4d52] font-mono">
                                  <div className="flex h-5 items-center justify-center">
                                    {row.isConcurrent
                                      ? `${row.parallelScore > 0 ? '+' : ''}${row.parallelScore}점`
                                      : '-'}
                                  </div>
                                </td>
                              )}
                              {/* 총점/점수 집계 */}
                              <td className="relative text-center px-1.5 py-4 text-sm font-normal text-[#4b4d52] font-mono bg-slate-50/60">
                                <div className="h-5 flex items-center justify-center">
                                  <span
                                    className={`text-sm font-semibold ${
                                      effectiveScore === 0
                                        ? 'text-slate-500 font-normal'
                                        : effectiveScore < 0
                                          ? 'text-rose-600 font-semibold'
                                          : 'text-emerald-700 font-semibold'
                                    }`}
                                  >
                                    {effectiveScore > 0
                                      ? `+${effectiveScore}점`
                                      : `${effectiveScore}점`}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <table
                      className="w-full text-sm table-fixed border-collapse"
                      style={{
                        ...fillStyle,
                        minWidth: hasResized ? '100%' : `${singleTeamTableMinWidth}px`,
                      }}
                    >
                      <thead className="bg-slate-100 select-none">
                        <tr className="border-b border-slate-200 divide-x divide-slate-200 text-[#4b4d52] font-semibold text-sm whitespace-nowrap h-12">
                          {selectedWeek === 0 && (
                            <th
                              style={{ width: `${colWidths.week}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">주차</div>
                              <ColumnResizeHandle {...resizeHandleProps('week', '주차')} />
                            </th>
                          )}
                          {category !== 'SESSION' && isAllSelected && (
                            <th
                              style={{ width: `${colWidths.track}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">부문</div>
                              <ColumnResizeHandle {...resizeHandleProps('track', '부문')} />
                            </th>
                          )}
                          {isAllSelected && category !== 'SESSION' && (
                            <th
                              style={{ width: `${colWidths.teamName}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">소속 팀</div>
                              <ColumnResizeHandle {...resizeHandleProps('teamName', '소속 팀')} />
                            </th>
                          )}
                          <th
                            style={{ width: `${colWidths.name}px` }}
                            className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                          >
                            <div className="h-5 flex items-center justify-center">이름</div>
                            <ColumnResizeHandle {...resizeHandleProps('name', '이름')} />
                          </th>
                          <th
                            style={{ width: `${colWidths.term}px` }}
                            className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                          >
                            <div className="h-5 flex items-center justify-center">기수</div>
                            <ColumnResizeHandle {...resizeHandleProps('term', '기수')} />
                          </th>
                          {category !== 'SESSION' && !isAllSelected && (
                            <th
                              style={{ width: `${colWidths.track}px` }}
                              className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                            >
                              <div className="h-5 flex items-center justify-center">부문</div>
                              <ColumnResizeHandle {...resizeHandleProps('track', '부문')} />
                            </th>
                          )}
                          {(() => {
                            const isSingleTeamEditable = isBaseStatusColumnWide;
                            const statusMinWidth = isSingleTeamEditable ? 556 : 92;
                            const statusDefaultWidth = isSingleTeamEditable ? 564 : 92;
                            const effectiveStatusWidth = isSingleTeamEditable
                              ? Math.max(colWidths.status || statusDefaultWidth, statusMinWidth)
                              : colWidths.status && colWidths.status < 200
                                ? Math.max(colWidths.status, statusMinWidth)
                                : statusDefaultWidth;

                            return (
                              <th
                                style={{
                                  width: `${effectiveStatusWidth}px`,
                                  minWidth: `${statusMinWidth}px`,
                                }}
                                className="relative text-center px-2 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                              >
                                <div className="h-5 flex items-center justify-center">출결</div>
                                <ColumnResizeHandle {...resizeHandleProps('status', '출결')} />
                              </th>
                            );
                          })()}
                          <th
                            style={{ width: `${colWidths.memo || 240}px` }}
                            className="relative text-center px-3 py-4 text-[#4b4d52] font-semibold bg-slate-100"
                          >
                            <div className="h-5 flex items-center justify-center">비고</div>
                            <ColumnResizeHandle {...resizeHandleProps('memo', '비고')} />
                            {!isAllSelected &&
                              selectedWeek !== 0 &&
                              !isArchivedView &&
                              weekStatusOf(weeks, selectedWeek) !== 'UPCOMING' &&
                              (() => {
                                const key = submissionKey(
                                  viewCohort,
                                  selectedTeam.id,
                                  selectedWeek,
                                );
                                const isSubmitted = isWeekSubmittedInDb(
                                  selectedTeam.id,
                                  selectedWeek,
                                );
                                const usesSubmissionEdit =
                                  isSubmittableWeek(selectedWeek) && isSubmitted;

                                if (category !== 'ADV' && !usesSubmissionEdit) {
                                  return null;
                                }

                                const isEditingThisWeek = editingWeekKey === key || isTableEditMode;
                                const completeEdit = () => {
                                  if (editingWeekKey === key) {
                                    void handleSubmitWeek();
                                    return;
                                  }
                                  setIsTableEditMode(false);
                                };
                                const startEdit = () => {
                                  if (usesSubmissionEdit) {
                                    setEditingWeekKey(key);
                                    return;
                                  }
                                  setIsTableEditMode(true);
                                };

                                return (
                                  <button
                                    type="button"
                                    disabled={isSubmittingWeek}
                                    onClick={isEditingThisWeek ? completeEdit : startEdit}
                                    className="absolute right-2 top-1/2 z-10 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm border border-slate-200 bg-slate-100 text-slate-500 transition-[background-color,color,transform] duration-150 hover:bg-slate-200 hover:text-slate-800 active:scale-95 disabled:cursor-wait disabled:opacity-60"
                                    title={
                                      isEditingThisWeek
                                        ? usesSubmissionEdit
                                          ? '수정 완료 (변경 내용을 다시 제출)'
                                          : '수정 완료'
                                        : '이 주차 출결 전체 수정'
                                    }
                                    aria-label={isEditingThisWeek ? '수정 완료' : '출결 전체 수정'}
                                  >
                                    {isEditingThisWeek ? (
                                      <Check size={15} strokeWidth={2} aria-hidden="true" />
                                    ) : (
                                      <Edit3 size={14} aria-hidden="true" />
                                    )}
                                  </button>
                                );
                              })()}
                          </th>
                          {showsManageColumn && (
                            <th
                              style={{ width: '40px' }}
                              className="text-center px-1 py-4 text-[#4b4d52] font-semibold bg-slate-100 w-10"
                            >
                              <div className="h-5 flex items-center justify-center">
                                {isTableEditMode ? '관리' : ''}
                              </div>
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-mono">
                        {filteredAttendees.map((att) => {
                          const availableStatuses: AttendStatus[] = [
                            'present',
                            'late',
                            'earlyLeave',
                            'absent',
                            'excusedAbsent',
                            'unexcusedLate',
                            'unexcusedAbsent',
                            'unmarked',
                          ];

                          const editDropdownStatuses: AttendStatus[] =
                            category === 'ADV'
                              ? [
                                  'present',
                                  'late',
                                  'earlyLeave',
                                  'absent',
                                  'excusedAbsent',
                                  'remote',
                                  'unexcusedLate',
                                  'unexcusedAbsent',
                                  'unmarked',
                                ]
                              : [
                                  'present',
                                  'late',
                                  'earlyLeave',
                                  'absent',
                                  'excusedAbsent',
                                  'unexcusedLate',
                                  'unexcusedAbsent',
                                  'unmarked',
                                ];
                          const editStatusOptions = editDropdownStatuses.map((status) => ({
                            value: status,
                            label: ATTEND_STATUS_CFG[status]?.label || status,
                          }));

                          const isDirectEditable = isBaseWeekSelectable(att.weekNum, att.teamId);

                          return (
                            <tr
                              key={att.id}
                              className="hover:bg-slate-50/70 transition-colors divide-x divide-slate-200 h-12"
                            >
                              {selectedWeek === 0 && (
                                <td className="relative text-center px-2 py-1.5 whitespace-nowrap">
                                  <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                                    {att.weekLabel || `${att.weekNum}주차`}
                                  </span>
                                </td>
                              )}
                              {category !== 'SESSION' && isAllSelected && (
                                <td className="relative px-2 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans whitespace-nowrap">
                                  {trackNameOf(att.track, att.term) || '-'}
                                </td>
                              )}
                              {isAllSelected && category !== 'SESSION' && (
                                <td className="relative px-2 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans whitespace-nowrap">
                                  <FadeOverflowText text={att.teamName || '-'} />
                                </td>
                              )}
                              <td className="relative px-2 py-4 text-center font-semibold text-slate-900 text-sm font-sans">
                                <FadeOverflowText text={att.name} />
                              </td>
                              <td className="relative px-2 py-4 text-center font-normal text-[#4b4d52] text-sm whitespace-nowrap">
                                {att.term}기
                              </td>
                              {category !== 'SESSION' && !isAllSelected && (
                                <td className="relative px-2 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans whitespace-nowrap">
                                  {trackNameOf(att.track, att.term) || '-'}
                                </td>
                              )}

                              {isDirectEditable && !isTableEditMode ? (
                                <td className="relative px-2 py-1.5 text-center">
                                  <div className="flex items-center justify-center w-full px-1">
                                    <StatusSegment
                                      ariaLabel="출결 상태"
                                      value={att.status}
                                      options={availableStatuses.map((value) => ({
                                        value,
                                        label: ATTEND_STATUS_CFG[value].label,
                                      }))}
                                      styles={ATTEND_STATUS_STYLES}
                                      onChange={(next) =>
                                        handleStatusChange(
                                          att.originalId || att.id,
                                          next,
                                          att.weekNum,
                                        )
                                      }
                                    />
                                  </div>
                                </td>
                              ) : isTableEditMode ? (
                                <td className="relative px-2 py-1.5 text-center whitespace-nowrap bg-slate-100/50">
                                  <div className="flex items-center justify-center w-full">
                                    {/* 행사 출결의 기수 드롭다운과 같은 모양의 선택 드롭다운 */}
                                    <div className="w-[76px]">
                                      <SelectDropdown
                                        ariaLabel={`${att.name} 출결`}
                                        value={att.status || 'unmarked'}
                                        options={editStatusOptions}
                                        onChange={(next) => {
                                          const weekLabel =
                                            weekList.find((week) => week.weekNum === att.weekNum)
                                              ?.label ?? '';
                                          if (
                                            confirmStatusEdit(
                                              `${att.name} ${weekLabel}`.trim(),
                                              att.status || 'unmarked',
                                              next,
                                            )
                                          ) {
                                            handleStatusChange(
                                              att.originalId || att.id,
                                              next,
                                              att.weekNum,
                                            );
                                          }
                                        }}
                                        buttonClassName="h-[30px] w-full text-left"
                                      />
                                    </div>
                                  </div>
                                </td>
                              ) : (
                                <td className="relative px-2 py-1.5 text-center whitespace-nowrap">
                                  <div className="flex items-center justify-center w-full">
                                    <div className="relative w-[70px] h-[30px] flex items-center justify-center">
                                      <span
                                        className={`text-sm font-semibold font-sans ${
                                          att.status === 'present'
                                            ? 'text-emerald-700 font-semibold'
                                            : att.status === 'late' || att.status === 'earlyLeave'
                                              ? 'text-amber-700 font-semibold'
                                              : att.status === 'absent'
                                                ? 'text-rose-700 font-semibold'
                                                : att.status === 'excusedAbsent'
                                                  ? 'text-blue-700 font-semibold'
                                                  : att.status === 'remote'
                                                    ? 'text-indigo-700 font-semibold'
                                                    : att.status === 'unexcusedLate'
                                                      ? 'text-orange-700 font-semibold'
                                                      : att.status === 'unexcusedAbsent'
                                                        ? 'text-red-700 font-semibold'
                                                        : 'text-slate-500 font-normal font-mono'
                                        }`}
                                      >
                                        {att.status === 'unmarked'
                                          ? ATTEND_STATUS_CFG.unmarked.label
                                          : ATTEND_STATUS_CFG[att.status]?.label || att.status}
                                      </span>
                                    </div>
                                  </div>
                                </td>
                              )}

                              {category !== 'ADV' &&
                              isBaseWeekSelectable(att.weekNum, att.teamId) ? (
                                <td className="relative px-3 py-2 text-center">
                                  <div className="h-8 flex items-center justify-center">
                                    <input
                                      type="text"
                                      value={att.memo || ''}
                                      onChange={(e) =>
                                        handleMemoChange(
                                          att.originalId || att.id,
                                          e.target.value,
                                          att.weekNum,
                                        )
                                      }
                                      placeholder="—"
                                      className="w-full h-8 text-center px-3 text-xs font-sans text-slate-700 placeholder:text-slate-500 placeholder:font-mono rounded-sm bg-white border border-slate-200 hover:border-slate-300 outline-none transition-all shadow-2xs"
                                    />
                                  </div>
                                </td>
                              ) : (
                                <td className="relative px-3 py-4 text-center font-normal text-[#4b4d52] text-sm font-sans">
                                  <div className="h-5 flex items-center justify-center">
                                    {att.memo ? (
                                      // 줄어들 수 있어야(min-w-0) 긴 비고의 끝이 흐려진다.
                                      <span className="min-w-0">
                                        <FadeOverflowText text={att.memo} />
                                      </span>
                                    ) : (
                                      <span className="text-slate-500 font-mono">-</span>
                                    )}
                                  </div>
                                </td>
                              )}
                              {showsManageColumn && (
                                <td className="px-2 py-1.5 text-center">
                                  {isTableEditMode && (
                                    <button
                                      onClick={() => handleDeleteAttendee(att.id)}
                                      className="p-1 text-slate-400 hover:text-slate-800 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                                      title="명단에서 삭제"
                                    >
                                      <TrashIcon size={12} />
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </ScrollTableBox>
              </div>
            )}
            {category === 'STUDY' && selectedStudyRound?.submission.status === 'PENDING' && (
              <p role="status" className="px-0.5 pt-2 text-sm text-slate-600">
                검토 대기 중인 제출입니다.
                {canApproveStudy
                  ? ' 흐린 출결은 제출 값이며, 사진과 함께 확인한 뒤 출결 승인을 눌러 주세요.'
                  : pendingStudySubmission && ' 흐린 출결은 제출 값입니다.'}
              </p>
            )}
          </div>
        )}
      </div>

      {toastNode}

      {/* ─── Modal: BASE 출결 생성 (트랙 선택 → DB 회원 선택) ─── */}
      {showCreateAttendanceModal && category === 'SESSION' && (
        <BaseAttendanceCreateModal
          titleLabel="출결 생성"
          submitLabel="출결 생성"
          cohort={currentCohort}
          cohortLabel={cohortLabelOf(cohortLabels, currentCohort)}
          tracks={tracks}
          weekNums={weekList.map((week) => week.weekNum)}
          onClose={() => setShowCreateAttendanceModal(false)}
          onCreate={handleCreateBaseAttendance}
        />
      )}

      {/* ─── Modal: ADV 팀 개설 (부문 → 팀원 선택 + 주차별 날짜) ─── */}
      {showCreateAdvModal && category === 'ADV' && (
        <BaseAttendanceCreateModal
          titleLabel="ADV 팀 개설"
          submitLabel="팀 개설"
          cohort={currentCohort}
          cohortLabel={cohortLabelOf(cohortLabels, currentCohort)}
          tracks={tracks}
          weekNums={weekList.map((week) => week.weekNum)}
          withTeamName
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
          isSaving={isSavingStudyCell}
          onCancel={() => {
            if (!isSavingStudyCell) setPendingStudyChange(null);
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
          description={`기존 기록 ${changedRecordCountOf(approvalReasonFor)}건이 바뀝니다`}
          isSaving={isApprovingStudy}
          saveLabel="승인"
          onCancel={() => {
            if (!isApprovingStudy) setApprovalReasonFor(null);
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
          <div className="grid gap-5 text-xs lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:gap-6">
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

              <div>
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
        <div
          onClick={() => setZoomPhoto(null)}
          className="fixed inset-0 bg-slate-950/80 z-50 flex items-center justify-center p-4 backdrop-blur-sm cursor-zoom-out"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-slate-900 rounded-lg overflow-hidden shadow-2xl border border-white/10 p-2"
          >
            <button
              onClick={() => setZoomPhoto(null)}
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
        </div>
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
                {onDeleteTeam && teamSettingsTeamId !== null && (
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
                {groupSettings.message ? (
                  <p role="alert" className="text-xs text-red-600">
                    {groupSettings.message}
                  </p>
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
                onClick={() => {
                  setSelectionDraft(null);
                  setTeamNameDraft(settingsDetail?.name ?? teamSettingsSavedName);
                  setPlannedDraft(null);
                }}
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
          <div className="grid gap-5 text-xs lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:gap-6">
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
                      value={teamNameDraft}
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
                onChange={setSelectionDraft}
                canClearAll={false}
              />
            </div>
            <div className="min-w-0 space-y-3 lg:border-l lg:border-slate-200 lg:pl-6">
              <StudyMemberPicker
                label={isGroupSettings ? undefined : '팀원'}
                savedMemberIds={savedIds}
                value={settingsSelection}
                onChange={setSelectionDraft}
                trackOptions={tracks}
                candidates={isGroupSettings ? rosterCandidates : users}
                hasLoadError={isGroupSettings && seasonRosterError !== null}
              />
            </div>
          </div>
        </Dialog>
      )}

      {showSettingsModal && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div
            className={`w-full max-w-6xl max-h-[92vh] flex flex-col rounded-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150 ${MODAL_SURFACE}`}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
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
                    onClick={() => {
                      setCustomColOrder(null);
                      setExportColumns(DEFAULT_EXPORT_COLUMNS);
                    }}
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
                          <th className="w-10 text-center py-4 px-1 text-sm text-[#4b4d52] font-mono font-semibold bg-slate-100">
                            #
                          </th>
                          {activeModalCols.map((col, idx) => {
                            const isBeingDragged = draggedColIdx === idx;
                            const isDropLeft =
                              dropTarget?.index === idx && dropTarget?.position === 'left';
                            const isDropRight =
                              dropTarget?.index === idx && dropTarget?.position === 'right';

                            const headerBg =
                              col.id === 'absence'
                                ? 'bg-pink-100/90 text-[#4b4d52]'
                                : col.id === 'unexcusedAbsence'
                                  ? 'bg-red-200/90 text-[#4b4d52]'
                                  : col.id === 'lateEarlyLeave'
                                    ? 'bg-amber-100 text-[#4b4d52]'
                                    : col.id === 'remote'
                                      ? 'bg-indigo-100 text-[#4b4d52]'
                                      : col.id === 'totalScore'
                                        ? 'bg-slate-100 text-[#4b4d52]'
                                        : 'bg-slate-100 text-[#4b4d52]';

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
                      <tbody className="divide-y divide-slate-200 font-sans text-sm text-[#4b4d52]">
                        {previewRows.slice(0, 5).map((row: any, rIdx: number) => (
                          <tr
                            key={row.id || rIdx}
                            className="h-12 hover:bg-slate-50/70 transition-colors divide-x divide-slate-200"
                          >
                            <td className="text-center text-[#4b4d52] font-mono text-sm font-normal px-1 py-4">
                              {rIdx + 1}
                            </td>
                            {activeModalCols.map((col) => (
                              <td
                                key={col.id}
                                className={`text-center px-2.5 py-4 whitespace-nowrap ${col.id === 'totalScore' ? 'bg-slate-50/50 font-semibold' : ''}`}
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
        </div>
      )}

      {pdfPreview && (
        <PdfPreviewModal
          url={pdfPreview.url}
          name={pdfPreview.name}
          onClose={() => setPdfPreview(null)}
        />
      )}
    </div>
  );
}
