import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { AttendanceOverview } from '../src/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { adminAccountRoutes } from '../src/shared/api/mock/routes/adminAccountRoutes';
import { attendanceOverviewRoutes } from '../src/shared/api/mock/routes/attendanceOverviewRoutes';
import {
  seasonScoreRoutes,
  seedArchivedSeasonScores,
} from '../src/shared/api/mock/routes/seasonScoreRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

const SEASON = '/api/v1/admin/attendance/seasons/27';

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter([
    ...attendanceOverviewRoutes,
    ...seasonScoreRoutes,
    ...adminAccountRoutes,
  ]);
  const get = <T>(path: string) =>
    (router.dispatch(db, 'GET', path, undefined) as { data: T }).data;
  const loginAs = (accountId: number) =>
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId });
  return { db, get, loginAs };
}

test('ATT-79 gives BASE and ADV week columns and rows sorted by role, term desc, name', async () => {
  const { get, loginAs } = await setup();
  loginAs(1);
  const { columns, rows } = get<AttendanceOverview>(`${SEASON}/overview?season_role=BASE,ADV`);
  assert.ok(columns.length > 0);
  assert.ok(
    columns.every((column) => column.column_key === `${column.activity_type}:${column.week_id}`),
  );
  assert.deepEqual([...new Set(columns.map((column) => column.activity_type))], ['BASE', 'ADV']);
  assert.ok(rows.some((row) => row.season_role === 'BASE'));
  assert.ok(rows.some((row) => row.season_role === 'ADV'));
  assert.deepEqual(
    rows.map((row) => row.enrollment_id),
    [...rows]
      .sort(
        (a, b) =>
          Number(a.season_role === 'ADV') - Number(b.season_role === 'ADV') ||
          b.term - a.term ||
          a.name.localeCompare(b.name, 'ko'),
      )
      .map((row) => row.enrollment_id),
  );
  for (const row of rows) {
    assert.deepEqual(
      row.cells.map((cell) => cell.column_key),
      columns.map((column) => column.column_key),
    );
    // 자기 구분의 열만 대상이다.
    assert.ok(
      row.cells.every((cell) => cell.is_applicable === cell.column_key.startsWith(row.season_role)),
    );
  }
  const vacation = get<AttendanceOverview>(`${SEASON}/overview?period_type=VACATION`).columns;
  assert.ok(vacation.length > 0 && vacation.length < columns.length);
  assert.ok(vacation.every((column) => column.period_type === 'VACATION'));
  assert.throws(
    () => get(`${SEASON}/overview?season_role=UNKNOWN`),
    (error) => error instanceof ApiError && error.code === 'INVALID_PARAMETER_TYPE',
  );
});

test('ATT-79 gives a parallel member both tracks in one BASE cell', async () => {
  const { get, loginAs } = await setup();
  loginAs(1);
  const { rows } = get<AttendanceOverview>(`${SEASON}/overview?activity_type=BASE`);
  const member = rows.find((row) => row.member_id === 71)!;
  assert.equal(member.track, 'ANALYSIS');
  assert.equal(member.parallel_track, 'ENGINEERING');
  assert.deepEqual(
    member.cells
      .slice(0, 3)
      .map((cell) => [cell.status, cell.parallel?.track, cell.parallel?.status]),
    [
      ['PRESENT', 'ENGINEERING', 'PRESENT'],
      ['PRESENT', 'ENGINEERING', 'LATE'],
      [null, 'ENGINEERING', null],
    ],
  );
  // 집계는 두 부문을 합쳐 센다.
  assert.deepEqual([member.summaries[0]?.present_count, member.summaries[0]?.late_count], [3, 1]);
  assert.ok(
    rows
      .filter((row) => !row.parallel_track)
      .every((row) => row.cells.every((cell) => cell.parallel === null)),
  );
  // 부문 필터는 그 부문을 병행하는 회원도 포함한다.
  assert.ok(
    get<AttendanceOverview>(`${SEASON}/overview?track=ENGINEERING`).rows.some(
      (row) => row.member_id === 71,
    ),
  );
});

test('ATT-79 score matches ATT-72 and is null without ATTENDANCE_SCORE_READ', async () => {
  const { db, get, loginAs } = await setup();
  loginAs(1);
  const scoreOf = new Map(
    get<SeasonScores>(`${SEASON}/scores`).rows.map((row) => [row.enrollment_id, row]),
  );
  const { rows } = get<AttendanceOverview>(`${SEASON}/overview`);
  const scored = rows.filter((row) => row.score !== null);
  assert.ok(scored.length > 0);
  assert.ok(scored.some((row) => row.score!.study_leader_bonus + row.score!.chinba_bonus > 0));
  for (const row of scored) {
    const score = row.score!;
    assert.equal(score.total_score, scoreOf.get(row.enrollment_id)!.total_score);
    assert.equal(score.real_score, score.session_score + score.event_score + score.study_score);
    assert.equal(
      score.total_score,
      score.real_score + score.study_leader_bonus + score.chinba_bonus,
    );
  }
  db.run(
    "INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES (4, 'ATTENDANCE_SCORE_READ', 'REVOKE', 1, '2026-12-27 00:00:00')",
  );
  loginAs(4);
  const withoutScore = get<AttendanceOverview>(`${SEASON}/overview`).rows;
  assert.ok(withoutScore.length > 0);
  assert.ok(withoutScore.every((row) => row.score === null));
});

test('본래 부문 칸은 병행을 해제해도 본래 부문 팀의 출결이고, 부문이 바뀐 회원의 출결도 점수에 들어간다', async () => {
  const { db, get, loginAs } = await setup();
  loginAs(1);
  const statusesOf = (season: number, memberId: number) =>
    get<AttendanceOverview>(`/api/v1/admin/attendance/seasons/${season}/overview`)
      .rows.find((row) => row.member_id === memberId)
      ?.cells.map((cell) => cell.status);

  // 회원 78은 시각화(본래)와 분석(병행) BASE 팀에 모두 들어 있다.
  const own = statusesOf(27, 78);
  db.run(
    'UPDATE member_enrollment SET parallel_track = NULL WHERE member_id = 78 AND activity_season_id = 27',
  );
  assert.deepEqual(statusesOf(27, 78), own);

  // 회원 15는 지금 엔지니어링이지만 26 반기에는 분석 BASE 팀이었다.
  seedArchivedSeasonScores(db);
  const present = statusesOf(26, 15)?.filter((status) => status === 'PRESENT').length;
  assert.ok(present);
  assert.equal(
    get<SeasonScores>('/api/v1/admin/attendance/seasons/26/scores').rows.find(
      (row) => row.member_id === 15,
    )?.attendance.present_count,
    present,
  );
});
