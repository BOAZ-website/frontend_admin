import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { TeamListResponse } from '../src/entities/study-team/model/dto';
import type { AttendanceMetaResponse } from '../src/entities/attendance/model/dto';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { createRouter } from '../src/shared/api/mock/router';
import { commonRoutes } from '../src/shared/api/mock/routes/commonRoutes';
import { userRoutes } from '../src/shared/api/mock/routes/userRoutes';
import { eventRoutes } from '../src/shared/api/mock/routes/eventRoutes';
import { seasonRoutes } from '../src/shared/api/mock/routes/seasonRoutes';
import { teamRoutes } from '../src/shared/api/mock/routes/teamRoutes';

// 유저 DB + 행사 DB(앱과 같은 순서로 함께 올린다)
const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;
const router = createRouter([
  ...commonRoutes,
  ...userRoutes,
  ...teamRoutes,
  ...eventRoutes,
  ...seasonRoutes,
]);

async function freshDb() {
  const SQL = await initSqlJs();
  return createDatabase(SQL, schema, seed);
}

/** HOST 계정 id(운영진 계정과 같은 admin 표에 role = 'HOST'로 있다). */
const hostIdsOf = (db: Awaited<ReturnType<typeof freshDb>>) =>
  queryAll<{ id: number }>(db, "SELECT id FROM admin WHERE role = 'HOST' ORDER BY id").map(
    (row) => row.id,
  );
const operatorCountOf = (db: Awaited<ReturnType<typeof freshDb>>) =>
  queryAll<{ count: number }>(db, "SELECT COUNT(*) AS count FROM admin WHERE role <> 'HOST'")[0]
    .count;

test('현재 반기가 넘어가면 HOST 계정만 삭제하고 지난 팀·출결은 조회용으로 보존한다', async () => {
  const db = await freshDb();
  const oldTeams = router.dispatch(
    db,
    'GET',
    '/api/v1/study-teams?semester=26-2&period=all',
    undefined,
  ) as TeamListResponse;
  const oldRecordCount = queryAll<{ count: number }>(
    db,
    'SELECT COUNT(*) AS count FROM attendance_records',
  )[0].count;
  assert.ok(hostIdsOf(db).length > 0);

  router.dispatch(db, 'POST', '/api/v1/semesters', {
    cohort: 28,
    semester: '27-1',
    startDate: '2027-01-01',
    endDate: '2027-06-30',
    advTerm: 27,
    memberTerms: [27, 28],
  });
  router.dispatch(db, 'PATCH', '/api/v1/semesters/27-1', { isCurrent: true });

  assert.equal(hostIdsOf(db).length, 0);
  assert.equal(
    queryAll<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM attendance_records')[0].count,
    oldRecordCount,
  );
  const archived = router.dispatch(
    db,
    'GET',
    '/api/v1/study-teams?semester=26-2&period=all',
    undefined,
  ) as TeamListResponse;
  assert.deepEqual(
    archived.teams.map((team) => team.id),
    oldTeams.teams.map((team) => team.id),
  );
});

test('이미 현재인 반기를 다시 저장해도 HOST 계정은 삭제하지 않는다', async () => {
  const db = await freshDb();
  const before = hostIdsOf(db);

  router.dispatch(db, 'PATCH', '/api/v1/semesters/26-2', { isCurrent: true });

  assert.deepEqual(hostIdsOf(db), before);
});

test('반기 API가 다음 반기의 등록 여부를 내려주고 등록 뒤에는 중복 생성을 막는다', async () => {
  const db = await freshDb();
  const before = router.dispatch(
    db,
    'GET',
    '/api/v1/attendance/meta',
    undefined,
  ) as AttendanceMetaResponse;

  assert.equal(before.canCreateNextSemester, true);
  router.dispatch(db, 'POST', '/api/v1/semesters', {
    cohort: before.nextSemester.cohort,
    semester: before.nextSemester.semester,
    startDate: before.nextSemester.startDate,
    endDate: before.nextSemester.endDate,
    advTerm: before.nextSemester.advTerm,
    memberTerms: before.nextSemester.memberTerms,
  });

  const after = router.dispatch(
    db,
    'GET',
    '/api/v1/attendance/meta',
    undefined,
  ) as AttendanceMetaResponse;
  assert.equal(after.canCreateNextSemester, false);
  assert.equal(after.nextSemester.semester, before.nextSemester.semester);
});

test('반기 전환은 HOST 계정과 맡은 그룹 외의 데이터는 변경하지 않는다', async () => {
  const db = await freshDb();
  // HOST 계정은 admin 표에 있어 admin은 따로 본다(운영진 계정 수는 그대로여야 한다).
  // 맡은 그룹(admin_group_leader)은 현재 반기 팀 기준이라 반기를 넘기면 다시 만들어진다.
  const hostTables = new Set(['admin', 'admin_group_leader']);
  const operatorsBefore = operatorCountOf(db);
  const tables = queryAll<{ name: string }>(
    db,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  )
    .map(({ name }) => name)
    .filter((name) => !hostTables.has(name));
  const countsBefore = Object.fromEntries(
    tables.map((name) => [
      name,
      queryAll<{ count: number }>(db, `SELECT COUNT(*) AS count FROM ${name}`)[0].count,
    ]),
  );

  router.dispatch(db, 'POST', '/api/v1/semesters', {
    cohort: 28,
    semester: '27-1',
    startDate: '2027-01-01',
    endDate: '2027-06-30',
    advTerm: 27,
    memberTerms: [27, 28],
  });
  const countsAfterCreation = Object.fromEntries(
    tables.map((name) => [
      name,
      queryAll<{ count: number }>(db, `SELECT COUNT(*) AS count FROM ${name}`)[0].count,
    ]),
  );
  router.dispatch(db, 'PATCH', '/api/v1/semesters/27-1', { isCurrent: true });
  const countsAfterRollover = Object.fromEntries(
    tables.map((name) => [
      name,
      queryAll<{ count: number }>(db, `SELECT COUNT(*) AS count FROM ${name}`)[0].count,
    ]),
  );

  // 반기 생성 자체가 추가하는 기준 행은 전환 전에 생긴다. 전환은 그 외 테이블을 더 건드리지 않는다.
  assert.deepEqual(countsAfterRollover, countsAfterCreation);
  assert.ok(Object.keys(countsBefore).length > 0);
  assert.equal(hostIdsOf(db).length, 0);
  assert.equal(operatorCountOf(db), operatorsBefore);
  // 새 반기에는 아직 팀이 없어 지난 반기 팀의 맡은 그룹 연결이 남지 않는다.
  assert.equal(
    queryAll<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM admin_group_leader')[0].count,
    0,
  );
});

/** 반기 명단에 회원 한 명을 넣는다(ATT-19). 반기 id는 27-1의 BASE 기수 28이다. */
function enroll(db: Parameters<typeof router.dispatch>[0], memberId: string, role: 'BASE' | 'ADV') {
  router.dispatch(db, 'POST', '/api/v1/admin/attendance/seasons/28/enrollments', {
    enrollments: [{ member_id: memberId, season_role: role }],
  });
}

test('새 반기는 빈 회원 명단으로 시작하고 반기 API로 등록한 회원만 조회한다', async () => {
  const db = await freshDb();
  const currentUsers = router.dispatch(db, 'GET', '/api/v1/users?semester=26-2', undefined) as {
    id: string;
  }[];
  assert.ok(currentUsers.length > 0);

  router.dispatch(db, 'POST', '/api/v1/semesters', {
    cohort: 28,
    semester: '27-1',
    startDate: '2027-01-01',
    endDate: '2027-06-30',
    advTerm: 27,
    memberTerms: [27, 28],
  });
  // 종료 반기 명단은 고칠 수 없다(409 SEMESTER_LOCKED). 이 경로로 만든 반기는 종료 상태라 진행 예정으로 둔다.
  db.run('UPDATE cohorts SET is_preparing = 1 WHERE cohort = 28');
  assert.deepEqual(router.dispatch(db, 'GET', '/api/v1/users?semester=27-1', undefined), []);

  // 반기 명단 개별 등록(백엔드 ATT-19). 반기 id는 BASE 기수(28)다.
  enroll(db, 'u_27_01', 'ADV');
  enroll(db, 'u_28_01', 'BASE');
  assert.deepEqual(
    (router.dispatch(db, 'GET', '/api/v1/users?semester=27-1', undefined) as { id: string }[]).map(
      ({ id }) => id,
    ),
    ['u_28_01', 'u_27_01'],
  );

  // 이름은 동아리원 명단(회원 마스터)의 지금 값을 따른다(#83).
  db.run("UPDATE users SET name = '변경된 시스템 계정 이름' WHERE id = 'u_27_01'");
  assert.equal(
    (
      router.dispatch(db, 'GET', '/api/v1/users?semester=27-1', undefined) as {
        id: string;
        name: string;
      }[]
    ).find(({ id }) => id === 'u_27_01')?.name,
    '변경된 시스템 계정 이름',
  );
});

test('팀에는 해당 반기 명단에 등록된 회원만 추가할 수 있다', async () => {
  const db = await freshDb();
  router.dispatch(db, 'POST', '/api/v1/semesters', {
    cohort: 28,
    semester: '27-1',
    startDate: '2027-01-01',
    endDate: '2027-06-30',
    advTerm: 27,
    memberTerms: [27, 28],
  });
  // 종료 반기 명단은 고칠 수 없다(409 SEMESTER_LOCKED). 이 경로로 만든 반기는 종료 상태라 진행 예정으로 둔다.
  db.run('UPDATE cohorts SET is_preparing = 1 WHERE cohort = 28');
  enroll(db, 'u_28_01', 'BASE');
  // 미래 반기에는 팀을 만들 수 없으므로 먼저 현재 반기로 바꾼다. 활성화 전에 진행 반기(26-2)를 종료한다.
  // 종료는 마지막 주차가 끝나야 해서(ATT-10) 26-2의 마지막 주차를 지난 날짜로 둔다.
  db.run(
    "UPDATE season_week SET end_date = '2026-01-04' WHERE activity_season_id = 27 AND week_no = (SELECT MAX(week_no) FROM season_week WHERE activity_season_id = 27)",
  );
  router.dispatch(db, 'PATCH', '/api/v1/admin/attendance/seasons/27/archive', { confirm: true });
  router.dispatch(db, 'PATCH', '/api/v1/admin/attendance/seasons/28/activate', undefined);

  assert.throws(
    () =>
      router.dispatch(db, 'POST', '/api/v1/study-teams', {
        semester: '27-1',
        name: '새 반기 스터디',
        track: 'ANALYSIS',
        studyKind: 'GENERAL',
        period: '방학',
        memberIds: ['u_28_02'],
      }),
    /해당 반기 명단에 등록되지 않은 회원/,
  );
});

test('출결 핵심 데이터는 반기 외래 키로 직접 귀속된다', async () => {
  const db = await freshDb();
  const teamColumns = queryAll<{ name: string }>(db, 'PRAGMA table_info(teams)').map(
    ({ name }) => name,
  );
  const eventColumns = queryAll<{ name: string }>(db, 'PRAGMA table_info(events)').map(
    ({ name }) => name,
  );

  assert.ok(teamColumns.includes('semester_cohort'));
  assert.ok(eventColumns.includes('semester_cohort'));
  assert.equal(
    queryAll<{ count: number }>(
      db,
      'SELECT COUNT(*) AS count FROM teams WHERE semester_cohort IS NULL',
    )[0].count,
    0,
  );
  assert.equal(
    queryAll<{ count: number }>(
      db,
      'SELECT COUNT(*) AS count FROM events WHERE semester_cohort IS NULL',
    )[0].count,
    0,
  );
});

test('행사 API도 요청한 반기의 데이터만 반환한다', async () => {
  const db = await freshDb();
  router.dispatch(db, 'POST', '/api/v1/semesters', {
    cohort: 28,
    semester: '27-1',
    startDate: '2027-01-01',
    endDate: '2027-06-30',
    advTerm: 27,
    memberTerms: [27, 28],
  });
  db.run(`INSERT INTO events (
    id, semester_cohort, title, status, event_date, start_time, end_time,
    checkin_method, created_at
  ) VALUES ('future_event', 28, '다음 반기 행사', 'UPCOMING', '2027-01-02', '10:00', '11:00', 'MANUAL', '2027-01-01')`);

  const current = router.dispatch(db, 'GET', '/api/v1/events', undefined) as { id: string }[];
  const future = router.dispatch(db, 'GET', '/api/v1/events?semester=27-1', undefined) as {
    id: string;
  }[];

  assert.equal(
    current.some(({ id }) => id === 'future_event'),
    false,
  );
  assert.deepEqual(
    future.map(({ id }) => id),
    ['future_event'],
  );
});
