import type { StudyResult } from '@/entities/score-rule/model/studyScore';
import type { GroupStudyKind, PeriodType } from '@/entities/study-team/model/groupDto';
import type { Track } from '@/entities/track/model/track';

export type SeasonScoreUnit = 'SEASON' | PeriodType;
export type SeasonScoreKind = 'SESSION' | 'EVENT' | 'STUDY';

export interface SeasonScoreDetail {
  rule_key: string;
  count: number;
  points: number;
  subtotal: number;
  source: 'TERM' | 'OVERRIDE';
}

export interface SeasonScoreSection {
  kind: SeasonScoreKind;
  subtotal: number;
  details: SeasonScoreDetail[];
}

export interface SeasonStudyGroup {
  group_id: number;
  is_leader: boolean;
  name: string;
  study_kind: GroupStudyKind;
  period_type: PeriodType;
  planned_sessions: number;
  evaluation_count: number;
  confirmed_round_count: number;
  present_count: number;
  absent_count: number;
  attendance_rate: number | null;
  study_result: StudyResult;
  /** 이수 점수(개근·이수). 미이수면 0, 판정 전이면 null. */
  points: number | null;
  /** 미이수 감점(`STUDY_FAIL`). 미이수가 아니면 0. */
  fail_penalty: number;
  chinba_present_count: number | null;
  chinba_points: number | null;
  /** 이 그룹의 팀장 가점. 그룹장이 아니면 0. */
  leader_points: number;
  /** points(null이면 0) + fail_penalty + chinba_points(null이면 0) + leader_points. */
  subtotal: number;
}

export interface SeasonAttendanceScore {
  present_count: number;
  late_count: number;
  early_leave_count: number;
  excused_absence_count: number;
  approved_absence_count: number;
  remote_count: number;
  unexcused_late_count: number;
  unexcused_absence_count: number;
  missing_submission_count: number;
  converted_absence_count: number;
  total_unexcused_absence_count: number;
  team_remote_count: number | null;
  target_week_count: number;
  attendance_rate: number | null;
}

interface ScoreIdentity {
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
}

export interface SeasonScoreRow extends ScoreIdentity {
  track: Track;
  season_role: 'BASE' | 'ADV';
  parallel_track: Track | null;
  is_parallel_completed: boolean | null;
  rank: number;
  total_score: number;
  base_final_score: number | null;
  attendance: SeasonAttendanceScore;
  scores: SeasonScoreSection[];
  study_status: 'ASSIGNED' | 'NOT_ASSIGNED' | 'LEADER_ONLY';
  study_leader_bonus: { points: number; is_final: boolean };
  /** 유효한 방학 스터디가 없을 때의 감점(반기 전체 조회에서만). 반기 진행 중에는 예상값(is_final=false). */
  study_none_penalty: { points: number; is_final: boolean };
  /** 종류별 study_groups[].subtotal 합. MENMEN·GENERAL 두 항목을 항상 준다. 미참여 감점은 넣지 않는다. */
  study_kind_subtotals: { study_kind: GroupStudyKind; subtotal: number }[];
  study_groups: SeasonStudyGroup[];
  warnings: string[];
}

export interface SeasonNotScored extends ScoreIdentity {
  season_role: 'BASE' | 'ADV' | 'COMPLETED';
  reason: 'COMPLETED' | 'WITHDRAWN' | 'EXPELLED';
}

export interface SeasonScores {
  season_id: number;
  season_status: 'ACTIVE' | 'ARCHIVED';
  unit: SeasonScoreUnit;
  source: 'LIVE' | 'SNAPSHOT';
  calc_version: number;
  score_rule_set: {
    rule_set_id: number;
    name: string;
    unexcused_late_bundle_size: number;
    study_complete_max_absences: number;
  };
  summary: { scored_count: number; not_scored_count: number; warning_count: number };
  rows: SeasonScoreRow[];
  not_scored: SeasonNotScored[];
}
