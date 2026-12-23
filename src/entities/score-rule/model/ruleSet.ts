/** ATT-12~15. 규칙 버전은 반기가 선택하며 날짜·전역 활성 상태를 갖지 않는다. */
export const RULE_SCOPES = [
  'SESSION',
  'EVENT_GENERAL',
  'EVENT_NEWBIE',
  'EVENT_CHECK',
  'STUDY',
] as const;
export type RuleScope = (typeof RULE_SCOPES)[number];
export const ATTENDANCE_KEYS = [
  'PRESENT',
  'LATE',
  'EARLY_LEAVE',
  'EXCUSED_ABSENCE',
  'APPROVED_ABSENCE',
  'UNEXCUSED_LATE',
  'UNEXCUSED_ABSENCE',
] as const;
export const REQUIRED_RULE_KEYS = [
  {
    scope: 'SESSION',
    rule_keys: [
      ...ATTENDANCE_KEYS.slice(0, 5),
      'REMOTE',
      ...ATTENDANCE_KEYS.slice(5),
      'FIRST_JOIN_BONUS',
      'ADV_DUTY_UNMET',
      'PARALLEL_COMPLETE',
      'PARALLEL_QUIT',
      'PARALLEL_ABSENCE',
    ],
  },
  { scope: 'EVENT_GENERAL', rule_keys: [...ATTENDANCE_KEYS] },
  {
    scope: 'EVENT_NEWBIE',
    rule_keys: [...ATTENDANCE_KEYS, 'EXCUSED', 'FORCE_MAJEURE', 'FIRST_ONLY', 'SECOND_ONLY'],
  },
  { scope: 'EVENT_CHECK', rule_keys: [...ATTENDANCE_KEYS] },
  {
    scope: 'STUDY',
    rule_keys: [
      'STUDY_PERFECT',
      'STUDY_COMPLETE',
      'STUDY_FAIL',
      'STUDY_NONE_COMPLETED',
      'STUDY_LEADER',
      'STUDY_CHINBA_PRESENT',
    ],
  },
] as const satisfies readonly RequiredRuleKeys[];
export interface RequiredRuleKeys {
  scope: RuleScope;
  rule_keys: readonly string[];
}
export interface RulePoints {
  scope: RuleScope;
  rule_key: string;
  points: number;
}
export interface UsedSeason {
  season_id: number;
  name: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
}
export interface RuleSetSummary {
  id: number;
  name: string;
  calc_version: number;
  unexcused_late_bundle_size: number;
  study_complete_max_absences: number;
  created_at: string;
  created_by: { admin_id: number; name: string };
  used_by_seasons: UsedSeason[];
  is_used_by_active_season: boolean;
}
export interface RuleSetDetail extends Omit<RuleSetSummary, 'is_used_by_active_season'> {
  rules: (RulePoints & { rule_id: number })[];
}
export interface RuleSetList {
  rule_sets: RuleSetSummary[];
  required_rule_keys: RequiredRuleKeys[];
}
export interface CreateRuleSet {
  name: string;
  base_rule_set_id?: number;
  unexcused_late_bundle_size?: number;
  study_complete_max_absences?: number;
  rules: RulePoints[];
}
export const rulePointId = (scope: RuleScope, key: string) => `${scope}:${key}`;
export const validPoints = (value: number) =>
  Number.isFinite(value) &&
  Math.abs(value) <= 999.99 &&
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-8;
export function defaultRulePoints(scope: RuleScope, key: string): number {
  if (scope === 'STUDY')
    return (
      (
        {
          STUDY_PERFECT: 3,
          STUDY_COMPLETE: 1,
          STUDY_FAIL: 0,
          STUDY_NONE_COMPLETED: -5,
          STUDY_LEADER: 1,
          STUDY_CHINBA_PRESENT: 0.5,
        } as Record<string, number>
      )[key] ?? 0
    );
  if (scope === 'EVENT_NEWBIE')
    return (
      (
        {
          PRESENT: 0,
          LATE: -15,
          EARLY_LEAVE: -15,
          EXCUSED_ABSENCE: -10,
          APPROVED_ABSENCE: 0,
          UNEXCUSED_LATE: -15,
          UNEXCUSED_ABSENCE: 0,
          EXCUSED: -5,
          FORCE_MAJEURE: 0,
          FIRST_ONLY: -1,
          SECOND_ONLY: -3,
        } as Record<string, number>
      )[key] ?? 0
    );
  if (key === 'PRESENT') return scope === 'EVENT_CHECK' ? 1 : 0;
  return (
    (
      {
        LATE: -1,
        EARLY_LEAVE: -1,
        EXCUSED_ABSENCE: -3,
        UNEXCUSED_LATE: -1,
        UNEXCUSED_ABSENCE: -4,
        FIRST_JOIN_BONUS: 10,
        ADV_DUTY_UNMET: -10,
        PARALLEL_COMPLETE: 10,
        PARALLEL_QUIT: -10,
        PARALLEL_ABSENCE: -20,
      } as Record<string, number>
    )[key] ?? 0
  );
}
