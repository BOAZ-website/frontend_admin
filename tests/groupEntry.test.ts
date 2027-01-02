import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { SubmitWeekResponse } from '../src/entities/attendance/model/dto';
import type { TeamAttendanceDto } from '../src/entities/study-team/model/dto';
import { ApiError } from '../src/shared/api/apiError';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { clearSession } from '../src/shared/api/mock/session';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';
import { setGroupLeader } from './groupApi';

// 출결 입력 탭의 담당 그룹 판정: 백엔드 HOST 계정·그룹 리더 설계문서 2026-11-06판 5.3·5.5.
// ADV는 옛 주차 경로(groupEntry.ts), 스터디는 그룹장 경로(ATT-67~71, studyAttendanceRoutes.ts)로 판정한다.

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// 시드: 4번 boaz_ops_1(운영지원팀), 6번 boaz_plan_1(기획팀, 출결 입력 권한 없음).
// HOST 101 host_c(45, 4번 스터디 팀장), 102 host_adv_ana1(46, 101번 ADV 팀과 5번 스터디 팀장).
// 현재 반기(26-2)는 1~2주차 종료, 3주차 진행 중, 4주차부터 진행 예정이다.
const OPS_ID = 4;
const PLANNER_ID = 6;
const HOST_STUDY_C = 101;
const HOST_ADV_T1 = 102;
const OPEN_WEEK = 3;
const CLOSED_WEEK = 2;

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  // 오늘 날짜와 상관없이 현재 반기의 방학·학기 스터디가 모두 진행 중이게 한다.
  execute(db, "UPDATE season_period SET end_date = '2999-12-31'");
  const router = createRouter(MOCK_ROUTES);
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  const actAs = (accountId: number) => call('PUT', '/api/v1/mock/admin-session', { accountId });
  const leaderPath = '/api/v1/admin/attendance/leader/groups';
  const roundPath = (groupId: number) => `${leaderPath}/${groupId}/rounds/1/submission`;
  const readStudy = (groupId: number) => call('GET', roundPath(groupId));
  const saveStudy = (groupId: number) => call('PUT', roundPath(groupId), {});
  const leaderStudyIds = () =>
    call<{ data: { group_id: number; group_type: string }[] }>('GET', leaderPath)
      .data.filter((group) => group.group_type === 'STUDY')
      .map((group) => group.group_id);
  const saveAdv = (teamId: string, week: number) =>
    call('PUT', `/api/v1/adv-teams/${teamId}/weeks/${week}/attendance`, { records: [] });
  const ADV_ATTENDANCE = '/api/v1/adv-teams/attendance';
  const entryTeams = () => call<TeamAttendanceDto[]>('GET', `${ADV_ATTENDANCE}?scope=entry`);
  return { db, call, actAs, readStudy, saveStudy, saveAdv, entryTeams, leaderStudyIds };
}

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

// ── 쓰기(제출·저장) ───────────────────────────────────────────────

test('모든 그룹 권한(운영지원팀)은 담당 그룹·마감 제한 없이 입력한다', async () => {
  const { actAs, saveAdv } = await setup();
  actAs(OPS_ID);

  assert.doesNotThrow(() => saveAdv('101', OPEN_WEEK));
  assert.doesNotThrow(() => saveAdv('101', CLOSED_WEEK));
});

/** ADV 팀장이 1주차부터 입력할 수 있게 해 마감 판정만 남긴다. */
const openLeaderEntry = (db: Awaited<ReturnType<typeof setup>>['db']) =>
  execute(db, 'UPDATE cohorts SET adv_leader_entry_from_week_no = 1 WHERE is_current = 1');

test('HOST는 본인이 팀장인 진행 중 그룹의 마감 전 주차에 입력하고 제출한다', async () => {
  const { db, call, actAs, readStudy, saveAdv, entryTeams } = await setup();
  openLeaderEntry(db);
  actAs(HOST_ADV_T1);

  assert.doesNotThrow(() => saveAdv('101', OPEN_WEEK));
  const memberId = entryTeams()[0].members[0].id;
  assert.doesNotThrow(() =>
    call('POST', `/api/v1/adv-teams/101/weeks/${OPEN_WEEK}/submit`, {
      records: [{ memberId, status: 'present' }],
    }),
  );
  // 스터디 제출(ATT-71)이 저장되는 것은 studyAttendanceRoutes.test.ts가 본다.
  actAs(HOST_STUDY_C);
  assert.doesNotThrow(() => readStudy(4));
});

test('HOST가 마감된 주차를 고치면 409 WEEK_CLOSED다', async () => {
  const { db, actAs, saveAdv } = await setup();
  openLeaderEntry(db);
  actAs(HOST_ADV_T1);

  expectApiError(() => saveAdv('101', CLOSED_WEEK), 409, 'WEEK_CLOSED');
});

test('HOST가 다른 그룹에 입력하면 403이다', async () => {
  const { db, actAs, saveStudy, saveAdv } = await setup();
  openLeaderEntry(db);
  actAs(HOST_STUDY_C);
  expectApiError(() => saveStudy(5), 403, 'ACCESS_DENIED');

  actAs(HOST_ADV_T1);
  expectApiError(() => saveAdv('102', OPEN_WEEK), 403, 'ACCESS_DENIED');
});

test('팀장에서 해임된 HOST는 그 그룹에 입력할 수 없다', async () => {
  const { db, actAs, saveStudy } = await setup();
  setGroupLeader(db, 4, 78);
  actAs(HOST_STUDY_C);

  expectApiError(() => saveStudy(4), 403, 'ACCESS_DENIED');
});

test('기간이 끝난 스터디도 반기가 진행 중이면 팀장의 담당 권한이 남는다(ATT-70)', async () => {
  const { db, actAs, saveStudy } = await setup();
  execute(
    db,
    "UPDATE season_period SET start_date = '2000-01-01', end_date = '2000-01-02' WHERE period_type = 'SEMESTER'",
  );
  actAs(HOST_STUDY_C);

  // 권한 검사를 지나 요청 본문 검사에서 멈춘다.
  expectApiError(() => saveStudy(4), 400, 'MISSING_PARAMETER');
});

test('담당 그룹 권한을 계정 예외로 회수하면 팀장이어도 입력할 수 없다', async () => {
  const { db, actAs, saveStudy } = await setup();
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at)
     VALUES (?, 'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE', 'REVOKE', ?, '2026-11-08')`,
    [HOST_STUDY_C, OPS_ID],
  );
  actAs(HOST_STUDY_C);

  expectApiError(() => saveStudy(4), 403, 'ACCESS_DENIED');
});

test('출결 입력 권한이 없는 운영진은 403, 로그인하지 않았으면 401이다', async () => {
  const { db, actAs, saveStudy } = await setup();
  actAs(PLANNER_ID);
  expectApiError(() => saveStudy(4), 403, 'ACCESS_DENIED');

  clearSession(db);
  expectApiError(() => saveStudy(4), 401, 'TOKEN_NOT_FOUND');
});

test('ADV 팀장은 반기의 팀장 입력 시작 주차부터 입력한다(기본 4주차)', async () => {
  const { db, actAs, saveAdv } = await setup();
  actAs(HOST_ADV_T1);

  expectApiError(() => saveAdv('101', OPEN_WEEK), 409, 'LEADER_ENTRY_NOT_OPEN');

  execute(db, 'UPDATE cohorts SET adv_leader_entry_from_week_no = ? WHERE is_current = 1', [
    OPEN_WEEK,
  ]);
  assert.doesNotThrow(() => saveAdv('101', OPEN_WEEK));
});

test('ADV 팀장 입력 시작 주차를 비우면(null) 팀장 입력이 열리지 않는다(ATT-04)', async () => {
  const { db, actAs, saveAdv } = await setup();
  actAs(HOST_ADV_T1);

  execute(db, 'UPDATE cohorts SET adv_leader_entry_from_week_no = NULL WHERE is_current = 1');
  expectApiError(() => saveAdv('101', OPEN_WEEK), 409, 'LEADER_ENTRY_NOT_OPEN');
});

// ── 그룹 목록(scope=entry) ────────────────────────────────────────

test('출결 입력 탭 목록: HOST에게는 본인이 팀장인 진행 중 그룹만 보인다', async () => {
  const { db, actAs, entryTeams, leaderStudyIds, readStudy } = await setup();
  actAs(HOST_ADV_T1);

  const teams = entryTeams();
  assert.deepEqual(
    teams.map((team) => team.teamId),
    ['101'],
  );
  assert.ok(teams[0].members.length > 0 && teams[0].sessions.length > 0);
  assert.deepEqual(leaderStudyIds(), [5]);
  assert.doesNotThrow(() => readStudy(5));

  execute(
    db,
    "UPDATE season_period SET start_date = '2000-01-01', end_date = '2000-01-02' WHERE period_type = 'SEMESTER'",
  );
  // 운영 기간이 끝나도 반기가 진행 중이면 담당 권한은 남는다(ATT-70).
  assert.doesNotThrow(() => readStudy(5));
});

test('출결 입력 탭 목록: 모든 그룹 조회 권한이 있으면 전체가 보인다', async () => {
  const { db, actAs, entryTeams } = await setup();
  actAs(OPS_ID);

  const all = queryAll<{ id: string }>(
    db,
    `SELECT CAST(id AS TEXT) AS id FROM activity_group
      WHERE group_type = 'ADV_TEAM' AND activity_season_id = 27 ORDER BY id`,
  ).map((row) => row.id);
  assert.deepEqual(
    entryTeams()
      .map((team) => team.teamId)
      .sort(),
    all,
  );
  assert.ok(all.length > 1);
});

test('반기 API가 ADV 팀장 입력 시작 주차를 내려준다', async () => {
  const { call, actAs } = await setup();
  actAs(OPS_ID);

  const meta = call<{ currentSemester: { advLeaderEntryFromWeek: number } }>(
    'GET',
    '/api/v1/attendance/meta',
  );
  assert.equal(meta.currentSemester.advLeaderEntryFromWeek, 4);
});

test('ADV 전체 출결 조회는 로그인과 ADV 읽기 권한이 필요하다', async () => {
  const { db, call, actAs } = await setup();
  const readAll = () => call<TeamAttendanceDto[]>('GET', '/api/v1/adv-teams/attendance');

  actAs(OPS_ID);
  assert.ok(readAll().length > 0);
  actAs(HOST_STUDY_C);
  expectApiError(readAll, 403, 'ACCESS_DENIED');
  clearSession(db);
  expectApiError(readAll, 401, 'TOKEN_NOT_FOUND');
});

test('ADV 주차를 사진과 함께 다시 제출하면 새 사진으로 바뀐다', async () => {
  const { call, actAs, entryTeams } = await setup();
  actAs(OPS_ID);
  const memberId = entryTeams().find((team) => team.teamId === '101')!.members[0].id;
  const submit = (name: string) =>
    call<SubmitWeekResponse>('POST', `/api/v1/adv-teams/101/weeks/${OPEN_WEEK}/submit`, {
      records: [{ memberId, status: 'present' }],
      photo: { name, dataUrl: 'data:image/png;base64,AAAA' },
    });

  assert.equal(submit('first.png').session.photo?.name, 'first.png');
  const second = submit('second.png');
  assert.equal(second.resubmitted, true);
  assert.equal(second.session.photo?.name, 'second.png');
});
