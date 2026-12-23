import type { Database } from 'sql.js';
import {
  defaultRulePoints,
  REQUIRED_RULE_KEYS,
  type RuleScope,
  type RuleSetDetail,
  type RuleSetSummary,
  type UsedSeason,
} from '@/entities/score-rule/model/ruleSet';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { ApiError } from './router';

interface StoredSet extends Record<string, unknown> {
  id: number;
  name: string;
  calc_version: number;
  unexcused_late_bundle_size: number;
  study_complete_max_absences: number;
  created_at: string;
  admin_id: number;
  admin_name: string;
}

/** 규칙 버전 배점이 대응하는 옛 score_rules 열. 옛 열이 없는 키는 undefined. */
export function legacyColumnOf(scope: RuleScope, key: string): string | undefined {
  const regular: Record<string, string> = {
    PRESENT: 'present_score',
    LATE: 'late_penalty',
    EARLY_LEAVE: 'early_leave_penalty',
    EXCUSED_ABSENCE: 'absent_penalty',
    APPROVED_ABSENCE: 'excused_absent_score',
    UNEXCUSED_ABSENCE: 'unexcused_absent_penalty',
    UNEXCUSED_LATE: 'unexcused_late_penalty',
    FIRST_JOIN_BONUS: 'base_score',
  };
  const newbie: Record<string, string> = {
    LATE: 'newcomer_late_penalty',
    EARLY_LEAVE: 'newcomer_late_penalty',
    UNEXCUSED_LATE: 'newcomer_late_penalty',
    EXCUSED_ABSENCE: 'newcomer_excused_absent_penalty',
    EXCUSED: 'newcomer_excused_late_penalty',
  };
  const study: Record<string, string> = {
    STUDY_PERFECT: 'study_perfect_bonus',
    STUDY_COMPLETE: 'study_pass_bonus',
    STUDY_FAIL: 'study_fail_penalty',
    STUDY_NONE_COMPLETED: 'study_none_completed_penalty',
    STUDY_LEADER: 'study_leader_bonus',
  };
  return scope === 'STUDY'
    ? study[key]
    : scope === 'EVENT_NEWBIE'
      ? newbie[key]
      : scope === 'EVENT_CHECK' && key === 'PRESENT'
        ? 'conference_first_bonus'
        : regular[key];
}

/** 기존에 입력한 배점은 유지하고, 옛 화면에 없던 키만 명세의 예시 값으로 초기화한다. */
function migratedPoints(scope: RuleScope, key: string, legacy: Record<string, unknown>): number {
  const column = legacyColumnOf(scope, key);
  const value = column ? legacy[column] : undefined;
  return typeof value === 'number' ? value : defaultRulePoints(scope, key);
}

/** 기존 개발 DB를 지우지 않고 규칙 rowid와 반기의 참조를 유지한다. */
export function ensureRuleSets(db: Database): void {
  db.run(`CREATE TABLE IF NOT EXISTS score_rule_sets (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, calc_version INTEGER NOT NULL,
    unexcused_late_bundle_size INTEGER NOT NULL, study_complete_max_absences INTEGER NOT NULL,
    created_at TEXT NOT NULL, admin_id INTEGER NOT NULL, admin_name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS score_rule_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT, rule_set_id INTEGER NOT NULL, scope TEXT NOT NULL,
    rule_key TEXT NOT NULL, points REAL NOT NULL, UNIQUE(rule_set_id, scope, rule_key));`);
  const missing = queryAll<{
    id: number;
    name: string;
    created_at: string;
    created_by: string;
    bundle: number;
    max_absences: number;
  }>(
    db,
    `SELECT r.rowid AS id, r.name, substr(COALESCE(r.activated_at, r.start_date), 1, 10) AS created_at,
      r.created_by, r.unexcused_lates_per_absence AS bundle, r.study_pass_max_absences AS max_absences
      FROM score_rules r LEFT JOIN score_rule_sets s ON s.id = r.rowid WHERE s.id IS NULL`,
  );
  for (const row of missing) {
    const legacy = queryAll(db, 'SELECT * FROM score_rules WHERE rowid = ?', [row.id])[0];
    execute(db, 'INSERT INTO score_rule_sets VALUES (?, ?, 1, ?, ?, ?, 0, ?)', [
      row.id,
      row.name,
      row.bundle,
      row.max_absences,
      `${row.created_at}T00:00:00+09:00`,
      row.created_by,
    ]);
    for (const { scope, rule_keys: keys } of REQUIRED_RULE_KEYS) {
      for (const key of keys)
        execute(
          db,
          'INSERT INTO score_rule_points (rule_set_id, scope, rule_key, points) VALUES (?, ?, ?, ?)',
          [row.id, scope, key, migratedPoints(scope, key, legacy)],
        );
    }
  }
}

export function ruleSetSummary(db: Database, row: StoredSet): RuleSetSummary {
  const users = queryAll<UsedSeason & Record<string, unknown>>(
    db,
    'SELECT id AS season_id, name, status FROM activity_season WHERE score_rule_set_id = ? ORDER BY year DESC, half DESC, id DESC',
    [row.id],
  );
  return {
    id: row.id,
    name: row.name,
    calc_version: row.calc_version,
    unexcused_late_bundle_size: row.unexcused_late_bundle_size,
    study_complete_max_absences: row.study_complete_max_absences,
    created_at: row.created_at,
    created_by: { admin_id: row.admin_id, name: row.admin_name },
    used_by_seasons: users.map(({ season_id, name, status }) => ({ season_id, name, status })),
    is_used_by_active_season: users.some((s) => s.status === 'ACTIVE'),
  };
}

export function listRuleSets(db: Database): RuleSetSummary[] {
  ensureRuleSets(db);
  return queryAll<StoredSet>(
    db,
    'SELECT * FROM score_rule_sets ORDER BY created_at DESC, id DESC',
  ).map((row) => ruleSetSummary(db, row));
}

export function getRuleSet(db: Database, id: number): RuleSetDetail {
  ensureRuleSets(db);
  const row = queryAll<StoredSet>(db, 'SELECT * FROM score_rule_sets WHERE id = ?', [id])[0];
  if (!row)
    throw new ApiError(404, 'SCORE_RULE_SET_NOT_FOUND', '점수 규칙 버전을 찾을 수 없습니다.');
  const summary = ruleSetSummary(db, row);
  const points = queryAll<{ rule_id: number; scope: RuleScope; rule_key: string; points: number }>(
    db,
    'SELECT id AS rule_id, scope, rule_key, points FROM score_rule_points WHERE rule_set_id = ?',
    [id],
  );
  const rank = new Map(
    REQUIRED_RULE_KEYS.flatMap(({ scope, rule_keys: keys }) =>
      keys.map((key) => `${scope}:${key}`),
    ).map((key, index) => [key, index]),
  );
  points.sort(
    (a, b) =>
      (rank.get(`${a.scope}:${a.rule_key}`) ?? Infinity) -
      (rank.get(`${b.scope}:${b.rule_key}`) ?? Infinity),
  );
  const { is_used_by_active_season, ...detail } = summary;
  void is_used_by_active_season;
  return { ...detail, rules: points };
}
