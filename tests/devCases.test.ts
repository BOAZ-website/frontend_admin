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
    `SELECT id, semester_cohort AS season_id, 'att-session' AS page, '' AS name, 16 AS rounds, NULL AS period
       FROM base_tracks
     UNION ALL SELECT CAST(id AS TEXT), activity_season_id, 'att-adv', name, 16, NULL
       FROM activity_group WHERE group_type = 'ADV_TEAM'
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
       SELECT team_id AS target_id, 0 AS season_id, user_id AS member_id FROM base_track_members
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
  const correction = '26-2, 스터디: 정정 제출 승인 대기';
  const running = '26-2, 스터디: 13회차 진행 중';
  const notSubmitted = '26-2, ADV: 팀장 제출 전';
  assert.ok(titlesOf('today', '2026-12-31').includes(running));
  assert.ok(!titlesOf('today', '2026-12-31').includes(correction));
  assert.ok(titlesOf('study-correction', '2026-12-31').includes(correction));
  assert.ok(!titlesOf('26-2-vacation-study-end', '2026-08-23').includes(running));
  assert.ok(titlesOf('today', '2026-12-31').includes(notSubmitted));
  // 26-2가 끝난 뒤에는 진행 중, 승인 대기, 제출 여부 표시처럼 진행 반기에서만 보이는 경우가 없다.
  const ended = titlesOf('27-1-start', '2027-01-04');
  for (const title of [
    notSubmitted,
    running,
    '26-2, 스터디: 모두 승인 전',
    '26-2, 스터디: 지각 제출 승인 대기',
    '26-2, ADV: 팀장 제출 완료',
  ]) {
    assert.ok(titlesOf('today', '2026-12-31').includes(title), title);
    assert.ok(!ended.includes(title), title);
  }
});

test('ADV 바로가기는 그 팀의 ADV 기수를 저장값으로 쓴다', async () => {
  const db = await devDb();
  const items = DEV_CASES.filter((item) => item.page === 'att-adv');
  assert.ok(items.length > 0);
  for (const item of items) {
    const team = queryAll<{ adv_term: number }>(
      db,
      `SELECT s.adv_term FROM activity_group g JOIN activity_season s ON s.id = g.activity_season_id
        WHERE g.id = ?`,
      [item.targetId ?? ''],
    )[0];
    const saved = devCaseStorage(item).find(([key]) => key === 'boaz_ADV_cohort');
    assert.equal(saved?.[1], String(team.adv_term), devCaseTitle(item));
  }
});

test('행사 바로가기는 반기를 고르라고 안내한다', () => {
  for (const item of DEV_CASES.filter((row) => row.page === 'att-events'))
    assert.match(item.where, /^\d\d-\d 반기를 고르고 /, devCaseTitle(item));
});

test('그룹이 없는 스터디 바로가기는 총 점수 집계를 전체 보기로 연다', () => {
  const item = DEV_CASES.find((row) => row.label === '스터디: 방학 스터디 미참여');
  assert.ok(item);
  assert.deepEqual(devCaseStorage(item), [
    ['boaz_STUDY_cohort', '25', 'local'],
    ['boaz_STUDY_period', 'VACATION', 'session'],
    ['boaz_STUDY_selected_team', 'ALL', 'local'],
    ['boaz_STUDY_week_vacation', '0', 'local'],
    ['boaz_study_score_view', 'ALL', 'session'],
  ]);
});

test('스터디 바로가기는 반기, 기간, 그룹, 회차를 화면이 읽는 저장값으로 맞춘다', () => {
  const item = DEV_CASES.find((row) => row.label === '스터디: 지각 제출 승인 대기');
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
      "SELECT 1 FROM activity_group WHERE group_type = 'ADV_TEAM' AND activity_season_id = ?",
      "SELECT 1 FROM activity_group WHERE group_type = 'STUDY' AND activity_season_id = ?",
      'SELECT 1 FROM events WHERE semester_cohort = ?',
    ])
      assert.ok(queryAll(db, sql, [seasonId]).length > 0, `${seasonId}: ${sql}`);
  }
  assert.deepEqual(
    queryAll(db, "SELECT * FROM semester_weeks WHERE cohort IN (25, 26) AND status <> 'CLOSED'"),
    [],
  );
});

test('아직 시작하지 않은 주차의 BASE, ADV 출결은 모두 미정이다', async () => {
  const db = await devDb();
  assert.deepEqual(
    queryAll(
      db,
      `SELECT r.member_id, r.week_id FROM attendance_records r
         JOIN (SELECT id, semester_cohort FROM base_tracks
               UNION ALL SELECT CAST(id AS TEXT), activity_season_id FROM activity_group) t ON t.id = r.team_id
         JOIN semester_weeks w ON w.cohort = t.semester_cohort AND w.week_id = r.week_id
        WHERE w.status = 'UPCOMING' AND r.status <> 'unmarked'`,
    ),
    [],
  );
});
