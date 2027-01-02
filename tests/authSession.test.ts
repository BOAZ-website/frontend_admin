import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { MyAccount } from '../src/entities/admin-account/model/types';
import { AUDIT_CATEGORIES } from '../src/entities/audit-log/model/types';
import { serverSession } from '../src/entities/auth/model/serverSession';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { findAdminLogin, toAdminSession } from '../src/entities/auth/api/authRepository';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';
import { ECHO_ROUTE } from './echoRoute';
import {
  issueHostBody,
  ledGroupsOf,
  orderedLedGroupsOf,
  groupApi,
  setGroupLeader,
} from './groupApi';

// 2026-10-22 "시스템 및 계정 정리 계약"의 로그인·세션·역할 동기화·부문 순서·감사 로그 필터 시험.

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** 계약의 AuthSession 응답 모양. */
interface AuthSession {
  kind: 'ADMIN' | 'HOST';
  name: string;
  username: string;
  role: 'MASTER' | 'SUPER' | 'TEAM' | 'HOST';
  teamName: string | null;
  accountId: number;
  advTeamId: string | null;
}

const LEADER_GROUPS = '/api/v1/admin/attendance/leader/groups';

interface LeaderGroups {
  data: { group_id: number | string; group_type: 'ADV_TEAM' | 'STUDY' }[];
}

interface AuditFilters {
  categories: {
    key: string;
    label: string;
    permissions: { key: string; label: string }[];
  }[];
}

interface AuditRow {
  actor_admin_id: number | null;
  actor_user_id: number | null;
  actor_role: string | null;
  action: string;
  detail: string | null;
}

// 시드 값. 운영진 6번은 기획팀 팀장 김민정(31).
// HOST 계정은 admin 표에 role = 'HOST'로 있다. host_c(101)는 4번 스터디 팀장, host_adv_ana1(102)은 101번 ADV 팀과 5번 스터디 팀장이다.
const PLANNER = { username: 'boaz_plan_1', password: 'Boaz!2026', id: 6, userId: 31 };
const HOST_C = { username: 'host_c', password: 'boaz2026!c', id: 101, userId: 45 };
const HOST_ADV = {
  username: 'host_adv_ana1',
  password: 'boaz2026!adv1',
  id: 102,
  userId: 46,
};

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter([...MOCK_ROUTES, ECHO_ROUTE], { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  // 로그인한 뒤 화면 세션에 담기는 값을 임시 DB에서 읽는다.
  const sessionOf = (username: string): AuthSession =>
    toAdminSession(db, findAdminLogin(db, username)!);
  const login = (username: string, password: string) => {
    call('POST', '/api/v1/auth/admin/login', { username, password });
    return sessionOf(username);
  };
  const logCount = () => queryAll<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM audit_log')[0].n;
  const latestRow = () =>
    queryAll<AuditRow>(
      db,
      'SELECT actor_admin_id, actor_user_id, actor_role, action, detail FROM audit_log ORDER BY id DESC LIMIT 1',
    )[0];
  /** 감사 기록을 남기는 쓰기 요청. 권한을 보지 않는 시험용 경로라 어느 계정으로도 쓴다. */
  const write = (major: string) => call('PATCH', '/api/v1/test/echo', { major });
  // 임시 API는 세션이 없으면 요청자가 없다(운영진 계정 API는 401). 시험은 1번 계정으로 로그인한 채 시작한다.
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  return { db, call, login, sessionOf, logCount, latestRow, write };
}

function expectApiError(work: () => unknown, status: number, code?: string) {
  assert.throws(
    work,
    (error: unknown) =>
      error instanceof ApiError && error.status === status && (!code || error.code === code),
  );
}

// ── 로그인 ──────────────────────────────────────────────────────────────

test('로그인: 운영진 아이디·비밀번호가 맞으면 운영진 세션을 준다', async () => {
  const { login } = await setup();
  const session = login(PLANNER.username, PLANNER.password);

  assert.deepEqual(session, {
    kind: 'ADMIN',
    name: '김민정',
    username: PLANNER.username,
    role: 'TEAM',
    teamName: '기획팀',
    accountId: PLANNER.id,
    advTeamId: null,
  });

  const master = login('boaz_master', 'Boaz!2026');
  assert.equal(master.role, 'MASTER');
  assert.equal(master.name, '남민서');
  assert.equal(master.teamName, '서비스운영팀');
  assert.equal(master.accountId, 1);
});

test('로그인 응답의 토큰은 화면의 serverSession이 읽고, 세션 없는 로그아웃은 401', async () => {
  const { call } = await setup();
  const { data } = call<{ data: { access_token: string } }>('POST', '/api/v1/auth/admin/login', {
    username: PLANNER.username,
    password: PLANNER.password,
  });
  const me = call<{ data: MyAccount }>('GET', '/api/v1/admin/accounts/me').data;
  assert.equal(serverSession(data.access_token, me).accountId, PLANNER.id);
  assert.deepEqual(call('POST', '/api/v1/auth/admin/logout'), { status: 200, data: null });
  expectApiError(() => call('POST', '/api/v1/auth/admin/logout'), 401, 'TOKEN_NOT_FOUND');
});

test('로그인: 비밀번호가 틀리거나 없는 아이디면 401 INVALID_CREDENTIALS', async () => {
  const { login } = await setup();

  expectApiError(() => login(PLANNER.username, 'wrong-password'), 401, 'INVALID_CREDENTIALS');
  expectApiError(() => login('no_such_user', 'Boaz!2026'), 401, 'INVALID_CREDENTIALS');
  // 운영진 비밀번호로 HOST 아이디에, HOST 비밀번호로 운영진 아이디에 들어갈 수 없다.
  expectApiError(() => login(HOST_C.username, PLANNER.password), 401, 'INVALID_CREDENTIALS');
  expectApiError(() => login(PLANNER.username, HOST_C.password), 401, 'INVALID_CREDENTIALS');
});

test('로그인: HOST 계정이 맞으면 HOST 세션과 담당 ADV 팀(현재 반기 팀장인 팀)을 준다', async () => {
  const { call, login } = await setup();
  const session = login(HOST_ADV.username, HOST_ADV.password);

  assert.equal(session.kind, 'HOST');
  assert.equal(session.role, 'HOST');
  assert.equal(session.username, HOST_ADV.username);
  assert.equal(session.accountId, HOST_ADV.id);
  assert.equal(session.teamName, null);
  // 담당 그룹 목록(ATT-67)은 ADV 팀이 먼저, 그다음 스터디다.
  assert.deepEqual(
    call<LeaderGroups>('GET', LEADER_GROUPS).data.map((group) => group.group_id),
    [101, 5],
  );
  assert.equal(session.advTeamId, '101');
  // 스터디장은 ADV 팀이 없다.
  assert.equal(login(HOST_C.username, HOST_C.password).advTeamId, null);
});

test('담당 그룹 목록(ATT-67)은 맡은 그룹과 순서까지 같고, 세션의 ADV 팀은 그 첫 ADV 팀이다', async () => {
  const { db, call, sessionOf } = await setup();
  // ADV를 둘 맡긴다. id는 뒤지만 팀 이름이 앞인 팀이 먼저여야 한다.
  setGroupLeader(db, 102, HOST_ADV.userId);
  execute(db, "UPDATE activity_group SET name = '!' WHERE id = 102");
  const hosts = queryAll<{ id: number; username: string }>(
    db,
    "SELECT id, username FROM admin WHERE role = 'HOST'",
  );
  assert.ok(hosts.length > 0);
  for (const { id, username } of hosts) {
    // 담당 그룹 목록은 요청자 본인 것이라 그 계정으로 전환한다.
    call('PUT', '/api/v1/mock/admin-session', { accountId: id });
    const session = sessionOf(username);
    const { data } = call<LeaderGroups>('GET', LEADER_GROUPS);
    assert.deepEqual(
      data.map((group) => String(group.group_id)),
      orderedLedGroupsOf(db, id),
    );
    const firstAdv = data.find((group) => group.group_type === 'ADV_TEAM');
    assert.equal(session.advTeamId, firstAdv ? String(firstAdv.group_id) : null);
    if (id === HOST_ADV.id) assert.equal(session.advTeamId, '102');
  }
});

test('로그인: 운영진이 ADV 팀장이면 운영진 세션에도 ADV 팀이 실린다(HOST 계정을 따로 두지 않는다)', async () => {
  const { db, login } = await setup();
  const master = login('boaz_master', 'Boaz!2026');

  assert.equal(master.kind, 'ADMIN');
  // 운영진이 맡은 스터디 id는 ADV 팀 자리에 들어가지 않는다.
  assert.deepEqual(ledGroupsOf(db, master.accountId), ['1']);
  assert.equal(master.advTeamId, null);

  setGroupLeader(db, 102, 15);
  assert.equal(login('boaz_master', 'Boaz!2026').advTeamId, '102');
});

test('로그인: 계정 만들기 때 정한 아이디·초기 비밀번호로 로그인된다', async () => {
  const { call, login } = await setup();
  call('POST', '/api/v1/admin/accounts', {
    member_id: 81,
    username: 'boaz_plan_7',
    password: 'Assigned!2027',
    team_name: '기획팀',
    is_leader: false,
  });

  const session = login('boaz_plan_7', 'Assigned!2027');
  assert.equal(session.kind, 'ADMIN');
  assert.equal(session.username, 'boaz_plan_7');
  assert.equal(session.name, '박지훈');
  assert.equal(session.role, 'TEAM');
  assert.equal(session.teamName, '기획팀');
  expectApiError(() => login('boaz_plan_7', 'Boaz!2026'), 401, 'INVALID_CREDENTIALS');
});

test('로그인: HOST 계정을 운영진 계정으로 바꾸면 같은 아이디·비밀번호로 운영진 세션이 된다', async () => {
  const { call, login } = await setup();
  call('POST', '/api/v1/admin/accounts', {
    member_id: HOST_C.userId,
    team_name: '디자인팀',
    is_leader: false,
  });
  const session = login(HOST_C.username, HOST_C.password);
  assert.equal(session.kind, 'ADMIN');
  assert.equal(session.accountId, HOST_C.id);
  assert.equal(session.teamName, '디자인팀');
});

test('로그인: 시드 35~40번 운영진도 받은 아이디와 Boaz!2026으로 로그인된다', async () => {
  const { login } = await setup();
  const usernames = [
    'boaz_design_4',
    'boaz_design_5',
    'boaz_design_6',
    'boaz_plan_4',
    'boaz_plan_5',
    'boaz_plan_6',
  ];
  assert.deepEqual(
    usernames.map((username) => login(username, 'Boaz!2026').accountId),
    [35, 36, 37, 38, 39, 40],
  );
});

test('로그인: 팀장이 바뀌어 정리된 HOST 계정은 401 INVALID_CREDENTIALS', async () => {
  const { db, call, login } = await setup();
  // 4번 스터디의 팀장(host_c 주인)을 같은 팀 팀원 78로 바꾼다. host_c는 다른 그룹을 맡지 않아 지워진다.
  groupApi(db, call, 4).setLeader(78);

  expectApiError(() => login(HOST_C.username, HOST_C.password), 401, 'INVALID_CREDENTIALS');
});

test('비밀번호 앞뒤 공백: 공백이 든 비밀번호로 바꾼 뒤 같은 값으로 로그인하고 본인이 다시 바꿀 수 있다', async () => {
  const { call, login } = await setup();
  const path = `/api/v1/admin/accounts/${PLANNER.id}/password`;
  const SPACED = ' Abcd1234! ';
  login(PLANNER.username, PLANNER.password);

  assert.deepEqual(
    call('PATCH', path, { current_password: PLANNER.password, new_password: SPACED }),
    {
      status: 200,
      data: null,
    },
  );
  // 공백까지 비밀번호의 일부다. 로그인은 같은 값만 받고 공백을 지운 값은 401이다.
  expectApiError(() => login(PLANNER.username, SPACED.trim()), 401, 'INVALID_CREDENTIALS');
  assert.equal(login(PLANNER.username, SPACED).username, PLANNER.username);

  // 현재 비밀번호 확인도 공백을 지우지 않고 비교한다.
  expectApiError(
    () => call('PATCH', path, { current_password: SPACED.trim(), new_password: 'Boaz!2031' }),
    400,
    'INVALID_CURRENT_PASSWORD',
  );
  assert.deepEqual(call('PATCH', path, { current_password: SPACED, new_password: 'Boaz!2031' }), {
    status: 200,
    data: null,
  });
  assert.equal(login(PLANNER.username, 'Boaz!2031').username, PLANNER.username);
});

// ── 세션과 감사 기록 수행자 ─────────────────────────────────────────────

test('세션: 로그인한 운영진이 쓰면 감사 기록 수행자가 그 사람이다(1번 계정이 아니다)', async () => {
  const { login, latestRow, write } = await setup();
  login(PLANNER.username, PLANNER.password);
  write('통계학과');
  const row = latestRow();

  assert.equal(row.actor_admin_id, PLANNER.id);
  assert.notEqual(row.actor_admin_id, 1);
  assert.equal(row.actor_user_id, PLANNER.userId);
  assert.equal(row.actor_role, 'TEAM');
});

test('세션: HOST 세션의 쓰기는 actor_admin_id가 HOST 계정, actor_user_id가 계정 주인, actor_role이 HOST다', async () => {
  const { login, latestRow, write } = await setup();
  login(HOST_C.username, HOST_C.password);
  write('통계학과');
  const row = latestRow();

  assert.equal(row.actor_admin_id, HOST_C.id);
  assert.equal(row.actor_user_id, HOST_C.userId);
  assert.equal(row.actor_role, 'HOST');
});

test('세션: HOST 세션은 /admin/accounts/me로 본인 계정을 보고, 운영진 계정 목록은 403이다', async () => {
  const { call, login } = await setup();
  login(HOST_C.username, HOST_C.password);

  const { data: me } = call<{ data: { admin_id: number; team_name: string } }>(
    'GET',
    '/api/v1/admin/accounts/me',
  );
  assert.equal(me.admin_id, HOST_C.id);
  assert.equal(me.team_name, '그룹리더');
  expectApiError(() => call('GET', '/api/v1/admin/accounts'), 403);
});

test('로그아웃하면 세션이 지워져 요청자가 없고(운영진 API 401), 다시 로그인하면 요청자가 생긴다', async () => {
  const { call, login, latestRow, write } = await setup();
  login(PLANNER.username, PLANNER.password);
  call('POST', '/api/v1/auth/admin/logout');

  // 1번 계정으로 보지 않는다. 운영진 계정 API는 401이고, 세션 없이 한 쓰기는 수행자가 비어 기록된다.
  expectApiError(() => call('GET', '/api/v1/admin/accounts/me'), 401, 'TOKEN_NOT_FOUND');
  write('통계학과');
  assert.equal(latestRow().actor_admin_id, null);
  assert.equal(latestRow().actor_role, null);

  login(PLANNER.username, PLANNER.password);
  write('경영학과');
  assert.equal(latestRow().actor_admin_id, PLANNER.id);
  assert.equal(latestRow().actor_user_id, PLANNER.userId);

  // 예전처럼 accountId로도 된다.
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  write('수학과');
  assert.equal(latestRow().actor_admin_id, 1);
});

test('로그인·로그아웃 요청은 감사 기록을 남기지 않는다', async () => {
  const { call, login, logCount } = await setup();
  const before = logCount();

  login(PLANNER.username, PLANNER.password);
  login(HOST_C.username, HOST_C.password);
  expectApiError(() => login(PLANNER.username, 'wrong-password'), 401);
  call('POST', '/api/v1/auth/admin/logout');

  assert.equal(logCount(), before);
});

test('감사 기록 어디에도 비밀번호가 남지 않는다(로그인·계정 발급·비밀번호 변경 포함)', async () => {
  const { db, call, login } = await setup();
  const secrets = [
    'Boaz!2026',
    'wrong-pass-1',
    'Issued!2027',
    'Changed!2027',
    'Assigned!2027',
    'Moved!2027',
    'Hosted!2027',
    HOST_C.password,
  ];

  login(PLANNER.username, PLANNER.password);
  expectApiError(() => login(PLANNER.username, 'wrong-pass-1'), 401);
  login(HOST_C.username, HOST_C.password);
  call('POST', '/api/v1/auth/admin/logout');
  // 로그아웃 뒤에는 운영진 계정 API가 401이므로, 계정 작업은 서비스운영팀장으로 다시 로그인해서 한다.
  login('boaz_master', 'Boaz!2026');
  call('POST', '/api/v1/admin/accounts', {
    member_id: 81,
    username: 'boaz_new_1',
    password: 'Issued!2027',
    team_name: '기획팀',
    is_leader: false,
  });
  call('PATCH', '/api/v1/admin/accounts/7/password', { new_password: 'Changed!2027' });
  // HOST 계정 발급(109 팀장 95는 계정이 없다)
  call(
    'POST',
    '/api/v1/admin/attendance/groups/109/leader/account',
    issueHostBody(db, '109', 'host_adv_eng3', 'Hosted!2027'),
  );
  // 400으로 거절된 요청도 기록되면 비밀번호가 남으면 안 된다.
  expectApiError(
    () =>
      call('POST', '/api/v1/admin/accounts', {
        member_id: 83,
        username: 'BAD NAME',
        password: 'Assigned!2027',
        team_name: '기획팀',
        is_leader: false,
      }),
    400,
  );

  const rows = queryAll<Record<string, unknown>>(db, 'SELECT * FROM audit_log');
  const text = JSON.stringify(rows);
  for (const secret of secrets) assert.ok(!text.includes(secret), `${secret}가 감사 기록에 남았다`);
});

// ── 역할·팀장 동기화 ──────────────────────────────────────────────────

const clubRoleOf = (db: Awaited<ReturnType<typeof setup>>['db'], userId: number) =>
  queryAll<{ club_role: string }>(db, 'SELECT club_role FROM member WHERE id = ?', [userId])[0]
    .club_role;

test('운영진 계정을 발급하면 member.club_role이 OPERATOR, 삭제하면 MEMBER가 된다', async () => {
  const { db, call } = await setup();
  const userId = queryAll<{ id: number }>(
    db,
    `SELECT id FROM member WHERE club_role = 'MEMBER' AND status = 'ACTIVE'
       AND id NOT IN (SELECT member_id FROM admin) LIMIT 1`,
  )[0].id;

  const created = call<{ data: { admin_id: number } }>('POST', '/api/v1/admin/accounts', {
    member_id: userId,
    username: 'boaz_role_sync',
    password: 'Issued!2027',
    team_name: '기획팀',
    is_leader: false,
  });
  assert.equal(clubRoleOf(db, userId), 'OPERATOR');

  call('DELETE', `/api/v1/admin/accounts/${created.data.admin_id}`);
  assert.equal(clubRoleOf(db, userId), 'MEMBER');
});

test('시드에는 운영진 명단(admin) 없이 OPERATOR인 회원이 없고, 운영진은 모두 OPERATOR다', async () => {
  const { db } = await setup();
  const orphans = queryAll<{ id: number }>(
    db,
    "SELECT id FROM member WHERE club_role = 'OPERATOR' AND id NOT IN (SELECT member_id FROM admin WHERE role <> 'HOST')",
  ).map((row) => row.id);
  const plainAdmins = queryAll<{ id: number }>(
    db,
    "SELECT u.id FROM admin a JOIN member u ON u.id = a.member_id WHERE u.club_role = 'MEMBER' AND a.role <> 'HOST'",
  ).map((row) => row.id);

  assert.deepEqual(orphans, []);
  assert.deepEqual(plainAdmins, []);
});

test('팀을 옮길 때 보낸 is_leader로 팀장 여부가 정해진다', async () => {
  const { db, call } = await setup();
  const isLead = () =>
    queryAll<{ v: number }>(db, 'SELECT is_team_lead AS v FROM admin WHERE id = ?', [PLANNER.id])[0]
      .v;
  assert.equal(isLead(), 1, '시드에서 6번은 기획팀 팀장이다');

  call('PATCH', `/api/v1/admin/accounts/${PLANNER.id}`, {
    team_name: '디자인팀',
    is_leader: false,
  });

  assert.equal(isLead(), 0);
});

// ── 감사 로그 필터 ─────────────────────────────────────────────────────

test('감사 로그 필터 API는 분류 전체를 순서대로 주고, 분류마다 권한 선택지가 있다', async () => {
  const { call } = await setup();
  const filters = call<AuditFilters>('GET', '/api/v1/admin/audit-logs/filters');

  assert.deepEqual(
    filters.categories.map((category) => [category.key, category.label]),
    AUDIT_CATEGORIES.map((category) => [category.id, category.label]),
  );
  for (const category of filters.categories) {
    // 권한이 없는 것이 맞는 분류가 생기면 여기에 예외로 적는다(지금은 없다).
    assert.ok(category.permissions.length > 0, `${category.label} 분류에 권한이 없다`);
    for (const permission of category.permissions) {
      assert.equal(typeof permission.key, 'string');
      assert.ok(permission.label.length > 0);
    }
  }
});

// ── 운영진·HOST 아이디 중복(409 DUPLICATE_USERNAME) ──────────────────────

test('운영진 계정 만들기에 HOST 아이디를 쓰면 409 DUPLICATE_USERNAME', async () => {
  const { db, call } = await setup();
  const userId = queryAll<{ id: number }>(
    db,
    "SELECT id FROM member WHERE status = 'ACTIVE' AND deleted_at IS NULL AND id NOT IN (SELECT member_id FROM admin) LIMIT 1",
  )[0].id;
  expectApiError(
    () =>
      call('POST', '/api/v1/admin/accounts', {
        member_id: userId,
        username: HOST_C.username,
        password: 'Issued!2027',
        team_name: '기획팀',
        is_leader: false,
      }),
    409,
    'DUPLICATE_USERNAME',
  );
  assert.equal(queryAll(db, 'SELECT id FROM admin WHERE member_id = ?', [userId]).length, 0);
});

test('HOST 계정 발급에 운영진 아이디나 다른 HOST 아이디를 쓰면 409 DUPLICATE_USERNAME', async () => {
  const { db, call } = await setup();
  // 102 팀장(81)은 계정이 없어 발급 대상이다.
  const issue = (username: string) =>
    call(
      'POST',
      '/api/v1/admin/attendance/groups/102/leader/account',
      issueHostBody(db, '102', username, 'boaz2026!new'),
    );

  expectApiError(() => issue('boaz_master'), 409, 'DUPLICATE_USERNAME');
  expectApiError(() => issue(HOST_C.username), 409, 'DUPLICATE_USERNAME');
  assert.equal(issue('host_new_unique') !== undefined, true);
});
