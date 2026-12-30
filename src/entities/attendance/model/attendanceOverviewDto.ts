/** ATT-79 출결 종합 조회(GET /api/v1/admin/attendance/seasons/{seasonId}/overview) 응답. */

import type { SeasonNotScored, SeasonScoreRow } from './seasonScoreDto';

export type OverviewActivityType = 'BASE' | 'ADV' | 'STUDY' | 'EVENT';

export type OverviewStatus =
  | 'PRESENT'
  | 'LATE'
  | 'EARLY_LEAVE'
  | 'EXCUSED_ABSENCE'
  | 'APPROVED_ABSENCE'
  | 'REMOTE'
  | 'UNEXCUSED_LATE'
  | 'UNEXCUSED_ABSENCE'
  | 'ABSENT_STUDY';

export interface OverviewColumn {
  /** `BASE:{weekId}`, `ADV:{weekId}`, `STUDY:{groupId}:{roundNo}`, `EVENT:{eventId}:{columnId}` */
  column_key: string;
  activity_type: OverviewActivityType;
  date: string | null;
  week_id: number | null;
  week_no: number | null;
  period_type: 'VACATION' | 'SEMESTER' | null;
  period_week_no: number | null;
  group_id: number | null;
  group_name: string | null;
  round_no: number | null;
  event_id: number | null;
  event_name: string | null;
  column_name: string | null;
  is_void: boolean;
  is_closed: boolean;
}

export interface OverviewCellState {
  /** 표시 상태. 미기록이면 null. */
  status: OverviewStatus | null;
  source: 'DIRECT' | 'SUBMISSION' | null;
  is_missing_submission: boolean;
  is_pending: boolean;
}

export interface OverviewCell extends OverviewCellState {
  column_key: string;
  is_applicable: boolean;
  activity_week_no: number | null;
  /** 병행 부문의 상태. BASE, ADV 칸만 주고 병행하지 않으면 null. */
  parallel: (OverviewCellState & { track: string }) | null;
}

export interface OverviewSummary {
  activity_type: OverviewActivityType;
  present_count: number;
  late_count: number;
  absence_count: number;
  attendance_rate: number | null;
}

export interface OverviewScore {
  source: 'LIVE' | 'SNAPSHOT';
  session_score: number;
  event_score: number;
  /** 스터디 판정 점수 합(가점 제외). */
  study_score: number;
  /** 실점수(가점 제외). */
  real_score: number;
  /** 총 점수(가점 포함). ATT-72 total_score와 같다. */
  total_score: number;
  study_leader_bonus: number;
  chinba_bonus: number;
  is_final: boolean;
}

export interface OverviewRow extends Pick<
  SeasonScoreRow,
  'enrollment_id' | 'member_id' | 'name' | 'name_suffix' | 'term' | 'track' | 'parallel_track'
> {
  season_role: SeasonNotScored['season_role'];
  /** columns와 같은 순서, 같은 개수. */
  cells: OverviewCell[];
  summaries: OverviewSummary[];
  /** 점수 미부여 행이거나 점수 조회 권한(ATTENDANCE_SCORE_READ)이 없으면 null. */
  score: OverviewScore | null;
  not_scored_reason: SeasonNotScored['reason'] | null;
}

export interface AttendanceOverview {
  columns: OverviewColumn[];
  rows: OverviewRow[];
}
