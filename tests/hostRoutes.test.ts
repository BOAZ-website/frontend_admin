import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';

import { readTokenClaims } from '../src/shared/api/tokenClaims';
import type { GroupLeaderAccount } from '../src/entities/host-account/model/types';
import { ApiError } from '../src/shared/api/apiError';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';
import { ledGroupsOf, setStudyLeader, studyGroupApi } from './groupApi';

// 그룹 계정 관리(HOST 계정): 백엔드 HOST 계정·그룹 리더 설계문서 2026-11-06판 2·3절.

// 유저 DB + 행사 DB(앱과 같은 순서로 함께 올린다. 반기 전환이 행사 표도 다룬다)

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// 시드: 운영진 1번 boaz_master(15, 1번 스터디 팀장), 4번 boaz_ops_1(운영지원팀), 6번 boaz_plan_1(기획팀).
// HOST: 101 host_c(45, 4번 스터디), 102 host_adv_ana1(46, adv_t1과 5번 스터디),
// 103 host_adv_vis1(78, adv_t4), 104 host_adv_eng1(74, adv_t7과 3, 6번 스터디).
// 계정이 없는 팀장: adv_t2(81) 등.
const MASTER_ID = 1;
const OPS_ID = 4;
const PLANNER_ID = 6;
const FAR_FUTURE = '2999-12-31';

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  // 오늘 날짜와 상관없이 현재 반기의 방학·학기 스터디가 모두 진행 중이게 한다.
  execute(db, 'UPDATE season_period SET end_date = ?', [FAR_FUTURE]);
  const router = createRouter(MOCK_ROUTES);
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  const actAs = (accountId: number) => call('PUT', '/api/v1/mock/admin-session', { accountId });
  actAs(OPS_ID);
  const rows = () => call<GroupLeaderAccount[]>('GET', '/api/v1/hosts');
  const rowOf = (teamId: string) => rows().find((row) => row.teamId === teamId);
  return { db, call, actAs, rows, rowOf };
}

const hostExists = (db: Database, username: string) =>
  queryAll(db, "SELECT 1 FROM admin WHERE username = ? AND role = 'HOST'", [username]).length > 0;

function expectApiError(work: () => unknown, status: number, code?: string) {
  assert.throws(
    work,
    (error: unknown) =>
      error instanceof ApiError && error.status === status && (!code || error.code === code),
  );
}

// ── 표 ──────────────────────────────────────────────────────────────

test('표: 진행 중인 그룹마다 현재 팀장과 그 계정을 주고, 계정이 없으면 account가 null이다', async () => {
  const { rowOf } = await setup();

  assert.deepEqual(rowOf('adv_t1'), {
    teamId: 'adv_t1',
    groupType: 'ADV',
    leaderUserId: 46,
    account: { id: 102, username: 'host_adv_ana1', role: 'HOST' },
  });
  assert.equal(rowOf('adv_t2')?.account, null);
});

test('표: 운영진이 팀장이면 HOST 계정 대신 운영진 계정이 보인다', async () => {
  const { rowOf } = await setup();

  assert.deepEqual(rowOf('1')?.account, {
    id: MASTER_ID,
    username: 'boaz_master',
    role: 'MASTER',
  });
});

test('표: 기간이 끝난 스터디와 팀장이 없는 팀은 나오지 않는다', async () => {
  const { db, rowOf } = await setup();
  // 방학 기간을 이미 끝난 날짜로 바꾼다(시작일 다음 날).
  execute(
    db,
    "UPDATE season_period SET end_date = date(start_date, '+1 day') WHERE period_type = 'VACATION'",
  );
  execute(db, "UPDATE teams SET leader_id = NULL WHERE id = 'adv_t3'");

  assert.equal(rowOf('1'), undefined, '1번은 방학 스터디다');
  assert.ok(rowOf('4'), '4번은 학기 스터디다');
  assert.ok(rowOf('adv_t1'), 'ADV 팀은 기간이 없어 반기만 본다');
  assert.equal(rowOf('adv_t3'), undefined);
});

test('표: "HOST 계정 발급 조회" 권한이 없으면 403이다', async () => {
  const { call, actAs } = await setup();
  actAs(PLANNER_ID);

  expectApiError(() => call('GET', '/api/v1/hosts'), 403);
});

// ── 발급 ────────────────────────────────────────────────────────────

test('발급: 팀의 현재 팀장에게 HOST 계정이 생기고, 그 팀장이 맡은 그룹에 바로 연결된다', async () => {
  const { db, call, rowOf } = await setup();

  const issued = call<{ id: number; userId: number; username: string }>('POST', '/api/v1/hosts', {
    teamId: 'adv_t2',
    username: 'host_adv_ana2',
    password: 'boaz2026!new',
  });

  assert.equal(issued.userId, 81);
  assert.equal(issued.username, 'host_adv_ana2');
  assert.ok(!('password' in issued), '응답에는 비밀번호를 담지 않는다');
  assert.deepEqual(rowOf('adv_t2')?.account, {
    id: issued.id,
    username: 'host_adv_ana2',
    role: 'HOST',
  });
  assert.deepEqual(ledGroupsOf(db, issued.id), ['adv_t2']);
});

test('발급: 비밀번호가 규칙에 맞지 않으면 400 INVALID_INPUT_VALUE이고 계정이 생기지 않는다', async () => {
  const { call, rowOf } = await setup();
  const issue = (password: string) =>
    call('POST', '/api/v1/hosts', { teamId: 'adv_t2', username: 'host_adv_ana2', password });

  for (const password of ['', 'Short1!', 'nodigits!', 'NoSpecial1', '12345678!', 'abcd123~']) {
    expectApiError(() => issue(password), 400, 'INVALID_INPUT_VALUE');
  }
  assert.equal(rowOf('adv_t2')?.account, null);
});

test('발급: 아이디는 형식을 제한하지 않고 빈 값만 400이다', async () => {
  const { call } = await setup();
  const issue = (username: string) =>
    call('POST', '/api/v1/hosts', { teamId: 'adv_t2', username, password: 'Passw0rd!' });

  expectApiError(() => issue('   '), 400, 'INVALID_INPUT_VALUE');
  // 4~20자 영문 소문자·숫자·밑줄 제한이 없다(백엔드 ADMIN-02는 빈 값만 막는다).
  assert.equal(issue('Host-A2').username, 'Host-A2');
});

test('발급: 아이디가 255자를 넘거나 줄바꿈이 있으면 400 INVALID_INPUT_VALUE이고 계정이 생기지 않는다', async () => {
  const { call, rowOf } = await setup();
  const issue = (username: string) =>
    call('POST', '/api/v1/hosts', { teamId: 'adv_t2', username, password: 'Passw0rd!' });

  expectApiError(() => issue('a'.repeat(256)), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => issue('host\nadv'), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => issue('host\radv'), 400, 'INVALID_INPUT_VALUE');
  assert.equal(rowOf('adv_t2')?.account, null);
  // 정확히 255자는 받는다.
  assert.equal(issue('a'.repeat(255)).username.length, 255);
});

test('발급: 이미 계정이 있는 팀장(운영진·HOST)은 409 DUPLICATE_MEMBER_ACCOUNT', async () => {
  const { call } = await setup();
  const issue = (teamId: string) =>
    call('POST', '/api/v1/hosts', { teamId, username: 'host_extra', password: 'Passw0rd!' });

  expectApiError(() => issue('adv_t1'), 409, 'DUPLICATE_MEMBER_ACCOUNT');
  expectApiError(() => issue('1'), 409, 'DUPLICATE_MEMBER_ACCOUNT');
});

test('발급: 진행 중이 아닌 그룹은 409 GROUP_NOT_IN_PROGRESS, 탈퇴한 팀장은 409 MEMBER_WITHDRAWN', async () => {
  const { db, call } = await setup();
  execute(
    db,
    "UPDATE season_period SET end_date = date(start_date, '+1 day') WHERE period_type = 'VACATION'",
  );
  setStudyLeader(db, 3, 75);
  expectApiError(
    () =>
      call('POST', '/api/v1/hosts', {
        teamId: '3',
        username: 'host_b2',
        password: 'Passw0rd!',
      }),
    409,
    'GROUP_NOT_IN_PROGRESS',
  );

  execute(db, "UPDATE member SET status = 'WITHDRAWN' WHERE id = 81");
  expectApiError(
    () =>
      call('POST', '/api/v1/hosts', {
        teamId: 'adv_t2',
        username: 'host_a2',
        password: 'Passw0rd!',
      }),
    409,
    'MEMBER_WITHDRAWN',
  );
});

test('발급: "HOST 계정 발급 CUD" 권한이 없으면 403이다', async () => {
  const { call, actAs } = await setup();
  actAs(PLANNER_ID);

  expectApiError(
    () =>
      call('POST', '/api/v1/hosts', {
        teamId: 'adv_t2',
        username: 'host_a2',
        password: 'Passw0rd!',
      }),
    403,
  );
});

// ── 팀장 지정·변경과 계정 정리 ──────────────────────────────────────

test('팀장 변경: 새 팀장에게 계정이 있으면 바로 그 팀이 맡은 그룹이 된다(권한 추가 단계 없음)', async () => {
  const { db, call } = await setup();
  // 4번 스터디 팀원 78은 adv_t4 팀장이라 host_adv_vis1(103)이 있다.
  studyGroupApi(db, call, 4).setLeader(78);

  assert.deepEqual(ledGroupsOf(db, 103), ['4', 'adv_t4']);
});

test('팀장 변경: 다른 그룹이 없는 예전 팀장의 HOST 계정은 지우고, 다른 그룹이 있으면 남긴다', async () => {
  const { db, call } = await setup();
  studyGroupApi(db, call, 4).setLeader(78);
  assert.equal(hostExists(db, 'host_c'), false);

  // host_adv_eng1은 adv_t7 말고도 3, 6번 스터디를 맡는다.
  const member = queryAll<{ user_id: number }>(
    db,
    "SELECT user_id FROM team_members WHERE team_id = 'adv_t7' AND user_id <> 74 LIMIT 1",
  )[0].user_id;
  call('PATCH', '/api/v1/adv-teams/adv_t7', { leaderId: member });
  assert.equal(hostExists(db, 'host_adv_eng1'), true);
  assert.deepEqual(ledGroupsOf(db, 104), ['3', '6']);
});

test('팀장 변경: 예전 팀장이 운영진이면 계정은 남고 맡은 그룹만 빠진다', async () => {
  const { db, call } = await setup();
  studyGroupApi(db, call, 1).setLeader(71);

  assert.equal(queryAll(db, 'SELECT 1 FROM admin WHERE id = ?', [MASTER_ID]).length, 1);
  assert.deepEqual(ledGroupsOf(db, MASTER_ID), []);
});

test('팀 삭제: 다른 그룹이 없는 팀장의 HOST 계정을 지운다', async () => {
  const { db, call } = await setup();
  studyGroupApi(db, call, 4).removeWithAttendance();

  assert.equal(queryAll(db, 'SELECT 1 FROM admin WHERE id = 101').length, 0);
  assert.equal(hostExists(db, 'host_c'), false);
});

test('팀원 삭제로 팀장이 해제되면 다른 그룹이 없는 HOST 계정을 지운다', async () => {
  const { db, call } = await setup();
  const memberId = queryAll<{ id: string }>(
    db,
    "SELECT id FROM team_members WHERE team_id = 'adv_t4' AND user_id = 78",
  )[0].id;
  call('DELETE', `/api/v1/adv-teams/adv_t4/members/${memberId}`);

  assert.equal(hostExists(db, 'host_adv_vis1'), false);
});

test('반기 전환: 지난 반기 그룹만 맡던 HOST 계정은 지우고, 다음 반기 팀장 계정은 남긴다', async () => {
  const { db, call } = await setup();
  call('POST', '/api/v1/semesters', {
    cohort: 28,
    semester: '27-1',
    startDate: '2027-01-01',
    endDate: '2027-06-30',
  });
  // host_c의 주인(45)을 다음 반기 스터디(100번)의 팀장으로 세운다.
  execute(
    db,
    "INSERT INTO season_period (id, activity_season_id, period_type, start_date, end_date) VALUES (100, 28, 'VACATION', '2027-01-04', '2027-02-28')",
  );
  execute(
    db,
    "INSERT INTO activity_group (id, activity_season_id, season_period_id, group_type, study_kind, name) VALUES (100, 28, 100, 'STUDY', 'GENERAL', '다음 반기 스터디')",
  );
  setStudyLeader(db, 100, 45);

  call('PATCH', '/api/v1/semesters/27-1', { isCurrent: true });

  assert.equal(hostExists(db, 'host_c'), true);
  assert.equal(hostExists(db, 'host_adv_ana1'), false);
  assert.deepEqual(ledGroupsOf(db, 101), ['100']);
});

// ── 비밀번호 초기화(설계 3.5) ─────────────────────────────────────────

test('비밀번호 초기화: 운영지원팀은 HOST 계정만 초기화하고, 운영진 계정이면 403이다', async () => {
  const { call } = await setup();

  call('PATCH', '/api/v1/admin/accounts/101/password', { new_password: 'Reset!2027' });
  const { data } = call<{ data: { access_token: string } }>('POST', '/api/v1/auth/admin/login', {
    username: 'host_c',
    password: 'Reset!2027',
  });
  assert.equal(readTokenClaims(data.access_token)?.sub, '101');

  call('PUT', '/api/v1/mock/admin-session', { accountId: OPS_ID });
  expectApiError(
    () => call('PATCH', `/api/v1/admin/accounts/${PLANNER_ID}/password`, { new_password: 'x' }),
    403,
  );
});

test('비밀번호 초기화: 운영지원팀에게는 없는 계정도 운영진 계정과 같은 403이다', async () => {
  const { call } = await setup();

  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/9999/password', { new_password: 'x' }),
    403,
    'ACCESS_DENIED',
  );
});

test('HOST 계정의 팀은 계정 수정으로 바꿀 수 없다(403 ACCESS_DENIED)', async () => {
  const { call, actAs } = await setup();
  actAs(MASTER_ID);

  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/101', { team_name: '기획팀', is_leader: false }),
    403,
    'ACCESS_DENIED',
  );
});

test('비밀번호 초기화: 두 권한이 모두 없으면 HOST 계정도 403이다', async () => {
  const { call, actAs } = await setup();
  actAs(PLANNER_ID);

  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/101/password', { new_password: 'x' }),
    403,
  );
});

// ── 회원 한 명에 계정 하나 ────────────────────────────────────────────

test('HOST 계정이 있는 회원에게 운영진 계정을 만들면 그 HOST 계정이 운영진 계정이 되어 계정은 하나다', async () => {
  const { db, call, actAs } = await setup();
  actAs(MASTER_ID);

  call('POST', '/api/v1/admin/accounts', {
    member_id: 46,
    team_name: '기획팀',
    is_leader: false,
  });
  assert.deepEqual(db.exec('SELECT role, team_name FROM admin WHERE member_id = 46')[0].values, [
    ['TEAM', '기획팀'],
  ]);
});

// ── 담당 그룹 권한 회수(설계 5.3 2단계) ─────────────────────────────

// 서비스운영팀장(MASTER) 계정의 권한은 계정별로 바꿀 수 없으므로(백엔드 협의 2026-11-05),
// 기획팀 계정(boaz_plan_1, 31)을 1번 스터디의 스터디장으로 세워 담당 그룹 권한 회수를 확인한다.
const PLANNER_USER = 31;
const OWN_STUDY_WRITE = 'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE';

/** MASTER로 기획팀 계정을 1번 스터디의 스터디장으로 세우고, 그 계정의 유효 권한 읽기·권한 저장 함수를 돌려준다. */
const plannerLeadingStudyA = (
  db: Database,
  call: Awaited<ReturnType<typeof setup>>['call'],
  actAs: Awaited<ReturnType<typeof setup>>['actAs'],
) => {
  actAs(MASTER_ID);
  studyGroupApi(db, call, 1).addMember(PLANNER_USER);
  studyGroupApi(db, call, 1).setLeader(PLANNER_USER);
  const permissionsOf = () =>
    call<{ data: { admin_id: number; effective_permissions: string[] }[] }>(
      'GET',
      '/api/v1/admin/accounts',
    ).data.find((account) => account.admin_id === PLANNER_ID)?.effective_permissions ?? [];
  const save = (keys: string[]) =>
    call('PUT', `/api/v1/admin/accounts/${PLANNER_ID}/permissions`, { permissions: keys });
  return { permissionsOf, save };
};

test('담당 그룹 권한 회수: 팀장 자리는 두고 출결 입력 권한만 빼고, 다시 켜면 돌아온다', async () => {
  const { db, call, actAs } = await setup();
  const { permissionsOf, save } = plannerLeadingStudyA(db, call, actAs);

  const held = permissionsOf();
  assert.ok(held.includes(OWN_STUDY_WRITE));

  save(held.filter((key) => key !== OWN_STUDY_WRITE));
  assert.ok(!permissionsOf().includes(OWN_STUDY_WRITE));
  assert.ok(permissionsOf().includes('ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ'));

  save([...permissionsOf(), OWN_STUDY_WRITE]);
  assert.ok(permissionsOf().includes(OWN_STUDY_WRITE));
});

test('담당 그룹 권한 회수: 그룹을 맡지 않은 계정에 더해도 생기지 않는다', async () => {
  const { call, actAs } = await setup();
  actAs(MASTER_ID);
  const { data: planner } = call<{ data: { effective_permissions: string[] } }>(
    'PUT',
    `/api/v1/admin/accounts/${PLANNER_ID}/permissions`,
    { permissions: ['ADMIN_ACCOUNT_SELF_WRITE', 'ATTENDANCE_ADV_ENTRY_OWN_GROUP_WRITE'] },
  );

  assert.ok(!planner.effective_permissions.includes('ATTENDANCE_ADV_ENTRY_OWN_GROUP_WRITE'));
});

test('담당 그룹 권한 회수: 팀장이 바뀐 뒤 다른 권한을 저장해도 회수는 남아, 다시 팀장이 되어도 빠져 있다', async () => {
  const { db, call, actAs } = await setup();
  const { permissionsOf, save } = plannerLeadingStudyA(db, call, actAs);

  save(permissionsOf().filter((key) => key !== OWN_STUDY_WRITE));
  studyGroupApi(db, call, 1).setLeader(71);
  save([...permissionsOf()]);
  studyGroupApi(db, call, 1).setLeader(PLANNER_USER);

  assert.ok(permissionsOf().includes('ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ'));
  assert.ok(!permissionsOf().includes(OWN_STUDY_WRITE));
});
