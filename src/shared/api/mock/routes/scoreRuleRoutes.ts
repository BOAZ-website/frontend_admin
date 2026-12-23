/** 기존 점수 집계 목업의 내부 조회. 공개 API는 ATT-12~15만 제공한다. */
import type { Database } from 'sql.js';
import type { ScoreRule, ScoreRuleStatus } from '@/entities/score-rule/model/types';
import { queryAll } from '@/shared/db/createDatabase';

interface ScoreRuleRow extends Record<string, unknown> {
  id: string;
  version: number;
  term: number;
  name: string;
  start_date: string;
  end_date: string | null;
  status: ScoreRuleStatus;
  activated_at: string | null;
  created_by: string;
  description: string;
  present_score: number;
  absent_penalty: number;
  unexcused_absent_penalty: number;
  late_penalty: number;
  early_leave_penalty: number;
  unexcused_late_penalty: number;
  study_fail_penalty: number;
  study_perfect_bonus: number;
  study_pass_bonus: number;
  study_leader_bonus: number;
  study_pass_max_absences: number;
  study_none_completed_penalty: number;
  base_score: number;
  newcomer_excused_absent_penalty: number;
  newcomer_late_penalty: number;
  newcomer_excused_late_penalty: number;
  conference_first_bonus: number;
  conference_second_bonus: number;
  excused_absent_score: number;
  unexcused_lates_per_absence: number;
  expel_unexcused_absences: number;
}

function toScoreRule(row: ScoreRuleRow): ScoreRule {
  return {
    id: row.id,
    version: row.version,
    term: row.term,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    activatedAt: row.activated_at,
    createdBy: row.created_by,
    description: row.description,
    present: row.present_score,
    late: row.late_penalty,
    absent: row.absent_penalty,
    presentScore: row.present_score,
    absentPenalty: row.absent_penalty,
    unexcusedAbsentPenalty: row.unexcused_absent_penalty,
    latePenalty: row.late_penalty,
    earlyLeavePenalty: row.early_leave_penalty,
    unexcusedLatePenalty: row.unexcused_late_penalty,
    studyFailPenalty: row.study_fail_penalty,
    studyPerfectBonus: row.study_perfect_bonus,
    studyPassBonus: row.study_pass_bonus,
    studyLeaderBonus: row.study_leader_bonus,
    studyPassMaxAbsences: row.study_pass_max_absences,
    studyNoneCompletedPenalty: row.study_none_completed_penalty,
    baseScore: row.base_score,
    newcomerExcusedAbsentPenalty: row.newcomer_excused_absent_penalty,
    newcomerLatePenalty: row.newcomer_late_penalty,
    newcomerExcusedLatePenalty: row.newcomer_excused_late_penalty,
    conferenceFirstBonus: row.conference_first_bonus,
    conferenceSecondBonus: row.conference_second_bonus,
    excusedAbsentScore: row.excused_absent_score,
    unexcusedLatesPerAbsence: row.unexcused_lates_per_absence,
    expelUnexcusedAbsences: row.expel_unexcused_absences,
  };
}

/** 모든 점수 규칙(최신 버전부터). */
export function listScoreRules(db: Database): ScoreRule[] {
  return queryAll<ScoreRuleRow>(db, 'SELECT * FROM score_rules ORDER BY version DESC').map(
    toScoreRule,
  );
}

export { ruleSetRoutes as scoreRuleRoutes } from './ruleSetRoutes';
