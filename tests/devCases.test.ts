/** 개발용 패널의 경우 바로가기(devCases.ts)가 시드에 실제로 있는 그룹, 회원, 회차를 가리키는지 본다. */
import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { DEV_CASES, devCasesOf, devCaseStorage, devCaseTitle } from '../src/shared/db/devCases';
import { devScenarioOf } from '../src/shared/db/devScenarios';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

const devDb = async () => createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);

test('바로가기의 그룹, 행사, 회원은 그 반기의 시드에 있고 글자에 적힌 이름과 같다', async () => {
  const db = await devDb();
  const targets = queryAll<{
    id: string;
    season_id: number;
    page: string;
    name: string;
    rounds: number;
    period: string | null;
  }>(
    db,
    `SELECT id, semester_cohort AS season_id, CASE group_type WHEN 'ADV' THEN 'att-adv' ELSE 'att-session' END AS page,
            team_name AS name, 16 AS rounds, NULL AS period FROM teams
     UNION ALL SELECT CAST(g.id AS TEXT), g.activity_season_id, 'att-study', g.name, g.planned_sessions, p.period_type
       FROM activity_group g JOIN season_period p ON p.id = g.season_period_id
     UNION ALL SELECT id, semester_cohort, 'att-events', title, 0, NULL FROM events`,
  );
  // 그룹이 없는 경우(점수 집계)는 반기 명단에서 찾는다.
  const people = queryAll<{
    target_id: string;
    season_id: number;
    member_id: number;
    name: string;
  }>(
    db,
    `SELECT x.target_id, x.season_id, x.member_id, m.name FROM (
       SELECT team_id AS target_id, 0 AS season_id, user_id AS member_id FROM team_members
       UNION ALL SELECT CAST(gm.group_id AS TEXT), 0, e.member_id FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id
       UNION ALL SELECT event_id, 0, user_id FROM event_attendees
       UNION ALL SELECT '', activity_season_id, member_id FROM member_enrollment
     ) x JOIN member m ON m.id = x.member_id`,
  );
  for (const item of DEV_CASES) {
    const title = devCaseTitle(item);
    if (item.targetId) {
      const target = targets.find((row) => row.id === item.targetId && row.page === item.page);
      assert.ok(target, title);
      assert.equal(target.season_id, item.seasonId, title);
      // 일반 행사 점수 집계는 행사 이름 대신 집계 카드 이름으로 안내한다.
      if (item.targetId !== 'evt_ex_general')
        assert.ok(item.where.includes(target.name.split(':')[0]), title);
      if (item.page !== 'att-events') assert.ok((item.week ?? 0) <= target.rounds, title);
      if (target.period) assert.equal(target.period, item.period, title);
    }
    for (const memberId of item.memberIds ?? []) {
      const person = people.find(
        (row) =>
          row.member_id === memberId &&
          (item.targetId ? row.target_id === item.targetId : row.season_id === item.seasonId),
      );
      assert.ok(person, `${title}: ${memberId}`);
      assert.ok(item.where.includes(person.name), `${title}: ${person.name}`);
    }
  }
});

test('바로가기 이름은 화면마다 겹치지 않고 가운뎃점을 쓰지 않는다', () => {
  const titles = DEV_CASES.map(devCaseTitle);
  assert.equal(new Set(titles).size, titles.length);
  assert.ok(DEV_CASES.every((item) => !`${item.label}${item.where}`.includes('·')));
});

test('시나리오 날짜에서 보이는 경우만 나온다', () => {
  const titlesOf = (id: string, today: string) =>
    devCasesOf(devScenarioOf(id), today).map(devCaseTitle);
  const correction = '26-2, 스터디: 정정 제출 검토 대기';
  const running = '26-2, 스터디: 13회차 진행 중';
  const notSubmitted = '26-2, ADV: 팀장 제출 전';
  assert.ok(titlesOf('today', '2026-12-31').includes(running));
  assert.ok(!titlesOf('today', '2026-12-31').includes(correction));
  assert.ok(titlesOf('study-correction', '2026-12-31').includes(correction));
  assert.ok(!titlesOf('26-2-vacation-study-end', '2026-08-23').includes(running));
  assert.ok(titlesOf('today', '2026-12-31').includes(notSubmitted));
  assert.ok(!titlesOf('27-1-start', '2027-01-04').includes(notSubmitted));
});

test('스터디 바로가기는 반기, 기간, 그룹, 회차를 화면이 읽는 저장값으로 맞춘다', () => {
  const item = DEV_CASES.find((row) => row.label === '스터디: 지각 제출 검토 대기');
  assert.ok(item);
  assert.deepEqual(devCaseStorage(item), [
    ['boaz_STUDY_cohort', '27', 'local'],
    ['boaz_STUDY_period', 'SEMESTER', 'session'],
    ['boaz_STUDY_selected_team', '42', 'local'],
    ['boaz_STUDY_week_semester', '5', 'local'],
  ]);
});

test('반기마다 ADV 팀, 스터디, 행사가 있고 종료 반기의 출결 주차는 모두 끝났다', async () => {
  const db = await devDb();
  for (const seasonId of [25, 26, 27]) {
    for (const sql of [
      "SELECT 1 FROM teams WHERE group_type = 'ADV' AND semester_cohort = ?",
      'SELECT 1 FROM activity_group WHERE activity_season_id = ?',
      'SELECT 1 FROM events WHERE semester_cohort = ?',
    ])
      assert.ok(queryAll(db, sql, [seasonId]).length > 0, `${seasonId}: ${sql}`);
  }
  assert.deepEqual(
    queryAll(db, "SELECT * FROM semester_weeks WHERE cohort IN (25, 26) AND status <> 'CLOSED'"),
    [],
  );
});
