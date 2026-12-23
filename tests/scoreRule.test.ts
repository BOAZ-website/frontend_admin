import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import initSqlJs from 'sql.js';
import {
  REQUIRED_RULE_KEYS,
  rulePointId,
  type RuleSetDetail,
  type RuleSetList,
} from '../src/entities/score-rule/model/ruleSet';
import { ruleSetSectionsOf } from '../src/entities/score-rule/model/ruleSetPresentation';
import {
  readRuleSetDetail,
  readRuleSetList,
} from '../src/entities/score-rule/model/ruleSetResponse';
import { createRouter, ApiError } from '../src/shared/api/mock/router';
import { scoreRuleRoutes } from '../src/shared/api/mock/routes/scoreRuleRoutes';
import { setSession, clearSession } from '../src/shared/api/mock/session';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
const BASE = '/api/v1/admin/attendance/score-rule-sets';
async function setup() {
  const SQL = await initSqlJs();
  const read = (name: string) => readFileSync(new URL(`../db/${name}`, import.meta.url), 'utf8');
  const db = createDatabase(SQL, read('schema.sql'), read('seed.sql'));
  setSession(db, { adminId: 1 });
  const router = createRouter(scoreRuleRoutes);
  const call = <T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as { status: number; data: T };
  const list = () => call<RuleSetList>('GET', BASE).data;
  const detail = (id: number) => call<RuleSetDetail>('GET', `${BASE}/${id}`).data;
  const first = list().rule_sets[0];
  return { db, call, list, detail, first };
}
const error = (status: number, code: string) => (value: unknown) =>
  value instanceof ApiError && value.status === status && value.code === code;
test('ATT-12·14 목록과 상세는 포장·필수 키·사용 반기·정렬을 보존한다', async () => {
  const { call, list, detail } = await setup();
  const response = call<RuleSetList>('GET', BASE);
  assert.equal(response.status, 200);
  assert.deepEqual(response.data.required_rule_keys, REQUIRED_RULE_KEYS);
  const rows = list().rule_sets;
  assert.deepEqual(
    rows.map((r) => r.created_at),
    rows
      .map((r) => r.created_at)
      .sort()
      .reverse(),
  );
  const used = rows.find((r) => r.is_used_by_active_season)!;
  assert.ok(used);
  assert.ok(used.used_by_seasons.some((s) => s.status === 'ACTIVE'));
  const rule = detail(used.id);
  assert.equal(
    rule.rules.length,
    REQUIRED_RULE_KEYS.reduce((n, r) => n + r.rule_keys.length, 0),
  );
  assert.deepEqual(rule.used_by_seasons, used.used_by_seasons);
  assert.equal('startDate' in rule, false);
});
test('ATT-13 일부 변경은 새 버전이고 원본·반기·ACTIVE 규칙을 바꾸지 않는다', async () => {
  const { db, call, detail, first, list } = await setup();
  const before = detail(first.id);
  const seasons = queryAll(db, 'SELECT id,score_rule_set_id,status FROM activity_season');
  const legacy = queryAll(db, 'SELECT id,status,start_date,end_date FROM score_rules');
  const response = call<RuleSetDetail>('POST', BASE, {
    name: '새 버전',
    base_rule_set_id: first.id,
    rules: [{ scope: 'EVENT_CHECK', rule_key: 'PRESENT', points: 1.25 }],
  });
  assert.equal(response.status, 201);
  const saved = response.data;
  assert.notEqual(saved.id, first.id);
  assert.deepEqual(saved.used_by_seasons, []);
  assert.equal(saved.created_by.admin_id, 1);
  assert.equal(
    saved.rules.find((r) => r.scope === 'EVENT_CHECK' && r.rule_key === 'PRESENT')!.points,
    1.25,
  );
  assert.deepEqual(detail(first.id), before);
  assert.deepEqual(
    queryAll(db, 'SELECT id,score_rule_set_id,status FROM activity_season'),
    seasons,
  );
  assert.deepEqual(
    queryAll(
      db,
      "SELECT id,status,start_date,end_date FROM score_rules WHERE id NOT LIKE 'rule-set-%'",
    ),
    legacy,
  );
  assert.equal(list().rule_sets[0].id, saved.id);
  const copy = call<RuleSetDetail>('POST', BASE, {
    name: '같은 배점 복사',
    base_rule_set_id: first.id,
    rules: [],
  }).data;
  assert.deepEqual(
    copy.rules.map(({ scope, rule_key, points }) => ({ scope, rule_key, points })),
    before.rules.map(({ scope, rule_key, points }) => ({ scope, rule_key, points })),
  );
});
test('ATT-13 누락·중복·범위·소수점·날짜 요청을 거부하고 실패 시 새 버전을 남기지 않는다', async () => {
  const { call, list, first } = await setup();
  const count = list().rule_sets.length;
  const base = { name: '검증', base_rule_set_id: first.id, rules: [] };
  const point = { scope: 'EVENT_CHECK', rule_key: 'PRESENT', points: 1 };
  for (const input of [
    { name: '전체 누락', rules: [], unexcused_late_bundle_size: 3, study_complete_max_absences: 2 },
    { ...base, rules: [point, point] },
    { ...base, rules: [{ ...point, scope: 'WRONG' }] },
    { ...base, rules: [{ ...point, points: 1000 }] },
    { ...base, rules: [{ ...point, points: 0.001 }] },
    { ...base, startDate: '2026-01-01' },
    { ...base, unexcused_late_bundle_size: 0 },
  ])
    assert.throws(() => call('POST', BASE, input), error(400, 'INVALID_INPUT_VALUE'));
  assert.throws(
    () => call('POST', BASE, { ...base, base_rule_set_id: 999999 }),
    error(404, 'SCORE_RULE_SET_NOT_FOUND'),
  );
  assert.equal(list().rule_sets.length, count);
});
test('ATT-15 이름만 고치며 과거 반기 배점과 생성 정보를 보존한다', async () => {
  const { call, detail, first } = await setup();
  const before = detail(first.id);
  const saved = call<RuleSetDetail>('PATCH', `${BASE}/${first.id}`, { name: '이름 변경' }).data;
  assert.equal(saved.name, '이름 변경');
  assert.deepEqual({ ...saved, name: before.name }, before);
  for (const body of [
    {},
    { name: null },
    { name: '' },
    { name: 'x'.repeat(51) },
    { name: '이름', rules: [] },
    { name: '이름', unexcused_late_bundle_size: 4 },
  ])
    assert.throws(
      () => call('PATCH', `${BASE}/${first.id}`, body),
      error(400, 'INVALID_INPUT_VALUE'),
    );
});
test('읽기·쓰기 권한을 각각 검사하고 옛 API·활성화·삭제를 제공하지 않는다', async () => {
  const { db, call, first } = await setup();
  assert.throws(() => call('GET', '/api/v1/score-rules'), error(404, 'ROUTE_NOT_FOUND'));
  assert.throws(() => call('DELETE', `${BASE}/${first.id}`), error(405, 'METHOD_NOT_ALLOWED'));
  assert.throws(() => call('POST', `${BASE}/${first.id}/activate`), error(404, 'ROUTE_NOT_FOUND'));
  setSession(db, { adminId: 6 });
  assert.throws(() => call('GET', BASE), error(403, 'ACCESS_DENIED'));
  clearSession(db);
  assert.throws(() => call('GET', BASE), error(401, 'TOKEN_NOT_FOUND'));
});
test('컨퍼런스 1차·2차는 같은 저장 키를 쓰고 BASE·ADV·온라인 특칙은 구분한다', async () => {
  const { detail, first } = await setup();
  const data = detail(first.id);
  const sections = ruleSetSectionsOf(data.rules, REQUIRED_RULE_KEYS);
  const base = sections.find((s) => s.id === 'conference-base')!,
    adv = sections.find((s) => s.id === 'conference-adv')!,
    online = sections.find((s) => s.id === 'conference-online')!;
  assert.equal(base.conference, true);
  assert.equal(adv.conference, true);
  assert.equal(base.rows.find((r) => r.id === rulePointId('EVENT_NEWBIE', 'LATE'))!.value, -15);
  assert.equal(adv.rows.find((r) => r.id === rulePointId('EVENT_CHECK', 'PRESENT'))!.value, 1);
  assert.equal(base.rows.find((r) => r.id.endsWith(':PRESENT'))!.value, 0);
  assert.deepEqual(
    online.rows.map((r) => r.value),
    [-1, -3],
  );
  const changed = data.rules.map((r) =>
    r.scope === 'EVENT_CHECK' && r.rule_key === 'PRESENT' ? { ...r, points: 1.25 } : r,
  );
  assert.equal(
    ruleSetSectionsOf(changed).find((s) => s.id === 'conference-adv')!.rows[0].value,
    1.25,
  );
  const absent = ruleSetSectionsOf(
    data.rules.filter((r) => !(r.scope === 'STUDY' && r.rule_key === 'STUDY_CHINBA_PRESENT')),
    REQUIRED_RULE_KEYS,
  ).find((s) => s.id === 'study')!;
  assert.equal(absent.rows.find((r) => r.id.endsWith(':STUDY_CHINBA_PRESENT'))!.value, null);
});

test('서버 응답을 해석할 때 포장·필수 항목·중복·잘못된 점수를 거부한다', async () => {
  const { call, first } = await setup();
  const list = call<RuleSetList>('GET', BASE);
  const detail = call<RuleSetDetail>('GET', `${BASE}/${first.id}`);
  assert.deepEqual(readRuleSetList(list), list.data);
  assert.deepEqual(readRuleSetDetail(detail), detail.data);
  assert.deepEqual(
    readRuleSetList({ status: 200, data: { ...list.data, rule_sets: [] } }).rule_sets,
    [],
  );
  for (const response of [
    null,
    list.data,
    { status: 200, data: null },
    { status: 200, data: { ...list.data, required_rule_keys: [] } },
  ])
    assert.throws(() => readRuleSetList(response), error(200, 'INVALID_RESPONSE'));
  for (const patch of [
    { rules: [{ ...detail.data.rules[0], points: '1' }] },
    { rules: [detail.data.rules[0], detail.data.rules[0]] },
    { used_by_seasons: null },
  ])
    assert.throws(
      () => readRuleSetDetail({ status: 200, data: { ...detail.data, ...patch } }),
      error(200, 'INVALID_RESPONSE'),
    );
});

test('읽기 전용 계정은 조회만 하고 생성과 이름 변경은 거절된다', async () => {
  const { db, call, first } = await setup();
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES (6, 'SCORE_RULE_READ', 'GRANT', 1, '2026-12-23 09:00:00')`,
  );
  setSession(db, { adminId: 6 });
  assert.equal(call('GET', BASE).status, 200);
  assert.throws(
    () => call('PATCH', `${BASE}/${first.id}`, { name: '거절' }),
    error(403, 'ACCESS_DENIED'),
  );
  assert.throws(
    () => call('POST', BASE, { name: '거절', base_rule_set_id: first.id, rules: [] }),
    error(403, 'ACCESS_DENIED'),
  );
});

test('기존 개발 DB의 이름·배점·반기 참조를 지우지 않고 확장하며 0점도 유지한다', async () => {
  const SQL = await initSqlJs();
  const read = (name: string) => readFileSync(new URL(`../db/${name}`, import.meta.url), 'utf8');
  const db = createDatabase(SQL, read('schema.sql'), read('seed.sql'));
  execute(
    db,
    "UPDATE score_rules SET late_penalty = -2.25, study_pass_bonus = 0 WHERE id = 'rule-27'",
  );
  const previous = queryAll(db, 'SELECT * FROM score_rules');
  setSession(db, { adminId: 1 });
  const router = createRouter(scoreRuleRoutes);
  const list = router.dispatch(db, 'GET', BASE, undefined) as { data: RuleSetList };
  const active = list.data.rule_sets.find((row) => row.is_used_by_active_season)!;
  const saved = (
    router.dispatch(db, 'GET', `${BASE}/${active.id}`, undefined) as { data: RuleSetDetail }
  ).data;
  assert.equal(
    saved.rules.find((row) => row.scope === 'SESSION' && row.rule_key === 'LATE')!.points,
    -2.25,
  );
  assert.equal(
    saved.rules.find((row) => row.scope === 'STUDY' && row.rule_key === 'STUDY_COMPLETE')!.points,
    0,
  );
  assert.deepEqual(queryAll(db, 'SELECT * FROM score_rules'), previous);
});
