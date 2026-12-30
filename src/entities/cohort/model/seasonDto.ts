/**
 * 반기 관리 API(백엔드 /api/v1/admin/attendance)의 요청·응답 형태. 백엔드 명세 그대로 snake_case다.
 * 화면은 이 타입을 직접 쓰지 않고 api/seasonApi.ts가 바꾼 모델(model/season.ts)을 쓴다.
 * ATT-01~05, 08~11, 82, 83은 확정, ATT-12, 18, 19, 21, 22는 협의 중인 명세다(2026-11-20).
 */

import type { ParallelQuitType } from '@/entities/score-rule/model/parallelScore';
import type { Track } from '@/entities/track/model/track';

/** 성공 응답. 실패는 { status, data: null, error_code, message }다. */
export interface ApiEnvelope<T> {
  status: number;
  data: T;
}

export type SeasonStatusValue = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type HalfValue = 'H1' | 'H2';
export type PeriodTypeValue = 'VACATION' | 'SEMESTER';
export type SeasonRoleValue = 'BASE' | 'ADV' | 'COMPLETED';
export type MemberStatusValue = 'ACTIVE' | 'COMPLETED' | 'NOT_COMPLETED' | 'WITHDRAWN' | 'EXPELLED';

/** ATT-01 목록의 한 줄. */
export interface SeasonListItem {
  id: number;
  name: string;
  year: number;
  half: HalfValue;
  status: SeasonStatusValue;
  base_term: number;
  adv_term: number;
  start_date: string;
  end_date: string;
  is_editable: boolean;
}

interface WeekRef {
  week_id: number;
  week_no: number;
}

export interface FirstWeeks {
  base: WeekRef;
  adv: WeekRef;
  vacation_study: WeekRef;
  semester_study: WeekRef;
}

export interface AdvLeaderEntryWeek extends WeekRef {
  start_date: string;
  end_date: string;
}

export type DayOfWeekValue =
  'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

/** BASE 트랙별 세션 요일. */
export interface BaseWeekday {
  track: Track;
  day_of_week: DayOfWeekValue;
}

export interface RosterSummaryItem {
  term: number;
  season_role: SeasonRoleValue;
  count: number;
}

/** ATT-02 상세. */
export interface SeasonDetail {
  id: number;
  name: string;
  year: number;
  half: HalfValue;
  status: SeasonStatusValue;
  is_editable: boolean;
  base_term: number;
  adv_term: number;
  base_start_on: string;
  adv_start_on: string;
  vacation_study_start_on: string;
  semester_study_start_on: string;
  base_weekdays: BaseWeekday[];
  first_weeks: FirstWeeks;
  /** ADV 팀장 입력 시작 주차를 ADV 활동 주차 번호(휴강 주 제외)로 센 값. 팀장 입력을 닫았으면 null. */
  adv_leader_entry_from_week_no: number | null;
  /** 위 번호가 가리키는 공통 주차. */
  adv_leader_entry_from_week: AdvLeaderEntryWeek | null;
  score_rule_set: { id: number; name: string };
  periods: {
    id: number;
    period_type: PeriodTypeValue;
    start_date: string;
    end_date: string;
    week_count: number;
  }[];
  total_week_count: number;
  void_weeks: {
    week_id: number;
    week_no: number;
    period_type: PeriodTypeValue;
    period_week_no: number;
    start_date: string;
    end_date: string;
  }[];
  roster_summary: RosterSummaryItem[];
}

export interface PeriodInput {
  period_type: PeriodTypeValue;
  start_date: string;
  end_date: string;
}

/** ATT-03 요청. */
export interface CreateSeasonRequest {
  name: string;
  half: HalfValue;
  base_term: number;
  adv_term: number;
  score_rule_set_id: number;
  periods: PeriodInput[];
  base_start_on: string;
  adv_start_on: string;
  vacation_study_start_on: string;
  semester_study_start_on: string;
  void_week_nos?: number[];
  /** BASE 부문별 활동 요일. 세 부문을 한 번씩(필수). */
  base_weekdays: BaseWeekday[];
}

/** ATT-03 응답. */
export interface CreateSeasonResult {
  id: number;
  name: string;
  year: number;
  half: HalfValue;
  status: 'DRAFT';
  total_week_count: number;
  void_weeks: SeasonDetail['void_weeks'];
  first_weeks: FirstWeeks;
  adv_leader_entry_from_week_no: number | null;
  adv_leader_entry_from_week: AdvLeaderEntryWeek | null;
  roster_summary: RosterSummaryItem[];
}

/** ATT-82 요청: ATT-03에서 score_rule_set_id만 뺀 모양. */
export type SeasonPreviewRequest = Omit<CreateSeasonRequest, 'score_rule_set_id'>;

export interface ActivityWeekNos {
  base: number | null;
  adv: number | null;
  vacation_study: number | null;
  semester_study: number | null;
}

/** ATT-82 응답. 저장하지 않는다. */
export interface SeasonPreview {
  year: number;
  half: HalfValue;
  conflicts: { duplicate_year_half: boolean; duplicate_base_term: boolean };
  total_week_count: number;
  weeks: {
    week_no: number;
    period_type: PeriodTypeValue;
    period_week_no: number;
    start_date: string;
    end_date: string;
    is_void: boolean;
    activity_week_nos: ActivityWeekNos;
  }[];
  first_weeks: Record<keyof FirstWeeks, { week_no: number }>;
  adv_leader_entry_from_week_no: number | null;
  roster_summary: RosterSummaryItem[];
  roster_members: {
    member_id: number;
    name: string;
    name_suffix: string | null;
    term: number;
    track: Track;
    season_role: 'BASE' | 'ADV';
  }[];
}

/** ATT-04 요청. 보낸 칸만 바꾼다. */
export interface UpdateSeasonRequest {
  name?: string;
  half?: HalfValue;
  base_start_on?: string;
  adv_start_on?: string;
  vacation_study_start_on?: string;
  semester_study_start_on?: string;
  /** ADV 활동 주차 번호(휴강을 건너뛴 번호). null이면 팀장 입력을 닫는다(ATT-04). */
  adv_leader_entry_from_week_no?: number | null;
  score_rule_set_id?: number;
  periods?: PeriodInput[];
  /** BASE 부문별 활동 요일. 보내면 세 부문을 모두 보내고 통째로 바꾼다. */
  base_weekdays?: BaseWeekday[];
}

/** ATT-08 주차 한 줄. */
export interface SeasonWeek {
  week_id: number;
  week_no: number;
  period_id: number;
  period_type: PeriodTypeValue;
  period_week_no: number;
  start_date: string;
  end_date: string;
  is_void: boolean;
  is_current: boolean;
  is_closed: boolean;
  activity_week_nos: ActivityWeekNos;
  activity_week_no: number | null;
  is_adv_leader_entry_start: boolean;
  is_adv_leader_entry_open: boolean;
}

/** ATT-09 응답. */
export interface WeekVoidResult {
  week_id: number;
  week_no: number;
  period_type: PeriodTypeValue;
  period_week_no: number;
  start_date: string;
  end_date: string;
  is_void: boolean;
  changed: boolean;
  dry_run: boolean;
  impact: {
    session_count: number;
    record_count: number;
    pending_submission_count: number;
    confirmed_submission_count: number;
    study_round_count: number;
  };
}

/** ATT-10 응답. */
export interface ArchiveReadiness {
  season_id: number;
  season_status: SeasonStatusValue;
  season_block_reason: 'SEASON_NOT_ACTIVE' | 'SEASON_ARCHIVED' | null;
  can_archive: boolean | null;
  last_week: { week_id: number; week_no: number; end_date: string; is_closed: boolean } | null;
  period: {
    period_id: number;
    period_type: PeriodTypeValue;
    end_date: string;
    is_closed: boolean;
    is_clear: boolean;
  } | null;
  blocker_counts: { pending_submission_count: number; missing_submission_count: number };
  blocking_items: {
    reason: 'PENDING' | 'NOT_SUBMITTED';
    group_id: number;
    group_name: string;
    group_type: 'ADV_TEAM' | 'STUDY';
    study_kind: 'MENMEN' | 'GENERAL' | null;
    week_id: number | null;
    week_no: number | null;
    activity_week_no: number | null;
    round_no: number | null;
    submission_id: number | null;
  }[];
  /** 방학 스터디에 하나도 속하지 않은 신입. 종료를 막지 않는 경고다. */
  newbie_study_missing: {
    enrollment_id: number;
    member_id: number;
    name: string;
    name_suffix: string | null;
    term: number;
    track: Track;
    /** 멘멘 참여 속성. false면 일반 스터디에 배정할 대상. */
    menmen_joined: boolean;
  }[];
}

/** ATT-12 점수 규칙 버전 한 줄(협의 중). */
export interface ScoreRuleSetItem {
  id: number;
  name: string;
  created_at: string;
  used_by_seasons: { season_id: number; name: string; status: SeasonStatusValue }[];
  is_used_by_active_season: boolean;
}

/** ATT-18 명단 한 줄(협의 중). */
export interface Enrollment {
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
  track: Track;
  member_status: MemberStatusValue;
  season_role: SeasonRoleValue;
  menmen_joined: boolean;
  parallel_track: Track | null;
  /** 병행 포기일(YYYY-MM-DD). 포기 정보 세 값은 모두 있거나 모두 null이다(ATT-21). */
  parallel_quit_on: string | null;
  parallel_quit_type: ParallelQuitType | null;
  parallel_quit_reason: string | null;
  is_parallel_completed: boolean | null;
  /** 이 반기에 출결 기록이나 출결 제출 항목이 있는지. 있으면 명단에서 뺄 수 없다(ATT-22 409 ENROLLMENT_IN_USE). 협의 중인 필드. */
  has_attendance: boolean;
  /** 이 반기의 병행 부문 출결(BASE·ADV 팀) 기록이 있는지. 백엔드 응답에는 아직 없을 수 있다. */
  has_parallel_attendance?: boolean;
  note: string | null;
  groups: {
    /** 스터디는 activity_group.id(숫자). ADV 팀은 아직 teams.id(글자)다. */
    group_id: number | string;
    name: string;
    group_type: 'ADV_TEAM' | 'STUDY';
    study_kind: 'MENMEN' | 'GENERAL' | null;
  }[];
  is_cancelled: boolean;
  version: number;
}

/** ATT-18 응답. */
export interface EnrollmentList {
  summary: RosterSummaryItem[];
  total_count: number;
  enrollments: Enrollment[];
}
