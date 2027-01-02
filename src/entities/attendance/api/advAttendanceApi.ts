import type { StudySubmissionEvidence } from '@/entities/attendance/api/studySubmissionReviewApi';
import type { PeriodTypeValue, SeasonStatusValue } from '@/entities/cohort/model/seasonDto';
import type { Track } from '@/entities/track/model/track';
import { api, withQuery } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';
import type { components } from '@/shared/api/schema';

// schema.d.ts의 Week, Team, Member 같은 안쪽 타입은 이름이 같은 다른 API의 것과 합쳐져 있다.
// 그래서 맨 바깥 필드만 schema.d.ts에서 가져오고, 안쪽은 백엔드 응답 코드에서 확인해 적는다.
type Schemas = components['schemas'];

/** ADV 출결 상태. 스터디에서만 쓰는 ABSENT_STUDY를 뺀다. */
export type AdvStatus = Exclude<NonNullable<Schemas['Record']['status']>, 'ABSENT_STUDY'>;
export type AdvSubmissionStatus = NonNullable<Schemas['SubmissionDetailResponse']['status']>;
export type AdvEditBlockedReason =
  'SEASON_ARCHIVED' | 'SEASON_NOT_ACTIVE' | 'ADV_TRACK_ENTRY_WEEK' | 'SUBMISSION_PENDING';
/** 부문 출석부(ATT-85)의 입력을 막는 이유. */
export type AdvTrackEditBlockedReason =
  'SEASON_ARCHIVED' | 'SEASON_NOT_ACTIVE' | 'ADV_TEAM_ENTRY_WEEK';

export interface AdvRecord {
  record_id: number;
  status: AdvStatus;
  source: 'DIRECT' | 'SUBMISSION';
  version: number;
}

/** 팀원. 출석부(ATT-41)와 팀장 입력(ATT-68)이 같이 쓴다. */
export interface AdvMember {
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
  is_on_leave: boolean;
  /** 이 팀의 부문을 병행하다 그만둔 날 */
  parallel_quit_on: string | null;
}

export interface AdvSummary {
  total_count: number;
  recorded_count: number;
  unrecorded_count: number;
  /** 상태별 인원 */
  status_counts: { status: AdvStatus; count: number }[];
}

export interface AdvSheetMember extends AdvMember {
  record: AdvRecord | null;
  /**
   * 가장 최근 정정 사유.
   * shortcut: 백엔드 응답에 없어 임시 API만 준다. 백엔드 응답에 추가되면 지운다. 그전에 실서버를 연결하면 정정한 칸도 '정정 이력 없음'으로 보인다.
   */
  reason?: string | null;
  /** 기록이 있으면 그 상태, 마감 뒤 미제출이면 UNEXCUSED_ABSENCE */
  effective_status: AdvStatus | null;
  is_missing_submission: boolean;
}

export interface AdvSheetTeam {
  group_id: number;
  name: string;
  track: Track;
  /** ADV 활동 주차 번호. 휴강이거나 시작 전이면 null */
  activity_week_no: number | null;
  session: { session_id: number | null; held_on: null };
  /** 그 주차 제출. 내지 않았으면 모두 null */
  submission: {
    submission_id: number | null;
    status: AdvSubmissionStatus | null;
    version: number | null;
    submitted_at: string | null;
  };
  can_direct_edit: boolean;
  direct_edit_blocked_reason: AdvEditBlockedReason | null;
  is_team_remote: boolean;
  /** 반기 처음부터 이 주차까지 팀 비대면 횟수 */
  team_remote_count: number;
  summary: AdvSummary & { missing_submission_count: number };
  members: AdvSheetMember[];
}

type SeasonRef = { season_id: number; status: SeasonStatusValue };

/** ATT-41 주차 하나 응답. */
export interface AdvWeekSheet extends Required<
  Pick<Schemas['AdvWeekSheetResponse'], 'entry_mode'>
> {
  season: SeasonRef;
  week: {
    week_id: number;
    week_no: number;
    period_type: PeriodTypeValue;
    period_week_no: number;
    start_date: string;
    end_date: string;
    is_void: boolean;
    is_current: boolean;
    is_closed: boolean;
  };
  /** 팀장 입력을 시작하는 ADV 활동 주차 번호와 그 공통 주차 */
  adv_leader_entry_from_week_no: number | null;
  adv_leader_entry_from_week: { week_id: number; week_no: number } | null;
  allowed_statuses: AdvStatus[];
  teams: AdvSheetTeam[];
}

/** ATT-41 전체 주차 응답. 팀이 둘인 회원은 행도 둘이다. */
export interface AdvDashboard {
  season: SeasonRef;
  allowed_statuses: AdvStatus[];
  weeks: {
    week_id: number;
    week_no: number;
    activity_week_no: number | null;
    period_type: PeriodTypeValue;
    period_week_no: number;
    start_date: string;
    end_date: string;
    is_void: boolean;
    is_closed: boolean;
    is_future: boolean;
  }[];
  rows: (AdvMember & {
    group_id: number;
    group_name: string;
    track: Track;
    cells: {
      week_id: number;
      status: AdvStatus | null;
      effective_status: AdvStatus | null;
      is_missing_submission: boolean;
      submission_status: AdvSubmissionStatus | null;
    }[];
  })[];
}

/** ATT-42 요청. */
export interface SaveAdvRecordsRequest extends Pick<
  Schemas['AdvRecordsRequest'],
  'week_id' | 'group_id'
> {
  cells: {
    enrollment_id: number;
    /** 저장할 출결 상태. null이면 기록을 지운다. */
    status: AdvStatus | null;
    /** 정정 사유. 이미 있는 기록을 바꿀 때 필수다. */
    reason?: string;
    /** 조회한 기록의 id와 버전 */
    record_id: number | null;
    version: number | null;
  }[];
}

export interface AdvRecordResult {
  enrollment_id: number;
  result: NonNullable<Schemas['Result']['result']>;
  error_code: 'INVALID_INPUT_VALUE' | 'OPTIMISTIC_LOCK_CONFLICT' | null;
  record: AdvRecord | null;
}

/** ATT-42 응답. */
export interface SaveAdvRecordsResponse extends Required<
  Pick<Schemas['AdvRecordsResponse'], 'is_team_remote'>
> {
  session: { session_id: number; held_on: null };
  summary: AdvSummary;
  results: AdvRecordResult[];
}

/** ATT-85 응답의 한 줄. 팀이 없는 회원도 있다. */
export interface AdvTrackSheetRow extends AdvMember {
  is_parallel: boolean;
  /** 이 부문의 ADV 팀 */
  group_id: number | null;
  group_name: string | null;
  /** 주차별 칸. weeks와 순서와 개수가 같다. */
  cells: {
    week_id: number;
    record: AdvRecord | null;
    effective_status: AdvStatus | null;
    is_missing_submission: boolean;
    submission_status: AdvSubmissionStatus | null;
  }[];
}

/** ATT-85 응답. */
export interface AdvTrackSheet {
  season: SeasonRef;
  track: Track;
  allowed_statuses: AdvStatus[];
  weeks: {
    week_id: number;
    week_no: number;
    activity_week_no: number | null;
    period_type: PeriodTypeValue;
    period_week_no: number;
    start_date: string;
    end_date: string;
    is_void: boolean;
    is_current: boolean;
    is_closed: boolean;
    entry_mode: AdvWeekSheet['entry_mode'];
    can_edit: boolean;
    edit_blocked_reason: AdvTrackEditBlockedReason | null;
    summary: AdvSummary;
  }[];
  rows: AdvTrackSheetRow[];
}

/** ATT-86 요청. 칸은 ATT-42와 같다. */
export interface SaveAdvTrackRecordsRequest
  extends Pick<Schemas['AdvTrackRecordsRequest'], 'week_id'>, Pick<SaveAdvRecordsRequest, 'cells'> {
  track: Track;
}

/** ATT-86 응답. */
export type SaveAdvTrackRecordsResponse = Pick<SaveAdvRecordsResponse, 'summary' | 'results'>;

type Account = { admin_id: number; name: string };

/** ATT-44 응답(ADV 제출). */
export interface AdvSubmissionDetail extends Required<
  Pick<
    Schemas['SubmissionDetailResponse'],
    | 'submission_id'
    | 'status'
    | 'version'
    | 'is_reviewable'
    | 'submitted_at'
    | 'is_late'
    | 'direct_conflict_count'
  >
> {
  group: { group_id: number; name: string; group_type: 'ADV_TEAM'; study_kind: null };
  week: {
    week_id: number;
    week_no: number;
    activity_week_no: number | null;
    start_date: string;
    end_date: string;
  };
  round_no: null;
  held_on: null;
  submitted_by: Account | null;
  reviewed_by: Account | null;
  reviewed_at: string | null;
  items: {
    item_id: number;
    slot_key: 'ADV';
    study_row: null;
    enrollment_id: number;
    member_id: number;
    name: string;
    name_suffix: string | null;
    status: AdvStatus;
    existing_record: AdvRecord | null;
    /** 직접 입력한 기록이 있고 상태가 다른지 */
    has_direct_conflict: boolean;
  }[];
  /** ADV는 PDF를 받지 않아 pdf는 항상 null이다. */
  evidences: { photo: StudySubmissionEvidence | null; pdf: null };
}

const BASE = '/api/v1/admin/attendance';

/** 주차 하나의 팀별 ADV 출석부를 조회한다(ATT-41). */
export async function fetchAdvWeekSheet(weekId: number): Promise<AdvWeekSheet> {
  return responseData(await api.get(withQuery(`${BASE}/adv/sheet`, { week_id: weekId })));
}

/** 반기 전체 주차의 ADV 출결을 조회한다(ATT-41). */
export async function fetchAdvDashboard(seasonId: number): Promise<AdvDashboard> {
  return responseData(await api.get(withQuery(`${BASE}/adv/sheet`, { season_id: seasonId })));
}

/** ADV 출결을 저장한다(ATT-42). 칸별 결과는 results에 있다. */
export async function saveAdvRecords(
  request: SaveAdvRecordsRequest,
): Promise<SaveAdvRecordsResponse> {
  return responseData(await api.put(`${BASE}/adv/records`, request), 'write');
}

/** 부문 하나의 ADV 출석부를 반기 전체 주차로 조회한다(ATT-85). */
export async function fetchAdvTrackSheet(track: Track, seasonId: number): Promise<AdvTrackSheet> {
  return responseData(
    await api.get(withQuery(`${BASE}/adv/track-sheet`, { track, season_id: seasonId })),
  );
}

/** ADV 부문 출결을 저장한다(ATT-86). 팀장 입력이 시작되기 전 주차만 받는다. 칸별 결과는 results에 있다. */
export async function saveAdvTrackRecords(
  request: SaveAdvTrackRecordsRequest,
): Promise<SaveAdvTrackRecordsResponse> {
  return responseData(await api.put(`${BASE}/adv/track-records`, request), 'write');
}

/** ADV 제출 상세(ATT-44). 승인과 증빙 주소는 studySubmissionReviewApi.ts의 함수를 같이 쓴다. */
export async function fetchAdvSubmissionDetail(submissionId: number): Promise<AdvSubmissionDetail> {
  return responseData(await api.get(`${BASE}/submissions/${submissionId}`));
}
