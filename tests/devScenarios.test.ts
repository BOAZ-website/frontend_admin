/**
 * 개발용 시점 시나리오(#290): 시드에 시나리오를 적용하면 반기 상태와 모집 기간이 그 시점 모양이 된다.
 */
import assert from 'node:assert/strict';
import test, { afterEach, mock } from 'node:test';

import initSqlJs from 'sql.js';

import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { applyDevScenario, DEV_SCENARIOS, devScenarioOf } from '../src/shared/db/devScenarios';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

const router = createRouter(MOCK_ROUTES);

async function devDb() {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  db.run(devSeedSql);
  return db;
}

/** 시나리오 날짜(없으면 고정한 오늘)로 Date를 고정하고 적용한다. */
async function applied(id: string, today = '2026-12-20') {
  const scenario = devScenarioOf(id);
  const date = scenario.date ?? today;
  mock.timers.enable({ apis: ['Date'], now: new Date(`${date}T12:00:00+09:00`) });
  const db = await devDb();
  applyDevScenario(db, scenario, date, router.dispatch);
  return db;
}

const seasonStatus = (db: Awaited<ReturnType<typeof devDb>>) =>
  Object.fromEntries(
    queryAll<{ name: string; status: string }>(db, 'SELECT name, status FROM activity_season').map(
      (row) => [row.name, row.status],
    ),
  );

const recruitment29 = (db: Awaited<ReturnType<typeof devDb>>) =>
  queryAll<{ start_date: string; end_date: string }>(
    db,
    'SELECT start_date, end_date FROM recruitment WHERE term = 29',
  )[0];

afterEach(() => mock.timers.reset());

test('시나리오 ID는 겹치지 않고, 없는 ID는 실제 오늘 시나리오가 된다', () => {
  assert.equal(new Set(DEV_SCENARIOS.map((scenario) => scenario.id)).size, DEV_SCENARIOS.length);
  assert.equal(devScenarioOf('없는-시나리오').id, 'today');
  assert.equal(devScenarioOf(null).id, 'today');
});

test('모든 시나리오는 시드에 오류 없이 적용된다', async () => {
  for (const scenario of DEV_SCENARIOS) {
    await assert.doesNotReject(applied(scenario.id), scenario.id);
    mock.timers.reset();
  }
});

test('정정 제출 시나리오는 26-2 분석 부문 A조 2회차 하나를 승인 대기로 둔다', async () => {
  const pendingRounds = (db: Awaited<ReturnType<typeof devDb>>) =>
    queryAll<{ group_id: number; round_no: number }>(
      db,
      "SELECT group_id, round_no FROM attendance_submission WHERE status = 'PENDING' ORDER BY id",
    );
  const before = pendingRounds(await applied('today'));
  mock.timers.reset();
  const added = pendingRounds(await applied('study-correction')).filter(
    (row) => !before.some((b) => b.group_id === row.group_id && b.round_no === row.round_no),
  );
  assert.deepEqual(added, [{ group_id: 1, round_no: 2 }]);
});

test('새 반기 시작은 26-2를 끝내고 27-1을 진행 중으로 둔다', async () => {
  const db = await applied('27-1-start');
  const status = seasonStatus(db);
  assert.equal(status['26-2'], 'ARCHIVED');
  assert.equal(status['27-1'], 'ACTIVE');
});

test('반기 종료 직후는 26-2가 아직 진행 중이고 27-1은 진행 예정이다', async () => {
  const status = seasonStatus(await applied('26-2-ended'));
  assert.equal(status['26-2'], 'ACTIVE');
  assert.equal(status['27-1'], 'DRAFT');
});

test('모집 중이면 오늘이 접수 기간 안이고, 모집 마감 다음 날이면 접수가 어제 끝났다', async () => {
  const open = recruitment29(await applied('today', '2026-12-20'));
  assert.equal(open.start_date, '2026-12-10T00:00:00');
  assert.equal(open.end_date, '2027-01-09T23:59:59');
  mock.timers.reset();
  const closed = recruitment29(await applied('recruitment-closed', '2026-12-20'));
  assert.equal(closed.end_date, '2026-12-19T23:59:59');
});

test('스터디 시나리오 날짜는 시드의 26-2 방학 기간 끝, 학기 스터디 시작일과 같다', async () => {
  const db = await devDb();
  const season = queryAll<{ semester_study_start_on: string; vacation_end: string }>(
    db,
    `SELECT s.semester_study_start_on, p.end_date AS vacation_end
       FROM activity_season s JOIN season_period p ON p.activity_season_id = s.id AND p.period_type = 'VACATION'
      WHERE s.name = '26-2'`,
  )[0];
  assert.equal(devScenarioOf('26-2-vacation-study-end').date, season.vacation_end);
  assert.equal(devScenarioOf('26-2-semester-study-start').date, season.semester_study_start_on);
});

test('휴동 주 시나리오 날짜는 26-2의 쉬는 주차 안이다', async () => {
  const db = await devDb();
  const date = devScenarioOf('26-2-void-week').date;
  const voidWeeks = queryAll<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM season_week w JOIN activity_season s ON s.id = w.activity_season_id
      WHERE s.name = '26-2' AND w.is_void = 1 AND ? BETWEEN w.start_date AND w.end_date`,
    [date],
  )[0];
  assert.equal(voidWeeks.n, 1);
});

test('모집 마감일이면 접수가 오늘 23:59:59에 끝난다', async () => {
  const last = recruitment29(await applied('recruitment-last-day', '2026-12-20'));
  assert.equal(last.end_date, '2026-12-20T23:59:59');
});

test('어느 시나리오에서도 모집 중인 공고는 하나 이하이다', async () => {
  for (const scenario of DEV_SCENARIOS) {
    const today = scenario.date ?? '2026-12-20';
    const db = await applied(scenario.id, today);
    const active = queryAll<{ term: number }>(
      db,
      'SELECT term FROM recruitment WHERE start_date <= ? AND ? <= end_date',
      [`${today}T12:00:00`, `${today}T12:00:00`],
    );
    assert.ok(active.length <= 1, `${scenario.id}: ${active.map((row) => row.term).join(', ')}`);
    mock.timers.reset();
  }
});

test('날짜가 있는 시나리오에는 그 날짜 뒤의 감사 로그와 끝난 행사가 없다', async () => {
  for (const scenario of DEV_SCENARIOS.filter((item) => item.date)) {
    const date = scenario.date ?? '';
    const db = await applied(scenario.id);
    const futureLogs = queryAll<{ n: number }>(
      db,
      'SELECT COUNT(*) AS n FROM audit_log WHERE occurred_at > ?',
      [`${date} 23:59:59`],
    )[0];
    const finishedLater = queryAll<{ n: number }>(
      db,
      "SELECT COUNT(*) AS n FROM events WHERE status = 'FINISHED' AND event_date > ?",
      [date],
    )[0];
    assert.equal(futureLogs.n, 0, scenario.id);
    assert.equal(finishedLater.n, 0, scenario.id);
    mock.timers.reset();
  }
});

test('날짜가 있는 시나리오에는 그 날짜 뒤의 스터디 회차, 출결, 제출이 없고 그날까지의 기록은 남는다', async () => {
  for (const scenario of DEV_SCENARIOS.filter((item) => item.date)) {
    const date = scenario.date ?? '';
    const seed = await devDb();
    const db = await applied(scenario.id);
    const roundsSql = 'SELECT id FROM study_round WHERE held_on <= ? ORDER BY id';
    const submissionsSql =
      "SELECT id FROM attendance_submission WHERE date(submitted_at, '+9 hours') <= ? ORDER BY id";
    // 날짜 뒤의 것만 사라지므로, 남은 전체가 시드의 그날까지와 같다.
    assert.deepEqual(
      queryAll(db, 'SELECT id FROM study_round ORDER BY id'),
      queryAll(seed, roundsSql, [date]),
      scenario.id,
    );
    assert.deepEqual(
      queryAll(db, 'SELECT id FROM attendance_submission ORDER BY id'),
      queryAll(seed, submissionsSql, [date]),
      scenario.id,
    );
    assert.deepEqual(
      queryAll(db, 'SELECT id FROM submission_item WHERE held_on > ?', [date]),
      [],
      scenario.id,
    );
    assert.deepEqual(queryAll(db, 'PRAGMA foreign_key_check'), [], scenario.id);
    mock.timers.reset();
  }
});

test('날짜가 있는 시나리오에는 그 날짜 뒤에 제출한 ADV 주차의 출결과 정정 이력이 없다', async () => {
  const idsSql = (table: string) =>
    `SELECT r.id FROM ${table} r JOIN attendance_session a ON a.id = r.session_id
       LEFT JOIN attendance_submission s ON s.group_id = a.group_id AND s.week_id = a.week_id AND s.round_no IS NULL
      WHERE a.activity_type = 'ADV' AND (s.id IS NULL OR date(s.submitted_at, '+9 hours') <= ?) ORDER BY r.id`;
  for (const scenario of DEV_SCENARIOS.filter((item) => item.date)) {
    const date = scenario.date ?? '';
    const seed = await devDb();
    const db = await applied(scenario.id);
    for (const table of ['attendance_record', 'attendance_record_history'])
      assert.deepEqual(
        queryAll(
          db,
          `SELECT id FROM ${table} WHERE session_id IN
             (SELECT id FROM attendance_session WHERE activity_type = 'ADV') ORDER BY id`,
        ),
        queryAll(seed, idsSql(table), [date]),
        `${scenario.id}: ${table}`,
      );
    mock.timers.reset();
  }
});
