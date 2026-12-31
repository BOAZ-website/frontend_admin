import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { regularRuleNotes } from '../src/entities/score-rule/model/attendanceScore';
import { getActiveRule, getRuleForDate } from '../src/entities/score-rule/model/lib';
import { ruleSectionsOf, searchRuleSections } from '../src/entities/score-rule/model/ruleSections';
import type { ScoreRule } from '../src/entities/score-rule/model/types';
import { createRouter } from '../src/shared/api/mock/router';
import { scoreRuleRoutes } from '../src/shared/api/mock/routes/scoreRuleRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';

test('규칙 검색은 항목·조건이 맞는 행만 남기고, 절 제목이 맞으면 그 절을 모두 보인다', () => {
  const sections = ruleSectionsOf({} as ScoreRule);
  assert.deepEqual(searchRuleSections(sections, '  '), sections);
  assert.deepEqual(
    searchRuleSections(sections, '최초 가입').flatMap((section) => section.rows.map((r) => r.item)),
    ['기본 활동점수'],
  );
  assert.deepEqual(searchRuleSections(sections, '출결 및 기본 감점'), [sections[0]]);
  assert.deepEqual(searchRuleSections(sections, '없는 항목'), []);
});

test('날짜에 해당하는 최신 규칙을 적용하고 초안은 제외한다', () => {
  const draft = { version: 2, status: 'DRAFT', startDate: '2026-01-01' } as ScoreRule;
  const active = {
    version: 1,
    status: 'ACTIVE',
    startDate: '2026-01-01',
    endDate: null,
  } as ScoreRule;
  assert.equal(getRuleForDate([draft, active], '2026-10-02'), active);
  assert.equal(getRuleForDate([], '2026-10-02'), undefined);
});

test('머리글 배점 설명은 규칙 값을 쓰고 값이 없으면 기본 배점을 쓴다', () => {
  assert.deepEqual(regularRuleNotes({} as ScoreRule), {
    late: '기본 -1',
    lateBundle: '(3회 -4)',
    earlyLeave: '기본 -1',
    lateOrEarlyLeave: '기본 -1',
    absent: '기본 -3',
    unexcusedAbsent: '무단 -4',
  });
  const changed = regularRuleNotes({
    latePenalty: -2,
    absentPenalty: -5,
    unexcusedLatesPerAbsence: 2,
    unexcusedLatePenalty: -6,
  } as ScoreRule);
  assert.equal(changed.late, '기본 -2');
  assert.equal(changed.lateBundle, '(2회 -6)');
  assert.equal(changed.absent, '기본 -5');
  assert.equal(changed.lateOrEarlyLeave, '지각 -2, 조퇴 -1');
});

test('규칙 정보 수정은 제목과 기간을 저장하고 배점은 유지한다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(scoreRuleRoutes);
  const rules = router.dispatch(db, 'GET', '/api/v1/score-rules', undefined) as ScoreRule[];
  const rule = rules[0];
  assert.ok(rule.id);

  router.dispatch(db, 'PATCH', `/api/v1/score-rules/${rule.id}`, {
    name: '새 규칙 제목',
    startDate: '2026-07-05',
    endDate: null,
  });

  const saved = router.dispatch(
    db,
    'GET',
    `/api/v1/score-rules/${rule.id}`,
    undefined,
  ) as ScoreRule;
  assert.equal(saved.name, '새 규칙 제목');
  assert.equal(saved.startDate, '2026-07-05');
  assert.equal(saved.endDate, null);
  assert.equal(saved.description, rule.description);
  assert.equal(saved.absentPenalty, rule.absentPenalty);
  const previous = router.dispatch(
    db,
    'GET',
    '/api/v1/score-rules/rule-26',
    undefined,
  ) as ScoreRule;
  assert.equal(previous.endDate, '2026-07-04');
});

test('새 버전을 만들면 이전 버전은 새 시작일 전날에 종료되고 새 버전은 진행 중이다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(scoreRuleRoutes);
  const created = router.dispatch(db, 'POST', '/api/v1/score-rules', {
    term: 27,
    name: 'Version 4',
    startDate: '2026-10-05',
    endDate: null,
  }) as ScoreRule;
  const previous = router.dispatch(
    db,
    'GET',
    '/api/v1/score-rules/rule-27',
    undefined,
  ) as ScoreRule;

  assert.equal(created.endDate, null);
  assert.equal(created.status, 'ACTIVE');
  assert.equal(created.absentPenalty, 0);
  assert.equal(previous.endDate, '2026-10-04');
  assert.equal(previous.status, 'INACTIVE');
});

test('같은 날 규칙을 두 번 만들면 나중 규칙이 적용되고, 이전 규칙보다 앞선 시작일은 400이다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(scoreRuleRoutes);
  const create = (name: string, startDate: string) =>
    router.dispatch(db, 'POST', '/api/v1/score-rules', {
      term: 27,
      name,
      startDate,
      endDate: null,
    }) as ScoreRule;
  const first = create('첫 규칙', '2026-10-05');
  const second = create('둘째 규칙', '2026-10-05');

  const rules = router.dispatch(db, 'GET', '/api/v1/score-rules', undefined) as ScoreRule[];
  const closed = rules.find((rule) => rule.id === first.id);
  assert.equal(closed?.status, 'INACTIVE');
  assert.equal(closed?.endDate, '2026-10-05');
  assert.equal(getActiveRule(rules)?.id, second.id);
  assert.equal(getRuleForDate(rules, '2026-10-05')?.id, second.id);
  assert.throws(() => create('앞선 규칙', '2026-10-04'), { status: 400 });
});
