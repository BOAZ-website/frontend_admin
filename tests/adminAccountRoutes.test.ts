import assert from 'node:assert/strict';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import {
  ADMIN_TEAM_NAMES,
  type AccountHolder,
  type AdminAccount,
  type MyAccount,
  type PermissionCatalog,
} from '../src/entities/admin-account/model/types';
import { ApiError } from '../src/shared/api/apiError';
import { createRouter } from '../src/shared/api/mock/router';
import { adminAccountRoutes } from '../src/shared/api/mock/routes/adminAccountRoutes';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';
import { ledGroupsOf, setStudyLeader } from './groupApi';

// 시드의 26-2 반기(학기 2026-08-31 ~ 12-13)가 아직 진행 중이라는 전제로 쓴 시험이라 기준 시각을 고정한다(#228).
// 고정하지 않으면 학기가 끝난 뒤 실행할 때 맡은 그룹·종료 가능 여부가 바뀌어 실패한다.
before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') }));
after(() => mock.timers.reset());

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(adminAccountRoutes);
  // 계정 조회·수정·권한 저장은 봉투의 data를 벗겨 돌려준다. 생성·삭제·비밀번호는 status도 검사하므로 그대로 둔다.
  const call = <T>(method: Method, path: string, body?: unknown) => {
    const result = router.dispatch(db, method, path, body);
    const isBare =
      method !== 'POST' &&
      method !== 'DELETE' &&
      path.startsWith('/api/v1/admin/accounts') &&
      !path.endsWith('/password');
    return (isBare ? (result as { data: unknown }).data : result) as T;
  };
  const loginAs = (accountId: number) =>
    call<AdminAccount>('PUT', '/api/v1/mock/admin-session', { accountId });
  // 임시 API는 세션이 없으면 401이다. 시험은 1번 계정(서비스운영팀장)으로 로그인한 채 시작한다.
  loginAs(1);
  return { db, call, loginAs };
}

function expectApiError(work: () => unknown, status: number, code?: string) {
  assert.throws(
    work,
    (error: unknown) =>
      error instanceof ApiError && error.status === status && (!code || error.code === code),
  );
}

/**
 * 운영진이면서 스터디장·ADV 팀장인 경우를 만든다. 시드의 출결 데이터는 건드리지 않고, 이 테스트 DB에서만
 * 고준서가 맡던 그룹(adv_t1과 5번 스터디)을 운영지원팀 운영진 전혜린(8번 계정)에게 옮긴다.
 * 회원 한 명에 계정은 하나라 운영진에게는 HOST 계정을 따로 두지 않으므로, 고준서의 HOST 계정(host_adv_ana1)은 지운다.
 */
function makeDualLeader(db: Awaited<ReturnType<typeof setup>>['db']) {
  execute(db, "UPDATE teams SET leader_id = 70 WHERE id = 'adv_t1'");
  setStudyLeader(db, 5, 70);
  execute(db, "DELETE FROM admin WHERE username = 'host_adv_ana1'");
}

// 박지훈(81)은 아직 계정이 없는 활동 회원이다.
const NEW_ACCOUNT = {
  member_id: 81,
  username: 'boaz_pr_lead',
  password: 'Boaz!2027',
  team_name: '기획팀',
  is_leader: false,
};

type Created = { status: number; data: { admin_id: number } };

const accountsOf = (call: Awaited<ReturnType<typeof setup>>['call']) =>
  call<AdminAccount[]>('GET', '/api/v1/admin/accounts');

const accountOf = (call: Awaited<ReturnType<typeof setup>>['call'], memberId: number) =>
  accountsOf(call).find((account) => account.member_id === memberId);

const clubRoleOf = (db: Awaited<ReturnType<typeof setup>>['db'], userId: number) =>
  db.exec('SELECT club_role FROM member WHERE id = ?', [userId])[0]?.values[0]?.[0];

/** HOST 계정만 있는 회원 78의 계정 id. */
const hostIdOf = (db: Awaited<ReturnType<typeof setup>>['db']) =>
  queryAll<{ id: number }>(db, "SELECT id FROM admin WHERE member_id = 78 AND role = 'HOST'")[0].id;

// ─── ADMIN-01 목록 ───
test('계정 목록은 명세 필드(snake_case)와 권한 화면용 값을 싣고, HOST 계정은 빠진다', async () => {
  const { db, call } = await setup();
  makeDualLeader(db);
  const accounts = accountsOf(call);
  assert.equal(accounts.length, 40);
  assert.ok(accounts.every((account) => account.role !== 'HOST'));

  const dual = accounts.find((a) => a.admin_id === 8)!;
  assert.equal(dual.member_id, 70);
  assert.equal(dual.base_set_key, 'opsTeam');
  assert.deepEqual(dual.leadership, ['ADV', 'STUDY']);
  assert.ok(dual.effective_permissions.includes('ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE'));
  assert.equal(typeof dual.is_leader, 'boolean');

  const planner = accounts.find((a) => a.admin_id === 6)!;
  assert.equal(planner.base_set_key, 'otherTeam');
  assert.deepEqual(planner.overrides, { CONTENT_WRITE: true });
  assert.equal('password' in planner, false);
  // 백엔드 AdminAccountResponse의 @JsonFormat(yyyy-MM-dd'T'HH:mm:ss)과 같은 형식이다.
  assert.match(planner.created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  assert.match(planner.updated_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
});

test('계정 목록은 팀(enum 순) → 팀장 먼저 → 부문 → 이름(글자 코드 순) → id 순이다', async () => {
  const { call } = await setup();
  const TEAM_ORDER = [
    '대표진',
    '차기대표진',
    '디자인팀',
    '자료연구팀',
    '운영지원팀',
    '기획팀',
    '대외협력팀',
    '서비스운영팀',
  ];
  const TRACK_ORDER = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'];
  const keyOf = (a: AdminAccount) =>
    [TEAM_ORDER.indexOf(a.team_name), a.is_leader ? 0 : 1, TRACK_ORDER.indexOf(a.track)] as const;
  const accounts = accountsOf(call);
  accounts.slice(1).forEach((account, index) => {
    const [a, b] = [keyOf(accounts[index]), keyOf(account)];
    const order = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    assert.ok(
      order < 0 ||
        (order === 0 &&
          (accounts[index].name < account.name ||
            (accounts[index].name === account.name &&
              accounts[index].admin_id < account.admin_id))),
      `${accounts[index].display_name} 뒤에 ${account.display_name}`,
    );
  });
});

test('동명이인 계정은 display_name에 구분값을 붙이고 name은 원본이다', async () => {
  const { db, call } = await setup();
  execute(db, "UPDATE member SET name_suffix = '98' WHERE id = 31");
  const planner = accountOf(call, 31)!;
  assert.equal(planner.display_name, `${planner.name}98`);
});

test('목록 조회 권한이 없으면 403이다', async () => {
  const { call, loginAs } = await setup();
  loginAs(7); // 디자인팀(기타 운영진)
  expectApiError(() => call('GET', '/api/v1/admin/accounts'), 403, 'ACCESS_DENIED');
});

// ─── ADMIN-07 내 계정 ───
test('내 계정은 다섯 필드만 주고, HOST 계정도 읽을 수 있다', async () => {
  const { db, call, loginAs } = await setup();
  const me = call<MyAccount>('GET', '/api/v1/admin/accounts/me');
  assert.deepEqual(Object.keys(me).sort(), [
    'admin_id',
    'display_name',
    'effective_permissions',
    'name',
    'team_name',
  ]);
  assert.equal(me.admin_id, 1);

  loginAs(hostIdOf(db));
  assert.equal(call<MyAccount>('GET', '/api/v1/admin/accounts/me').team_name, '그룹리더');
});

// ─── ADMIN-03 상세 ───
test('계정 상세는 본인 계정 조회로 본인을, 운영진 계정 조회로 운영진을, HOST 계정 조회로 HOST를 읽는다', async () => {
  const { db, call, loginAs } = await setup();
  const hostId = hostIdOf(db);

  assert.equal(call<AdminAccount>('GET', '/api/v1/admin/accounts/7').admin_id, 7);
  assert.equal(call<AdminAccount>('GET', `/api/v1/admin/accounts/${hostId}`).role, 'HOST');
  expectApiError(() => call('GET', '/api/v1/admin/accounts/9999'), 404, 'ADMIN_NOT_FOUND');

  loginAs(7); // 디자인팀: 본인 계정 조회만 있다
  const self = call<AdminAccount>('GET', '/api/v1/admin/accounts/7');
  assert.deepEqual([self.track, self.term, self.username], ['ANALYSIS', 26, self.username]);
  expectApiError(() => call('GET', '/api/v1/admin/accounts/6'), 403, 'ACCESS_DENIED');
  expectApiError(() => call('GET', `/api/v1/admin/accounts/${hostId}`), 403, 'ACCESS_DENIED');

  loginAs(hostId); // HOST는 본인 상세도 403이다(본인 정보는 /me)
  expectApiError(() => call('GET', `/api/v1/admin/accounts/${hostId}`), 403, 'ACCESS_DENIED');
});

test('계정의 이름·기수·부문은 회원 정보에서 오고, 회원 정보를 고치면 그대로 반영된다', async () => {
  const { db, call } = await setup();
  execute(db, "UPDATE member SET term = 27, track = 'VISUALIZATION' WHERE id = 15");
  const master = call<AdminAccount>('GET', '/api/v1/admin/accounts/1');
  assert.deepEqual([master.name, master.term, master.track], ['남민서', 27, 'VISUALIZATION']);
});

// ─── ADMIN-02 만들기 ───
test('계정이 없는 회원은 아이디·비밀번호로 계정을 만들고 201 { admin_id }를 돌려준다', async () => {
  const { db, call } = await setup();
  const created = call<Created>('POST', '/api/v1/admin/accounts', {
    ...NEW_ACCOUNT,
    is_leader: true,
  });
  assert.equal(created.status, 201);
  const account = call<AdminAccount>('GET', `/api/v1/admin/accounts/${created.data.admin_id}`);
  assert.deepEqual(
    [account.member_id, account.username, account.role, account.team_name, account.is_leader],
    [81, 'boaz_pr_lead', 'TEAM', '기획팀', true],
  );
  assert.equal(account.created_by, 1);
  assert.equal(clubRoleOf(db, 81), 'OPERATOR');
});

test('대표진·차기대표진은 SUPER, 그 밖의 팀은 TEAM이다', async () => {
  const { call } = await setup();
  const roleOf = (memberId: number, username: string, teamName: string) => {
    const { data } = call<Created>('POST', '/api/v1/admin/accounts', {
      ...NEW_ACCOUNT,
      member_id: memberId,
      username,
      team_name: teamName,
    });
    return call<AdminAccount>('GET', `/api/v1/admin/accounts/${data.admin_id}`).role;
  };
  assert.equal(roleOf(81, 'boaz_new_1', '대표진'), 'SUPER');
  assert.equal(roleOf(82, 'boaz_new_2', '차기대표진'), 'SUPER');
  assert.equal(roleOf(83, 'boaz_new_3', '기획팀'), 'TEAM');
});

test('HOST 계정이 있는 회원은 아이디·비밀번호 없이 보내고, 그 HOST 계정이 운영진 계정으로 바뀐다', async () => {
  const { db, call } = await setup();
  const hostId = hostIdOf(db);
  const [before] = queryAll<{ username: string; password: string }>(
    db,
    'SELECT username, password FROM admin WHERE id = ?',
    [hostId],
  );
  const body = { member_id: 78, team_name: '디자인팀', is_leader: false };

  expectApiError(
    () =>
      call('POST', '/api/v1/admin/accounts', {
        ...body,
        username: 'boaz_x1',
        password: 'Boaz!2027',
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
  // null은 보내지 않은 것과 같다(백엔드 AdminCreateRequest).
  const created = call<Created>('POST', '/api/v1/admin/accounts', {
    ...body,
    username: null,
    password: null,
  });
  assert.equal(created.data.admin_id, hostId);
  const account = call<AdminAccount>('GET', `/api/v1/admin/accounts/${hostId}`);
  assert.deepEqual(
    [account.role, account.team_name, account.username],
    ['TEAM', '디자인팀', before.username],
  );
  assert.equal(
    queryAll<{ password: string }>(db, 'SELECT password FROM admin WHERE id = ?', [hostId])[0]
      .password,
    before.password,
  );
  assert.ok(accountOf(call, 78));
});

test('계정이 없는 회원인데 아이디·비밀번호가 없거나 형식이 틀리면 400이고 계정을 만들지 않는다', async () => {
  const { db, call } = await setup();
  const create = (body: Record<string, unknown>) =>
    call('POST', '/api/v1/admin/accounts', { ...NEW_ACCOUNT, ...body });
  for (const body of [
    { username: undefined },
    { password: undefined },
    { username: 'abc' }, // 4자 미만
    { username: 'a'.repeat(21) },
    { username: 'Boaz_Upper' }, // 대문자
    { username: 'boaz-dash' },
    { username: ' boaz_space ' }, // 백엔드 @Pattern은 공백을 지우지 않는다
    { password: 'weakpw' },
  ]) {
    expectApiError(() => create(body), 400, 'INVALID_INPUT_VALUE');
  }
  assert.equal(accountOf(call, 81), undefined);
  assert.equal(clubRoleOf(db, 81), 'MEMBER');
});

test('요청 DTO에 없는 필드, 그룹리더 팀, is_leader 누락은 400이다', async () => {
  const { call } = await setup();
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', { ...NEW_ACCOUNT, role: 'TEAM' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', { ...NEW_ACCOUNT, team_name: '그룹리더' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  const withoutLeader: Partial<typeof NEW_ACCOUNT> = { ...NEW_ACCOUNT };
  delete withoutLeader.is_leader;
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', withoutLeader),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('없는 회원은 404, 활동 중이 아닌 회원은 409, 이미 운영진이면 409, 아이디가 겹치면 409이다', async () => {
  const { db, call } = await setup();
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', { ...NEW_ACCOUNT, member_id: 9999 }),
    404,
    'MEMBER_NOT_FOUND',
  );
  execute(db, "UPDATE member SET deleted_at = '2026-11-01 00:00:00' WHERE id = 82");
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', { ...NEW_ACCOUNT, member_id: 82 }),
    404,
    'MEMBER_NOT_FOUND',
  );
  execute(db, "UPDATE member SET status = 'WITHDRAWN' WHERE id = 81");
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', NEW_ACCOUNT),
    409,
    'MEMBER_NOT_ACTIVE',
  );
  // 백엔드처럼 아이디 형식(@Pattern)은 회원 상태보다 먼저 본다.
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', { ...NEW_ACCOUNT, username: 'AB' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', { ...NEW_ACCOUNT, member_id: 31 }),
    409,
    'DUPLICATE_MEMBER_ACCOUNT',
  );
  expectApiError(
    () =>
      call('POST', '/api/v1/admin/accounts', {
        ...NEW_ACCOUNT,
        member_id: 83,
        username: 'boaz_plan_1',
      }),
    409,
    'DUPLICATE_USERNAME',
  );
});

test('계정 생성·삭제 권한이 없으면 만들기와 해지는 403이다', async () => {
  const { call, loginAs } = await setup();
  loginAs(5); // 서비스운영팀: 목록은 보지만 만들기·해지는 못 한다
  expectApiError(() => call('POST', '/api/v1/admin/accounts', NEW_ACCOUNT), 403, 'ACCESS_DENIED');
  expectApiError(() => call('DELETE', '/api/v1/admin/accounts/7'), 403, 'ACCESS_DENIED');
});

// ─── ADMIN-04 팀·팀장 여부 수정 ───
test('팀을 바꾸면 역할·기본 권한이 새 팀 기준이 되고 권한 예외가 지워진다', async () => {
  const { call } = await setup();
  const result = call<{ admin_id: number }>('PATCH', '/api/v1/admin/accounts/6', {
    team_name: '대표진',
    is_leader: false,
  });
  assert.deepEqual(result, { admin_id: 6 });
  const moved = call<AdminAccount>('GET', '/api/v1/admin/accounts/6');
  assert.deepEqual([moved.team_name, moved.role, moved.overrides], ['대표진', 'SUPER', {}]);

  call('PATCH', '/api/v1/admin/accounts/6', { team_name: '자료연구팀', is_leader: true });
  const other = call<AdminAccount>('GET', '/api/v1/admin/accounts/6');
  assert.deepEqual([other.role, other.base_set_key, other.is_leader], ['TEAM', 'otherTeam', true]);
});

test('팀장 여부만 바꾸거나 같은 팀을 보내면 권한 예외가 남고, 팀장 수는 제한하지 않는다', async () => {
  const { call } = await setup();
  call('PATCH', '/api/v1/admin/accounts/6', { is_leader: true });
  call('PATCH', '/api/v1/admin/accounts/6', { team_name: '기획팀' });
  const kept = call<AdminAccount>('GET', '/api/v1/admin/accounts/6');
  assert.equal(kept.is_leader, true);
  assert.deepEqual(kept.overrides, { CONTENT_WRITE: true });

  const planners = accountsOf(call).filter((a) => a.team_name === '기획팀');
  planners.forEach((a) =>
    call('PATCH', `/api/v1/admin/accounts/${a.admin_id}`, { is_leader: true }),
  );
  assert.ok(
    accountsOf(call)
      .filter((a) => a.team_name === '기획팀')
      .every((a) => a.is_leader),
  );
});

test('팀 수정 요청의 빈 본문, null, 없는 필드, 팀만 바꾸고 is_leader 누락은 400이다', async () => {
  const { call } = await setup();
  for (const body of [
    {},
    { team_name: null },
    { is_leader: null },
    { role: 'SUPER' },
    { team_name: '디자인팀' },
    { team_name: '그룹리더', is_leader: false },
    { team_name: '   ', is_leader: false },
    // 백엔드는 enum 이름과 글자가 똑같아야 받는다.
    { team_name: ' 대표진 ', is_leader: false },
    { team_name: '새팀', is_leader: false },
  ]) {
    expectApiError(() => call('PATCH', '/api/v1/admin/accounts/6', body), 400);
  }
  assert.equal(call<AdminAccount>('GET', '/api/v1/admin/accounts/6').team_name, '기획팀');
});

test('본인 계정은 403 CANNOT_MODIFY_OWN_ROLE, MASTER·HOST 계정은 403 ACCESS_DENIED이다', async () => {
  const { db, call, loginAs } = await setup();
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/1', { is_leader: false }),
    403,
    'CANNOT_MODIFY_OWN_ROLE',
  );
  // 백엔드처럼 본인 계정에 지금과 같은 값을 보내면 본인 검사는 넘어가고, 대상이 MASTER라 ACCESS_DENIED다.
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/1', { is_leader: true }),
    403,
    'ACCESS_DENIED',
  );
  expectApiError(
    () =>
      call('PATCH', `/api/v1/admin/accounts/${hostIdOf(db)}`, {
        team_name: '기획팀',
        is_leader: false,
      }),
    403,
    'ACCESS_DENIED',
  );
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES
       (2, 'ADMIN_ACCOUNT_WRITE', 'GRANT', 1, '2026-10-17 10:00:00')`,
  );
  loginAs(2);
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/1', { team_name: '기획팀', is_leader: false }),
    403,
    'ACCESS_DENIED',
  );
});

test('계정 주인이 활동 중이 아니면 팀을 바꿀 수 없다(409 MEMBER_NOT_ACTIVE)', async () => {
  const { db, call } = await setup();
  execute(db, "UPDATE member SET status = 'COMPLETED' WHERE id = 31");
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/6', { is_leader: true }),
    409,
    'MEMBER_NOT_ACTIVE',
  );
});

test('수정은 권한을 먼저 확인해, 권한이 없으면 없는 계정 id에도 403이고, 권한이 있으면 404 ADMIN_NOT_FOUND이다', async () => {
  const { call, loginAs } = await setup();
  loginAs(7); // 디자인팀: 타 계정 정보 수정 권한 없음
  expectApiError(() => call('PATCH', '/api/v1/admin/accounts/9999', { is_leader: true }), 403);
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/9999/password', { new_password: 'x' }),
    403,
    'ACCESS_DENIED',
  );
  loginAs(1);
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/9999', { is_leader: true }),
    404,
    'ADMIN_NOT_FOUND',
  );
});

// ─── ADMIN-05 해지 ───
test('계정을 해지하면 { status: 200, data: null }이고 목록과 회원 역할에서 빠진다', async () => {
  const { db, call } = await setup();
  assert.equal(clubRoleOf(db, 28), 'OPERATOR');
  assert.deepEqual(call('DELETE', '/api/v1/admin/accounts/7'), { status: 200, data: null });
  assert.equal(accountOf(call, 28), undefined);
  assert.equal(clubRoleOf(db, 28), 'MEMBER');
  expectApiError(() => call('DELETE', '/api/v1/admin/accounts/7'), 404, 'ADMIN_NOT_FOUND');
});

test('MASTER가 아니면 본인 계정도 해지할 수 있다', async () => {
  const { db, call, loginAs } = await setup();
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES
       (2, 'ADMIN_ACCOUNT_CREATE_DELETE', 'GRANT', 1, '2026-10-17 10:00:00')`,
  );
  loginAs(2);
  call('DELETE', '/api/v1/admin/accounts/2');
  assert.equal(queryAll(db, 'SELECT 1 FROM admin WHERE id = 2').length, 0);
});

test('마지막 MASTER 계정은 400 LAST_MASTER이고, MASTER가 둘이면 하나는 지울 수 있다', async () => {
  const { db, call } = await setup();
  expectApiError(() => call('DELETE', '/api/v1/admin/accounts/1'), 400, 'LAST_MASTER');

  execute(db, "UPDATE admin SET role = 'MASTER' WHERE id = 5");
  call('DELETE', '/api/v1/admin/accounts/5');
  assert.equal(queryAll(db, "SELECT 1 FROM admin WHERE role = 'MASTER'").length, 1);
});

test('지운 경로(운영진 지정·계정 발급·팀 일괄 지정)는 더 이상 없다', async () => {
  const { call } = await setup();
  expectApiError(() => call('PUT', '/api/v1/admin/operators/81', { teamName: '기획팀' }), 404);
  expectApiError(
    () =>
      call('PUT', '/api/v1/admin/accounts/35/credentials', { username: 'boaz_x', password: 'abc' }),
    404,
  );
  expectApiError(
    () =>
      call('PUT', `/api/v1/admin/operator-teams/${encodeURIComponent('기획팀')}`, { userIds: [] }),
    404,
  );
});

test('서비스운영팀·팀장으로 만들거나 옮겨도 MASTER가 생기지 않고, role은 받지 않는다', async () => {
  const { db, call } = await setup();
  const masterIds = () =>
    queryAll<{ id: number }>(db, "SELECT id FROM admin WHERE role = 'MASTER'").map((r) => r.id);
  const serviceLead = { team_name: '서비스운영팀', is_leader: true };
  const create = { ...NEW_ACCOUNT, ...serviceLead };

  expectApiError(
    () => call('POST', '/api/v1/admin/accounts', { ...create, role: 'MASTER' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/5', { ...serviceLead, role: 'MASTER' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  call('POST', '/api/v1/admin/accounts', create);
  call('PATCH', '/api/v1/admin/accounts/5', serviceLead);
  assert.deepEqual(masterIds(), [1]);
});

// ─── 권한·비밀번호(이 작업 범위 밖, 필드 이름만 바뀜) ───

test('서비스운영팀장(MASTER) 비밀번호는 다른 MASTER도, 권한을 받은 비MASTER도 재설정할 수 없다', async () => {
  const { db, call, loginAs } = await setup();
  execute(db, "UPDATE admin SET role = 'MASTER' WHERE id = 5");
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES
       (7, 'ADMIN_ACCOUNT_WRITE', 'GRANT', 1, '2026-10-17 10:00:00')`,
  );
  for (const actorId of [5, 7]) {
    loginAs(actorId);
    expectApiError(
      () => call('PATCH', '/api/v1/admin/accounts/1/password', { new_password: 'Boaz!2030' }),
      400,
      'CANNOT_MODIFY_MASTER_CREDENTIALS',
    );
  }
});

test('MASTER 본인은 현재 비밀번호로 바꿀 수 있다', async () => {
  const { call } = await setup();
  assert.deepEqual(
    call('PATCH', '/api/v1/admin/accounts/1/password', {
      current_password: 'Boaz!2026',
      new_password: 'Boaz!2030',
    }),
    { status: 200, data: null },
  );
});

test("'05' 형태의 본인 id도 본인으로 보아 현재 비밀번호를 요구한다", async () => {
  const { call, loginAs } = await setup();
  // 1번은 "타 계정 정보 수정"이 있어, 타인으로 판정되면 현재 비밀번호 없이 바뀐다.
  loginAs(1);
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/01/password', { new_password: 'Boaz!2030' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  // 7번은 "타 계정 정보 수정"이 없어, 타인으로 판정되면 403이다.
  loginAs(7);
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/07/password', { new_password: 'Boaz!2030' }),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('세션이 없으면 운영진 계정 API는 1번 계정으로 보지 않고 401이다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(adminAccountRoutes);
  expectApiError(
    () => router.dispatch(db, 'GET', '/api/v1/admin/accounts/me'),
    401,
    'TOKEN_NOT_FOUND',
  );
  expectApiError(
    () => router.dispatch(db, 'GET', '/api/v1/admin/accounts'),
    401,
    'TOKEN_NOT_FOUND',
  );
});

test('권한 저장은 기본 세트와 다른 항목만 예외로 남긴다', async () => {
  const { call } = await setup();
  const designer = call<AdminAccount[]>('GET', '/api/v1/admin/accounts').find(
    (a) => a.admin_id === 7,
  )!;
  const desired = [...designer.effective_permissions, 'APPLICANT_CSV_READ'].filter(
    (key) => key !== 'FINAL_DECISION_READ',
  );
  const saved = call<AdminAccount>('PUT', '/api/v1/admin/accounts/7/permissions', {
    permissions: desired,
  });
  assert.deepEqual(saved.overrides, { APPLICANT_CSV_READ: true, FINAL_DECISION_READ: false });
});

test('"타 계정 정보 수정" 권한은 본인에게서 회수할 수 없고, 다른 계정에서는 회수할 수 있다', async () => {
  const { call, loginAs } = await setup();
  const permissionsOf = (accountId: number) =>
    call<AdminAccount[]>('GET', '/api/v1/admin/accounts').find((a) => a.admin_id === accountId)!
      .effective_permissions;
  const save = (accountId: number, permissions: string[]) =>
    call<AdminAccount>('PUT', `/api/v1/admin/accounts/${accountId}/permissions`, { permissions });
  const without = (accountId: number) =>
    permissionsOf(accountId).filter((key) => key !== 'ADMIN_ACCOUNT_WRITE');
  // 서비스운영팀장(1번)은 계정별 권한 수정 대상이 아니라 늘 이 권한을 가진다. 5번에게 권한 수정 권한까지 준다.
  save(5, [...permissionsOf(5), 'ADMIN_ACCOUNT_WRITE', 'ADMIN_PERMISSION_WRITE']);
  loginAs(5);

  expectApiError(() => save(5, without(5)), 409, 'CANNOT_REVOKE_OWN_ACCOUNT_WRITE');
  expectApiError(() => call('DELETE', '/api/v1/admin/accounts/5'), 403);

  loginAs(1);
  const revoked = save(5, without(5));
  assert.ok(!revoked.effective_permissions.includes('ADMIN_ACCOUNT_WRITE'));
});

test('"권한 부여" 권한도 본인에게서 회수할 수 없다', async () => {
  const { call, loginAs } = await setup();
  const permissionsOf = (accountId: number) =>
    call<AdminAccount[]>('GET', '/api/v1/admin/accounts').find((a) => a.admin_id === accountId)!
      .effective_permissions;
  const save = (accountId: number, permissions: string[]) =>
    call<AdminAccount>('PUT', `/api/v1/admin/accounts/${accountId}/permissions`, { permissions });
  const withoutGrant = (accountId: number) =>
    permissionsOf(accountId).filter((key) => key !== 'ADMIN_PERMISSION_WRITE');
  save(5, [...permissionsOf(5), 'ADMIN_PERMISSION_WRITE']);
  loginAs(5);

  expectApiError(() => save(5, withoutGrant(5)), 409, 'CANNOT_REVOKE_OWN_PERMISSION_WRITE');
});

test('본인 비밀번호는 현재 비밀번호가 맞아야 바뀐다', async () => {
  const { call, loginAs } = await setup();
  loginAs(7);
  expectApiError(
    () =>
      call('PATCH', '/api/v1/admin/accounts/7/password', {
        current_password: 'wrong',
        new_password: 'Boaz!2030',
      }),
    400,
    'INVALID_CURRENT_PASSWORD',
  );
  // 본인 변경인데 현재 비밀번호가 없으면 백엔드 ADMIN-06처럼 400 INVALID_INPUT_VALUE다.
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/7/password', { new_password: 'Boaz!2030' }),
    400,
    'INVALID_INPUT_VALUE',
  );
  // 성공 응답은 백엔드 ADMIN-06처럼 { status: 200, data: null }이다.
  assert.deepEqual(
    call('PATCH', '/api/v1/admin/accounts/7/password', {
      current_password: 'Boaz!2026',
      new_password: 'Boaz!2030',
    }),
    { status: 200, data: null },
  );
  expectApiError(
    () => call('PATCH', '/api/v1/admin/accounts/6/password', { new_password: 'Boaz!2030' }),
    403,
  );
});

test('새 비밀번호가 규칙에 맞지 않으면 400 INVALID_INPUT_VALUE이고 비밀번호가 바뀌지 않는다', async () => {
  const { call, loginAs } = await setup();
  loginAs(7);
  const change = (newPassword: string) =>
    call('PATCH', '/api/v1/admin/accounts/7/password', {
      current_password: 'Boaz!2026',
      new_password: newPassword,
    });

  // 7자, 숫자 없음, 영문 없음, 특수문자 없음, 허용 목록 밖의 특수문자뿐
  for (const value of ['Boaz!20', 'Boazboaz!', '12345678!', 'Boaz2026', 'Boaz2026~']) {
    expectApiError(() => change(value), 400, 'INVALID_INPUT_VALUE');
  }
  // 앞뒤 공백은 지우지 않고 비밀번호의 일부로 받는다.
  assert.deepEqual(change(' Boaz!2030 '), { status: 200, data: null });
});

test('운영진 계정이 있는 회원은 회원 DB에서 지울 수 없다(외래 키)', async () => {
  const { db } = await setup();
  assert.throws(() => execute(db, 'DELETE FROM member WHERE id = 15'), /FOREIGN KEY/);
});

test('팀장이 바뀌면 맡은 그룹도 새 팀장의 운영진 계정으로 옮겨진다', async () => {
  const { db, call } = await setup();
  const leadershipOf = (accountId: number) =>
    call<AdminAccount[]>('GET', '/api/v1/admin/accounts').find((a) => a.admin_id === accountId)!
      .leadership;

  const leaderAccountsOf = (groupId: string) =>
    queryAll<{ id: number }>(db, 'SELECT id FROM admin')
      .map((row) => row.id)
      .filter((id) => ledGroupsOf(db, id).includes(groupId));

  makeDualLeader(db);
  execute(db, "UPDATE teams SET leader_id = 22 WHERE id = 'adv_t1'");
  assert.deepEqual(leadershipOf(8), ['STUDY']);
  assert.deepEqual(leaderAccountsOf('adv_t1'), [4]);

  // 운영진 계정이 없는 회원이 팀장이 되면 그 팀은 어느 계정에도 붙지 않는다.
  setStudyLeader(db, 5, 83);
  assert.deepEqual(leadershipOf(8), []);
  assert.deepEqual(leaderAccountsOf('5'), []);
});

test('현재 반기가 바뀌면 맡은 그룹을 새 현재 반기 팀 기준으로 다시 만든다', async () => {
  const { db, call } = await setup();
  const leadershipOf = (accountId: number) =>
    call<AdminAccount[]>('GET', '/api/v1/admin/accounts').find((a) => a.admin_id === accountId)!
      .leadership;
  const setCurrent = (cohort: number) => {
    execute(db, 'UPDATE cohorts SET is_current = 0 WHERE is_current = 1');
    execute(db, 'UPDATE cohorts SET is_current = 1 WHERE cohort = ?', [cohort]);
  };
  const current = Number(
    db.exec('SELECT cohort FROM cohorts WHERE is_current = 1')[0].values[0][0],
  );

  makeDualLeader(db);
  assert.deepEqual(leadershipOf(8), ['ADV', 'STUDY']);

  // 지난 반기로 넘기면 이번 반기 팀의 연결이 남지 않는다.
  setCurrent(current - 1);
  assert.deepEqual(leadershipOf(8), []);

  // 다시 현재 반기로 돌리면, 현재 반기가 아닐 때 팀장이 정해진 팀도 연결된다.
  setCurrent(current);
  assert.deepEqual(leadershipOf(8), ['ADV', 'STUDY']);
});

test('권한 저장은 없는 권한 키를 400으로, 권한 부여 권한이 없으면 403으로 거부한다', async () => {
  const { call, loginAs } = await setup();
  expectApiError(
    () =>
      call('PUT', '/api/v1/admin/accounts/7/permissions', {
        permissions: ['CONTENT_WRITE', 'NOT_A_PERMISSION'],
      }),
    400,
    'UNKNOWN_PERMISSION',
  );
  expectApiError(
    () => call('PUT', '/api/v1/admin/accounts/7/permissions', { permissions: 'CONTENT_WRITE' }),
    400,
  );

  loginAs(5); // 서비스운영팀: 권한 부여(커스텀) 권한 없음
  expectApiError(
    () => call('PUT', '/api/v1/admin/accounts/7/permissions', { permissions: [] }),
    403,
    'ACCESS_DENIED',
  );
});

test('계정 통합 목록은 운영진 계정과 HOST 계정을 회원 단위로 합치고 맡은 그룹을 싣는다', async () => {
  const { db, call, loginAs } = await setup();
  makeDualLeader(db);
  const holders = call<AccountHolder[]>('GET', '/api/v1/admin/account-holders');

  // 운영진 40명 + HOST 계정만 있는 4명(host_c·host_adv_vis1·host_adv_eng1·host_b의 주인)
  assert.equal(holders.length, 44);
  assert.equal(new Set(holders.map((holder) => holder.key)).size, holders.length);

  // 운영지원팀 운영진이면서 ADV·스터디 팀장인 전혜린: 운영진 계정 하나로 두 그룹을 맡는다(HOST 계정 없음)
  const dual = holders.find((holder) => holder.userId === 70)!;
  assert.equal(dual.adminAccount?.team_name, '운영지원팀');
  assert.deepEqual(dual.hostLogins, []);
  assert.deepEqual(dual.leaderGroups.map((group) => group.teamId).sort(), ['5', 'adv_t1']);

  // HOST 계정만 있는 사람은 운영진 계정이 없다
  const hostOnly = holders.find((holder) => holder.userId === 78)!;
  assert.equal(hostOnly.adminAccount, null);
  assert.deepEqual(
    hostOnly.leaderGroups.map((group) => group.groupType),
    ['ADV'],
  );

  loginAs(7); // 계정 목록 조회 권한 없음
  expectApiError(() => call('GET', '/api/v1/admin/account-holders'), 403, 'ACCESS_DENIED');
});

test('모든 운영진 계정에는 아이디가 있다(시드 35~40번 포함)', async () => {
  const { call } = await setup();
  const accounts = call<AdminAccount[]>('GET', '/api/v1/admin/accounts');
  assert.deepEqual(
    accounts.filter((account) => typeof account.username !== 'string' || !account.username),
    [],
  );
  const usernameOf = (id: number) => accounts.find((account) => account.admin_id === id)?.username;
  assert.deepEqual([35, 36, 37, 38, 39, 40].map(usernameOf), [
    'boaz_design_4',
    'boaz_design_5',
    'boaz_design_6',
    'boaz_plan_4',
    'boaz_plan_5',
    'boaz_plan_6',
  ]);
  assert.equal(new Set(accounts.map((account) => account.username)).size, accounts.length);
});

test('서비스운영팀장(MASTER) 계정의 권한은 계정별로 고칠 수 없다(400 PERMISSION_CUSTOM_NOT_ALLOWED)', async () => {
  const { call } = await setup();

  expectApiError(
    () => call('PUT', '/api/v1/admin/accounts/1/permissions', { permissions: [] }),
    400,
    'PERMISSION_CUSTOM_NOT_ALLOWED',
  );
});

test('고를 수 있는 팀 목록은 백엔드 enum 팀만이고, DB에 다른 팀 이름이 있어도 넣지 않는다', async () => {
  const { call, db } = await setup();
  execute(
    db,
    "UPDATE admin SET team_name = '새팀' WHERE id = (SELECT MAX(id) FROM admin WHERE role = 'TEAM')",
  );
  const catalog = call<PermissionCatalog>('GET', '/api/v1/admin/permissions');
  assert.deepEqual([...catalog.teamNames].sort(), [...ADMIN_TEAM_NAMES].sort());
});
