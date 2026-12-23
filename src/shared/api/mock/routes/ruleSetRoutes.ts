import {
  REQUIRED_RULE_KEYS,
  rulePointId,
  validPoints,
  type RulePoints,
} from '@/entities/score-rule/model/ruleSet';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { localDateTime } from '@/shared/lib/date';
import { ensureRuleSets, getRuleSet, legacyColumnOf, listRuleSets } from '../ruleSetStorage';
import { ApiError, type MockRoute } from '../router';
import { readBody, type Body } from '../validate';
import { requireAny } from './adminAccountRoutes';

const BASE = '/api/v1/admin/attendance/score-rule-sets';
const ok = <T>(data: T, status = 200) => ({ status, data });
const invalid = (message: string): never => {
  throw new ApiError(400, 'INVALID_INPUT_VALUE', message);
};
function idOf(value: unknown): number {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^\d+$/.test(String(value)) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) <= 0
  )
    return invalid('규칙 버전 id가 올바르지 않습니다.');
  return Number(value);
}
function nameOf(body: Body): string {
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 50)
    return invalid('규칙 이름은 1~50자로 입력해 주세요.');
  return body.name.trim();
}
function integerOf(value: unknown, fallback: number | undefined, min: number): number {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
    return invalid(`계산 기준은 ${min} 이상의 정수여야 합니다.`);
  return value;
}
const keys = new Set(
  REQUIRED_RULE_KEYS.flatMap(({ scope, rule_keys: ruleKeys }) =>
    ruleKeys.map((key) => rulePointId(scope, key)),
  ),
);
function pointsOf(body: Body): RulePoints[] {
  if (!Array.isArray(body.rules)) return invalid('점수 규칙 목록이 필요합니다.');
  const seen = new Set<string>();
  return body.rules.map((value: unknown) => {
    const row = readBody(value);
    const id = `${String(row.scope)}:${String(row.rule_key)}`;
    if (!keys.has(id) || seen.has(id) || typeof row.points !== 'number' || !validPoints(row.points))
      return invalid(
        `${id}: 점수는 -999.99~999.99, 소수 둘째 자리까지 입력하고 중복 없이 보내 주세요.`,
      );
    seen.add(id);
    return {
      scope: row.scope as RulePoints['scope'],
      rule_key: row.rule_key as string,
      points: row.points,
    };
  });
}
function onlyFields(body: Body, allowed: string[]) {
  if (Object.keys(body).some((key) => !allowed.includes(key)))
    invalid('허용되지 않은 필드가 있습니다.');
}

export const ruleSetRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: BASE,
    summary: 'ATT-12 점수 규칙 버전 목록',
    handler: ({ db }) => {
      requireAny(db, 'SCORE_RULE_READ');
      return ok({ rule_sets: listRuleSets(db), required_rule_keys: REQUIRED_RULE_KEYS });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/:ruleSetId`,
    summary: 'ATT-14 점수 규칙 버전 상세',
    handler: ({ db, params }) => {
      requireAny(db, 'SCORE_RULE_READ');
      return ok(getRuleSet(db, idOf(params.ruleSetId)));
    },
  },
  {
    method: 'POST',
    pattern: BASE,
    summary: 'ATT-13 점수 규칙 새 버전 생성',
    audit: {
      action: 'SCORE_RULE_CREATE',
      targetType: 'SCORE_RULE',
      targets: (_request, result) => {
        const response = result as { data?: { id: number } };
        return response?.data ? [String(response.data.id)] : [];
      },
    },
    handler: ({ db, body }) => {
      const actor = requireAny(db, 'SCORE_RULE_WRITE');
      ensureRuleSets(db);
      const input = readBody(body);
      onlyFields(input, [
        'name',
        'base_rule_set_id',
        'unexcused_late_bundle_size',
        'study_complete_max_absences',
        'rules',
      ]);
      const name = nameOf(input);
      const base =
        input.base_rule_set_id === undefined
          ? undefined
          : getRuleSet(db, idOf(input.base_rule_set_id));
      const bundle = integerOf(
        input.unexcused_late_bundle_size,
        base?.unexcused_late_bundle_size,
        1,
      );
      const maxAbsences = integerOf(
        input.study_complete_max_absences,
        base?.study_complete_max_absences,
        0,
      );
      const points = new Map(base?.rules.map((row) => [rulePointId(row.scope, row.rule_key), row]));
      for (const row of pointsOf(input))
        points.set(rulePointId(row.scope, row.rule_key), { ...row, rule_id: 0 });
      for (const key of keys) if (!points.has(key)) invalid(`${key}: 필수 점수 규칙이 없습니다.`);
      const next = queryAll<{ id: number }>(
        db,
        'SELECT COALESCE(MAX(rowid), 0) + 1 AS id FROM score_rules',
      )[0].id;
      // 기존 점수표 목업이 참조하는 규칙 식별자는 유지한다. 생성으로 기존 ACTIVE나 반기 참조를 바꾸지 않는다.
      execute(
        db,
        `INSERT INTO score_rules (rowid, id, version, term, name, start_date, status, created_by)
        VALUES (?, ?, ?, 1, ?, ?, 'DRAFT', ?)`,
        [next, `rule-set-${next}`, next, name, '1970-01-01', actor.name],
      );
      execute(db, 'INSERT INTO score_rule_sets VALUES (?, ?, 1, ?, ?, ?, ?, ?)', [
        next,
        name,
        bundle,
        maxAbsences,
        `${localDateTime(new Date()).replace(' ', 'T')}+09:00`,
        actor.id,
        actor.name,
      ]);
      for (const row of points.values())
        execute(
          db,
          'INSERT INTO score_rule_points (rule_set_id, scope, rule_key, points) VALUES (?, ?, ?, ?)',
          [next, row.scope, row.rule_key, row.points],
        );
      // 반기 점수 집계는 옛 score_rules 열을 읽으므로 같은 배점을 옛 열에도 써 둔다. 열을 공유하는 키는 앞선 키가 우선한다.
      const columns = new Map<string, number>([
        ['unexcused_lates_per_absence', bundle],
        ['study_pass_max_absences', maxAbsences],
      ]);
      for (const { scope, rule_keys: ruleKeys } of REQUIRED_RULE_KEYS)
        for (const key of ruleKeys) {
          const column = legacyColumnOf(scope, key);
          const row = points.get(rulePointId(scope, key));
          if (column && row && !columns.has(column)) columns.set(column, row.points);
        }
      for (const [column, value] of columns)
        execute(db, `UPDATE score_rules SET ${column} = ? WHERE rowid = ?`, [value, next]);
      return ok(getRuleSet(db, next), 201);
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/:ruleSetId`,
    summary: 'ATT-15 점수 규칙 버전 이름만 수정',
    audit: {
      action: 'SCORE_RULE_UPDATE',
      targetType: 'SCORE_RULE',
      targets: ({ params }) => [params.ruleSetId],
    },
    handler: ({ db, params, body }) => {
      requireAny(db, 'SCORE_RULE_WRITE');
      const id = idOf(params.ruleSetId);
      getRuleSet(db, id);
      const input = readBody(body);
      onlyFields(input, ['name']);
      const name = nameOf(input);
      execute(db, 'UPDATE score_rule_sets SET name = ? WHERE id = ?', [name, id]);
      execute(db, 'UPDATE score_rules SET name = ? WHERE rowid = ?', [name, id]);
      return ok(getRuleSet(db, id));
    },
  },
];
