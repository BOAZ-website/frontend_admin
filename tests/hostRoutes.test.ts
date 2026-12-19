import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';

import type { GroupLeaderAccount } from '../src/entities/host-account/model/types';
import { ApiError } from '../src/shared/api/apiError';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';

// 그룹 계정 관리(HOST 계정): 백엔드 HOST 계정·그룹 리더 설계문서 2026-11-06판 2·3절.

// 유저 DB + 행사 DB(앱과 같은 순서로 함께 올린다. 반기 전환이 행사 표도 다룬다)
const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// 시드: 운영진 1번 boaz_master(u_26_01, study_a 팀장), 4번 boaz_ops_1(운영지원팀), 6번 boaz_plan_1(기획팀).
// HOST: 101 host_c(u_27_01, study_c), 102 host_adv_ana1(u_27_02, adv_t1·study_d),
// 103 host_adv_vis1(u_28_08, adv_t4), 104 host_adv_eng1(u_28_04, adv_t7·study_b·study_e).
// 계정이 없는 팀장: adv_t2(u_28_11) 등.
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

const ledGroupsOf = (db: Database, adminId: number) =>
  queryAll<{ group_id: string }>(
    db,
    'SELECT group_id FROM admin_group_leader WHERE admin_id = ? ORDER BY group_id',
    [adminId],
  ).map((row) => row.group_id);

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
    leaderUserId: 'u_27_02',
    account: { id: 102, username: 'host_adv_ana1', role: 'HOST' },
  });
  assert.equal(rowOf('adv_t2')?.account, null);
});

test('표: 운영진이 팀장이면 HOST 계정 대신 운영진 계정이 보인다', async () => {
  const { rowOf } = await setup();

  assert.deepEqual(rowOf('study_a')?.account, {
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

  assert.equal(rowOf('study_a'), undefined, 'study_a는 방학 스터디다');
  assert.ok(rowOf('study_c'), 'study_c는 학기 스터디다');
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

  const issued = call<{ id: number; userId: string; username: string }>('POST', '/api/v1/hosts', {
    teamId: 'adv_t2',
    username: 'host_adv_ana2',
    password: 'boaz2026!new',
  });

  assert.equal(issued.userId, 'u_28_11');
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
  expectApiError(() => issue('study_a'), 409, 'DUPLICATE_MEMBER_ACCOUNT');
});

test('발급: 진행 중이 아닌 그룹은 409 GROUP_NOT_IN_PROGRESS, 탈퇴한 팀장은 409 MEMBER_WITHDRAWN', async () => {
  const { db, call } = await setup();
  execute(
    db,
    "UPDATE season_period SET end_date = date(start_date, '+1 day') WHERE period_type = 'VACATION'",
  );
  execute(db, "UPDATE teams SET leader_id = 'u_28_05' WHERE id = 'study_b'");
  expectApiError(
    () =>
      call('POST', '/api/v1/hosts', {
        teamId: 'study_b',
        username: 'host_b2',
        password: 'Passw0rd!',
      }),
    409,
    'GROUP_NOT_IN_PROGRESS',
  );

  execute(db, "UPDATE users SET club_status = 'WITHDRAWN' WHERE id = 'u_28_11'");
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
  // study_c 팀원 u_28_08은 adv_t4 팀장이라 host_adv_vis1(103)이 있다.
  call('PATCH', '/api/v1/study-teams/study_c', { leaderId: 'u_28_08' });

  assert.deepEqual(ledGroupsOf(db, 103), ['adv_t4', 'study_c']);
});

test('팀장 변경: 다른 그룹이 없는 예전 팀장의 HOST 계정은 지우고, 다른 그룹이 있으면 남긴다', async () => {
  const { db, call } = await setup();
  call('PATCH', '/api/v1/study-teams/study_c', { leaderId: 'u_28_08' });
  assert.equal(hostExists(db, 'host_c'), false);

  // host_adv_eng1은 adv_t7 말고도 study_b·study_e를 맡는다.
  const member = queryAll<{ user_id: string }>(
    db,
    "SELECT user_id FROM team_members WHERE team_id = 'adv_t7' AND user_id <> 'u_28_04' LIMIT 1",
  )[0].user_id;
  call('PATCH', '/api/v1/adv-teams/adv_t7', { leaderId: member });
  assert.equal(hostExists(db, 'host_adv_eng1'), true);
  assert.deepEqual(ledGroupsOf(db, 104), ['study_b', 'study_e']);
});

test('팀장 변경: 예전 팀장이 운영진이면 계정은 남고 맡은 그룹만 빠진다', async () => {
  const { db, call } = await setup();
  call('PATCH', '/api/v1/study-teams/study_a', { leaderId: 'u_28_01' });

  assert.equal(queryAll(db, 'SELECT 1 FROM admin WHERE id = ?', [MASTER_ID]).length, 1);
  assert.deepEqual(ledGroupsOf(db, MASTER_ID), []);
});

test('팀 삭제: 다른 그룹이 없는 팀장의 HOST 계정을 지운다', async () => {
  const { db, call } = await setup();
  const result = call<{ deletedHostIds: number[] }>('DELETE', '/api/v1/study-teams/study_c');

  assert.deepEqual(result.deletedHostIds, [101]);
  assert.equal(hostExists(db, 'host_c'), false);
});

test('팀원 삭제로 팀장이 해제되면 다른 그룹이 없는 HOST 계정을 지운다', async () => {
  const { db, call } = await setup();
  const memberId = queryAll<{ id: string }>(
    db,
    "SELECT id FROM team_members WHERE team_id = 'study_c' AND user_id = 'u_27_01'",
  )[0].id;
  call('DELETE', `/api/v1/study-teams/study_c/members/${memberId}`);

  assert.equal(hostExists(db, 'host_c'), false);
});

test('반기 전환: 지난 반기 그룹만 맡던 HOST 계정은 지우고, 다음 반기 팀장 계정은 남긴다', async () => {
  const { db, call } = await setup();
  call('POST', '/api/v1/semesters', {
    cohort: 28,
    semester: '27-1',
    startDate: '2027-01-01',
    endDate: '2027-06-30',
  });
  // study_c를 다음 반기 팀으로 옮긴다(host_c는 다음 반기 팀장).
  execute(db, "UPDATE teams SET semester_cohort = 28 WHERE id = 'study_c'");

  call('PATCH', '/api/v1/semesters/27-1', { isCurrent: true });

  assert.equal(hostExists(db, 'host_c'), true);
  assert.equal(hostExists(db, 'host_adv_ana1'), false);
  assert.deepEqual(ledGroupsOf(db, 101), ['study_c']);
});

// ── 비밀번호 초기화(설계 3.5) ─────────────────────────────────────────

test('비밀번호 초기화: 운영지원팀은 HOST 계정만 초기화하고, 운영진 계정이면 403이다', async () => {
  const { call } = await setup();

  call('PATCH', '/api/v1/admin/accounts/101/password', { new_password: 'Reset!2027' });
  const session = call<{ accountId: number }>('POST', '/api/v1/auth/login', {
    username: 'host_c',
    password: 'Reset!2027',
  });
  assert.equal(session.accountId, 101);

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
    member_id: 'u_27_02',
    team_name: '기획팀',
    is_leader: false,
  });
  assert.deepEqual(
    db.exec("SELECT role, team_name FROM admin WHERE user_id = 'u_27_02'")[0].values,
    [['TEAM', '기획팀']],
  );
});

// ── 담당 그룹 권한 회수(설계 5.3 2단계) ─────────────────────────────

// 서비스운영팀장(MASTER) 계정의 권한은 계정별로 바꿀 수 없으므로(백엔드 협의 2026-11-05),
// 기획팀 계정(boaz_plan_1, u_26_17)을 study_a 스터디장으로 세워 담당 그룹 권한 회수를 확인한다.
const PLANNER_USER = 'u_26_17';
const OWN_STUDY_WRITE = 'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE';

/** MASTER로 기획팀 계정을 study_a 스터디장으로 세우고, 그 계정의 유효 권한 읽기·권한 저장 함수를 돌려준다. */
const plannerLeadingStudyA = (
  call: Awaited<ReturnType<typeof setup>>['call'],
  actAs: Awaited<ReturnType<typeof setup>>['actAs'],
) => {
  actAs(MASTER_ID);
  call('POST', '/api/v1/study-teams/study_a/members', { userId: PLANNER_USER });
  call('PATCH', '/api/v1/study-teams/study_a', { leaderId: PLANNER_USER });
  const permissionsOf = () =>
    call<{ admin_id: number; effective_permissions: string[] }[]>(
      'GET',
      '/api/v1/admin/accounts',
    ).find((account) => account.admin_id === PLANNER_ID)?.effective_permissions ?? [];
  const save = (keys: string[]) =>
    call('PUT', `/api/v1/admin/accounts/${PLANNER_ID}/permissions`, { permissions: keys });
  return { permissionsOf, save };
};

test('담당 그룹 권한 회수: 팀장 자리는 두고 출결 입력 권한만 빼고, 다시 켜면 돌아온다', async () => {
  const { call, actAs } = await setup();
  const { permissionsOf, save } = plannerLeadingStudyA(call, actAs);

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
  const planner = call<{ effective_permissions: string[] }>(
    'PUT',
    `/api/v1/admin/accounts/${PLANNER_ID}/permissions`,
    { permissions: ['ADMIN_ACCOUNT_SELF_WRITE', 'ATTENDANCE_ADV_ENTRY_OWN_GROUP_WRITE'] },
  );

  assert.ok(!planner.effective_permissions.includes('ATTENDANCE_ADV_ENTRY_OWN_GROUP_WRITE'));
});

test('담당 그룹 권한 회수: 팀장이 바뀐 뒤 다른 권한을 저장해도 회수는 남아, 다시 팀장이 되어도 빠져 있다', async () => {
  const { call, actAs } = await setup();
  const { permissionsOf, save } = plannerLeadingStudyA(call, actAs);

  save(permissionsOf().filter((key) => key !== OWN_STUDY_WRITE));
  call('PATCH', '/api/v1/study-teams/study_a', { leaderId: 'u_28_01' });
  save([...permissionsOf()]);
  call('PATCH', '/api/v1/study-teams/study_a', { leaderId: PLANNER_USER });

  assert.ok(permissionsOf().includes('ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ'));
  assert.ok(!permissionsOf().includes(OWN_STUDY_WRITE));
});
