/** 회원 임시 API(MEM-01 목록, MEM-02 등록, MEM-03 수정, MEM-05 선택지, MEM-06 탈동 목록, MEM-07 한 명)와 동명이인 구분값. */
import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type {
  MemberListItem,
  MemberOptionItem,
  WithdrawnMemberPage,
} from '../src/entities/club-member/model/memberDto';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const list = (query: string) =>
    (router.dispatch(db, 'GET', `/api/v1/admin/members${query}`) as { data: MemberListItem[] })
      .data;
  return { router, db, list };
}

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

test('요청한 상태(반복·쉼표 모두)의 회원만 부문 → 이름 순으로 돌려준다', async () => {
  const { list } = await setup();
  const repeated = list('?status=ACTIVE&status=COMPLETED');
  const comma = list('?status=ACTIVE,COMPLETED');

  assert.ok(repeated.length > 0);
  assert.deepEqual(comma, repeated);
  assert.ok(repeated.every((m) => m.status === 'ACTIVE' || m.status === 'COMPLETED'));
  const rank = { ANALYSIS: 0, VISUALIZATION: 1, ENGINEERING: 2 };
  repeated.slice(1).forEach((m, i) => {
    const prev = repeated[i];
    assert.ok(
      rank[prev.track] < rank[m.track] ||
        (prev.track === m.track && prev.name.localeCompare(m.name, 'ko') <= 0),
    );
  });
});

test('term·track으로 거른다', async () => {
  const { list } = await setup();
  const members = list('?status=ACTIVE,COMPLETED&term=26&track=ANALYSIS');

  assert.ok(members.length > 0);
  assert.ok(members.every((m) => m.term === 26 && m.track === 'ANALYSIS'));
});

test('status가 없으면 400 MISSING_PARAMETER, 모르는 값이면 400 INVALID_PARAMETER_TYPE', async () => {
  const { list } = await setup();

  expectApiError(() => list(''), 400, 'MISSING_PARAMETER');
  expectApiError(() => list('?status=ALL'), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => list('?status=ACTIVE&track=ALL'), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => list('?status=ACTIVE&term=0'), 400, 'INVALID_PARAMETER_TYPE');
});

test('MEM-01로 받은 member_id를 반기 명단 등록(ATT-19)에 보내면 반기 명단 조회(ATT-18)에 나온다', async () => {
  const { router, db, list } = await setup();
  const BASE = '/api/v1/admin/attendance';
  const call = <T>(method: 'GET' | 'POST', path: string, body?: unknown) =>
    (router.dispatch(db, method, path, body) as { data: T }).data;
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  // 진행 예정 27-1(BASE 28, ADV 27): 25기 수료 회원은 자동 명단에 없다.
  const { id } = call<{ id: number }>('POST', `${BASE}/seasons`, {
    name: '27-1',
    half: 'H1',
    base_term: 28,
    adv_term: 27,
    score_rule_set_id: 1,
    periods: [
      { period_type: 'VACATION', start_date: '2026-12-28', end_date: '2027-02-28' },
      { period_type: 'SEMESTER', start_date: '2027-03-01', end_date: '2027-06-27' },
    ],
    base_start_on: '2027-01-04',
    adv_start_on: '2027-01-04',
    vacation_study_start_on: '2027-01-04',
    semester_study_start_on: '2027-03-01',
    base_weekdays: [
      { track: 'VISUALIZATION', day_of_week: 'MONDAY' },
      { track: 'ENGINEERING', day_of_week: 'WEDNESDAY' },
      { track: 'ANALYSIS', day_of_week: 'THURSDAY' },
    ],
  });
  const rosterIds = () =>
    call<{ enrollments: { member_id: number }[] }>(
      'GET',
      `${BASE}/seasons/${id}/enrollments`,
    ).enrollments.map((row) => row.member_id);
  const picked = list('?status=COMPLETED&term=25')[0];
  assert.ok(!rosterIds().includes(picked.member_id));

  call('POST', `${BASE}/seasons/${id}/enrollments`, {
    enrollments: [{ member_id: picked.member_id, season_role: 'COMPLETED' }],
  });

  assert.ok(rosterIds().includes(picked.member_id));
});

// ---- MEM-02 등록, MEM-03 수정 ----

const BASE = '/api/v1/admin/members';

async function setupWrite() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const call = <T>(method: string, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as { status: number; data: T };
  const create = (body: Record<string, unknown>) =>
    call<{ member_id: number }>('POST', BASE, body).data.member_id;
  const patch = (id: number, body: Record<string, unknown>) =>
    call<{ member_id: number; version: number }>('PATCH', `${BASE}/${id}`, body).data;
  const find = (id: number) =>
    call<MemberListItem[]>(
      'GET',
      `${BASE}?status=ACTIVE,COMPLETED,NOT_COMPLETED,WITHDRAWN,EXPELLED`,
    ).data.find((member) => member.member_id === id);
  return { db, call, create, patch, find };
}

const newMember = { name: '이동명', term: 26, track: 'ANALYSIS', status: 'COMPLETED' };

test('등록하면 201과 member_id를 주고, 반기 명단에는 넣지 않는다', async () => {
  const { db, call, find } = await setupWrite();
  const response = call<{ member_id: number }>('POST', BASE, {
    ...newMember,
    status: 'ACTIVE',
    phone: '01000000000',
    birth_date: '1998-03-15',
  });
  assert.equal(response.status, 201);
  const member = find(response.data.member_id);
  assert.equal(member?.display_name, '이동명');
  assert.equal(member?.name_suffix, null);
  assert.equal(member?.version, 0);
  assert.equal(member?.email, null);
  const enrollments = queryAll(db, 'SELECT 1 FROM member_enrollment WHERE member_id = ?', [
    response.data.member_id,
  ]);
  assert.equal(enrollments.length, 0);
});

test('같은 기수·부문·이름이 생기면 두 사람 모두 출생연도로 구분하고, 먼저 있던 회원의 version도 올린다', async () => {
  const { create, find } = await setupWrite();
  const first = create({ ...newMember, birth_date: '1998-03-15' });
  const second = create({ ...newMember, birth_date: '1999-07-01' });
  assert.equal(find(first)?.display_name, '이동명98');
  assert.equal(find(first)?.version, 1);
  assert.equal(find(second)?.display_name, '이동명99');
  // 부문이 다르면 동명이인이 아니다.
  const other = create({ ...newMember, track: 'ENGINEERING' });
  assert.equal(find(other)?.name_suffix, null);
});

test('구분값을 정할 수 없으면 409 MEMBER_NAME_CONFLICT이고 아무것도 저장하지 않는다', async () => {
  const { db, create } = await setupWrite();
  const first = create({ ...newMember, birth_date: '1998-03-15' });
  const count = () => queryAll(db, "SELECT 1 FROM member WHERE name = '이동명'").length;
  expectApiError(
    () => create({ ...newMember, birth_date: '1998-11-30' }),
    409,
    'MEMBER_NAME_CONFLICT',
  );
  expectApiError(() => create(newMember), 409, 'MEMBER_NAME_CONFLICT');
  assert.equal(count(), 1);
  const suffix = queryAll<{ name_suffix: string | null }>(
    db,
    'SELECT name_suffix FROM member WHERE id = ?',
    [first],
  )[0].name_suffix;
  assert.equal(suffix, null);
});

test('등록 요청이 명세와 다르면 400 INVALID_INPUT_VALUE다', async () => {
  const { create } = await setupWrite();
  const invalid = (body: Record<string, unknown>) =>
    expectApiError(() => create(body), 400, 'INVALID_INPUT_VALUE');
  invalid({ ...newMember, parallel_track: 'ENGINEERING' });
  invalid({ ...newMember, name: '   ' });
  invalid({ ...newMember, track: 'ALL' });
  invalid({ ...newMember, status: undefined });
  invalid({ ...newMember, term: 0 });
  invalid({ ...newMember, phone: '  ' });
  invalid({ ...newMember, email: 'not-an-email' });
  invalid({ ...newMember, birth_date: '2001-02-30' });
});

test('전화번호는 등록·수정 모두 구분자를 지워 숫자만 저장하고, 형식이 틀리면 400 INVALID_PHONE_FORMAT이다', async () => {
  const { db, create, patch, find } = await setupWrite();
  const id = create({ ...newMember, phone: '010-0000-0000' });
  assert.equal(find(id)?.phone, '01000000000');
  let version = find(id)!.version;
  // 구분자만 다른 같은 번호는 바뀐 값이 아니다.
  for (const phone of ['01000000000', '010 0000 0000', '010.0000.0000']) {
    assert.equal(patch(id, { version, phone }).version, version);
  }
  version = patch(id, { version, phone: '010.0000.0001' }).version;
  assert.equal(find(id)?.phone, '01000000001');
  for (const phone of ['010-0000', '010-0000-000a', '---']) {
    expectApiError(() => create({ ...newMember, phone }), 400, 'INVALID_PHONE_FORMAT');
    expectApiError(() => patch(id, { version, phone }), 400, 'INVALID_PHONE_FORMAT');
  }
  // 보내지 않으면 그대로 두고, null이면 지운다.
  version = patch(id, { version, major: '통계학' }).version;
  assert.equal(find(id)?.phone, '01000000001');
  version = patch(id, { version, phone: null }).version;
  assert.equal(find(id)?.phone, null);
  // 규칙 이전에 저장된 값은 전화번호를 보내지 않은 수정에서 바꾸지 않는다.
  db.run("UPDATE member SET phone = '02-000-0000' WHERE id = ?", [id]);
  patch(id, { version, major: '수학' });
  assert.equal(find(id)?.phone, '02-000-0000');
});

test('수정은 version을 확인하고, 바뀐 값이 있을 때만 version을 올린다', async () => {
  const { patch, find } = await setupWrite();
  const { version } = find(6)!;
  expectApiError(() => patch(6, { major: '통계학' }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => patch(6, { version }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => patch(9999, { version, major: '통계학' }), 404, 'MEMBER_NOT_FOUND');
  expectApiError(
    () => patch(6, { version: version + 1, major: '통계학' }),
    409,
    'OPTIMISTIC_LOCK_CONFLICT',
  );
  assert.equal(patch(6, { version, major: '통계학' }).version, version + 1);
  assert.equal(find(6)?.major, '통계학');
  // 같은 값을 다시 보내면 저장하지 않는다.
  assert.equal(patch(6, { version: version + 1, major: '통계학' }).version, version + 1);
  // null은 선택 칸을 지우고, 필수 칸에는 400이다.
  patch(6, { version: version + 1, major: null });
  assert.equal(find(6)?.major, null);
  expectApiError(() => patch(6, { version: version + 2, name: null }), 400, 'INVALID_INPUT_VALUE');
});

test('활동 회원의 이름·기수·부문은 409 MEMBER_IDENTITY_LOCKED, 상태 변경은 계정·리더 여부로 막는다', async () => {
  const { patch, find } = await setupWrite();
  const versionOf = (id: number) => find(id)!.version;
  expectApiError(
    () => patch(71, { version: versionOf(71), name: '김서아' }),
    409,
    'MEMBER_IDENTITY_LOCKED',
  );
  // 운영진 계정이 있는 회원은 수료·미수료로 바꿀 수 없다.
  expectApiError(
    () => patch(12, { version: versionOf(12), status: 'NOT_COMPLETED' }),
    409,
    'MEMBER_HAS_OPERATOR_ADMIN',
  );
  // 현재 반기 팀장은 탈퇴·제명으로 바꿀 수 없다.
  expectApiError(
    () => patch(49, { version: versionOf(49), status: 'WITHDRAWN' }),
    409,
    'MEMBER_IS_GROUP_LEADER',
  );
  expectApiError(
    () => patch(12, { version: versionOf(12), status: 'EXPELLED' }),
    409,
    'MEMBER_HAS_ACTIVE_ADMIN',
  );
  patch(6, { version: versionOf(6), status: 'EXPELLED' });
  assert.equal(find(6)?.status, 'EXPELLED');
});

test('생년월일을 고치면 구분값도 고치고, 이름을 고쳐 동명이인이 되면 구분값을 붙인다', async () => {
  const { create, patch, find } = await setupWrite();
  const first = create({ ...newMember, birth_date: '1998-03-15' });
  const second = create({ ...newMember, name: '이다른', birth_date: '1999-07-01' });
  patch(second, { version: 0, name: '이동명' });
  assert.equal(find(first)?.display_name, '이동명98');
  assert.equal(find(second)?.display_name, '이동명99');
  patch(second, { version: find(second)!.version, birth_date: '2000-01-01' });
  assert.equal(find(second)?.display_name, '이동명00');
  expectApiError(
    () => patch(second, { version: find(second)!.version, birth_date: '1998-12-01' }),
    409,
    'MEMBER_NAME_CONFLICT',
  );
});

test('수정 요청의 형식 오류는 없는 회원·틀린 version보다 먼저 400이다', async () => {
  const { patch } = await setupWrite();
  expectApiError(() => patch(72, { version: 99, email: 'x' }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => patch(9999, { version: 0, name: ' ' }), 400, 'INVALID_INPUT_VALUE');
});

test('출결 쪽 응답(그룹, 반기 명단, 스터디 출결표, 점수)도 회원의 구분값을 그대로 준다', async () => {
  const { router, db } = await setup();
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  db.run("UPDATE member SET name_suffix = '98'");
  const group = queryAll<{ id: number; season_id: number }>(
    db,
    `SELECT g.id, g.activity_season_id AS season_id FROM activity_group g
       JOIN activity_season s ON s.id = g.activity_season_id
      WHERE s.status = 'ACTIVE' AND g.group_type = 'STUDY'
        AND EXISTS (SELECT 1 FROM group_membership gm WHERE gm.group_id = g.id)
      LIMIT 1`,
  )[0];
  const ATT = '/api/v1/admin/attendance';
  const suffixesOf = (path: string) => [
    ...new Set(
      [
        ...JSON.stringify(router.dispatch(db, 'GET', path)).matchAll(/"name_suffix":("98"|null)/g),
      ].map((match) => match[1]),
    ),
  ];
  for (const path of [
    `${ATT}/groups/${group.id}`,
    `${ATT}/seasons/${group.season_id}/enrollments`,
    `${ATT}/study/groups/${group.id}/sheet`,
    `${ATT}/seasons/${group.season_id}/scores`,
  ]) {
    assert.deepEqual(suffixesOf(path), ['"98"'], path);
  }
});

// ─── 조회: MEM-05 선택지, MEM-06 탈동 목록, MEM-07 한 명 ───

const get = <T>(
  router: ReturnType<typeof createRouter>,
  db: Parameters<ReturnType<typeof createRouter>['dispatch']>[0],
  url: string,
) => (router.dispatch(db, 'GET', url) as { data: T }).data;

test('MEM-01은 운영진 계정의 팀과 팀장 여부를 주고, 계정이 없거나 HOST면 둘 다 null이다', async () => {
  const { db, list } = await setup();
  const operator = queryAll<{ member_id: number; is_team_lead: number }>(
    db,
    "SELECT member_id, is_team_lead FROM admin WHERE role <> 'HOST' LIMIT 1",
  )[0];
  const host = queryAll<{ member_id: number }>(
    db,
    "SELECT member_id FROM admin WHERE role = 'HOST' LIMIT 1",
  )[0];
  const all = list('?status=ACTIVE,COMPLETED,NOT_COMPLETED,WITHDRAWN,EXPELLED');

  const operatorRow = all.find((m) => m.member_id === operator.member_id)!;
  assert.notEqual(operatorRow.team_name, null);
  assert.equal(operatorRow.is_leader, operator.is_team_lead === 1);
  const hostRow = all.find((m) => m.member_id === host.member_id)!;
  assert.equal(hostRow.team_name, null);
  assert.equal(hostRow.is_leader, null);
});

test('MEM-06은 탈동·미수료·제명만 기수 → 부문 → 이름 순으로 7명씩 주고, 범위 밖 쪽은 빈 목록이다', async () => {
  const { router, db } = await setup();
  // 활동 회원 10명을 탈동·미수료·제명으로 나눠 바꾼다.
  const ids = queryAll<{ id: number }>(
    db,
    "SELECT id FROM member WHERE status = 'ACTIVE' AND deleted_at IS NULL LIMIT 10",
  ).map((row) => row.id);
  ids.forEach((id, index) => {
    const status = ['WITHDRAWN', 'NOT_COMPLETED', 'EXPELLED'][index % 3];
    db.run('UPDATE member SET status = ? WHERE id = ?', [status, id]);
  });
  const total = queryAll<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM member WHERE deleted_at IS NULL AND status IN ('WITHDRAWN','NOT_COMPLETED','EXPELLED')",
  )[0].n;
  type Page = WithdrawnMemberPage;

  const first = get<Page>(router, db, `${BASE}/withdrawn`);
  assert.equal(first.current_page, 1);
  assert.equal(first.size, 7);
  assert.equal(first.total_size, total);
  assert.equal(first.total_pages, Math.ceil(total / 7));
  assert.equal(first.members.length, Math.min(7, total));
  assert.equal(first.has_previous, false);
  assert.equal(first.has_next, total > 7);
  assert.ok(first.members.every((m) => !('team_name' in m) && !('is_leader' in m)));

  const pages = Array.from({ length: first.total_pages }, (_, i) =>
    get<Page>(router, db, `${BASE}/withdrawn?page=${i + 1}`),
  );
  const members = pages.flatMap((page) => page.members);
  assert.equal(members.length, total);
  assert.ok(members.every((m) => ['WITHDRAWN', 'NOT_COMPLETED', 'EXPELLED'].includes(m.status)));
  assert.ok(ids.every((id) => members.some((m) => m.member_id === id)));
  const rank = { ANALYSIS: 0, VISUALIZATION: 1, ENGINEERING: 2 };
  members.slice(1).forEach((m, i) => {
    const prev = members[i];
    assert.ok(
      prev.term < m.term ||
        (prev.term === m.term &&
          (rank[prev.track] < rank[m.track] ||
            (prev.track === m.track && prev.name.localeCompare(m.name, 'ko') <= 0))),
    );
  });

  const beyond = get<Page>(router, db, `${BASE}/withdrawn?page=${first.total_pages + 1}`);
  assert.deepEqual(beyond.members, []);
  expectApiError(
    () => router.dispatch(db, 'GET', `${BASE}/withdrawn?page=0`),
    400,
    'INVALID_PAGINATION',
  );
  expectApiError(
    () => router.dispatch(db, 'GET', `${BASE}/withdrawn?page=abc`),
    400,
    'INVALID_PARAMETER_TYPE',
  );
});

test('MEM-07은 상태와 관계없이 한 명을 MEM-01과 같은 모양으로 주고, 없거나 지운 회원은 404다', async () => {
  const { router, db, list } = await setup();
  const member = list('?status=ACTIVE')[0];
  assert.deepEqual(get<MemberListItem>(router, db, `${BASE}/${member.member_id}`), member);

  db.run("UPDATE member SET status = 'EXPELLED' WHERE id = ?", [member.member_id]);
  assert.equal(get<MemberListItem>(router, db, `${BASE}/${member.member_id}`).status, 'EXPELLED');

  db.run("UPDATE member SET deleted_at = '2026-12-20' WHERE id = ?", [member.member_id]);
  expectApiError(
    () => router.dispatch(db, 'GET', `${BASE}/${member.member_id}`),
    404,
    'MEMBER_NOT_FOUND',
  );
  expectApiError(() => router.dispatch(db, 'GET', `${BASE}/9999`), 404, 'MEMBER_NOT_FOUND');
});

test('경로의 회원 id가 양의 정수가 아니면 조회, 수정, 삭제 모두 400이다', async () => {
  const { router, db } = await setup();
  for (const id of ['no-such-member', '0', '1.5', '1e2', '0x10']) {
    for (const [method, body] of [
      ['GET'],
      ['PATCH', { version: 0, major: '통계학' }],
      ['DELETE'],
    ] as const) {
      expectApiError(
        () => router.dispatch(db, method, `${BASE}/${id}`, body),
        400,
        'INVALID_PARAMETER_TYPE',
      );
    }
  }
});

test('MEM-05는 운영진 계정이 없는 활동 회원만 기수 → 부문 → 이름 순으로 주고, HOST 계정이 있으면 admin_id를 준다', async () => {
  const { router, db } = await setup();
  // MEM-05는 운영진 계정 생성·삭제 권한이 필요하다. 1번은 서비스운영팀장, 7번은 디자인팀(권한 없음)이다.
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 7 });
  assert.throws(
    () => get(router, db, `${BASE}/options`),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const options = get<MemberOptionItem[]>(router, db, `${BASE}/options`);
  const operators = new Set(
    queryAll<{ member_id: number }>(db, "SELECT member_id FROM admin WHERE role <> 'HOST'").map(
      (row) => row.member_id,
    ),
  );
  const hosts = queryAll<{ id: number; member_id: number }>(
    db,
    "SELECT id, member_id FROM admin WHERE role = 'HOST'",
  );
  const active = queryAll<{ id: number }>(
    db,
    "SELECT id FROM member WHERE status = 'ACTIVE' AND deleted_at IS NULL",
  ).filter((row) => !operators.has(row.id));

  assert.equal(options.length, active.length);
  assert.ok(options.every((option) => !operators.has(option.member_id)));
  assert.ok(options.every((option) => !('phone' in option) && !('email' in option)));
  const activeHost = hosts.find((host) => options.some((o) => o.member_id === host.member_id));
  if (activeHost) {
    assert.equal(
      options.find((o) => o.member_id === activeHost.member_id)?.admin_id,
      activeHost.id,
    );
  }
  options.slice(1).forEach((o, i) => assert.ok(options[i].term <= o.term));
});

// ── MEM-04 잘못 등록한 회원 삭제, MEM-08 기수 일괄 수료 ───────────────────

type Router = Awaited<ReturnType<typeof setup>>['router'];
type Db = Awaited<ReturnType<typeof setup>>['db'];

const deleteMember = (router: Router, db: Db, memberId: number) =>
  router.dispatch(db, 'DELETE', `/api/v1/admin/members/${memberId}`);
const completeTerm = (router: Router, db: Db, body: unknown) =>
  router.dispatch(db, 'POST', '/api/v1/admin/members/completion', body) as {
    data: { term: number; completed_count: number };
  };

test('MEM-04는 반기 등록이나 관리자 계정(HOST 포함)이 있으면 409, 없는 회원은 404다', async () => {
  const { router, db } = await setup();
  expectApiError(() => deleteMember(router, db, 9999), 404, 'MEMBER_NOT_FOUND');

  const enrolled = queryAll<{ id: number }>(
    db,
    `SELECT u.id FROM member u WHERE u.deleted_at IS NULL
        AND u.id IN (SELECT member_id FROM member_enrollment WHERE deleted_at IS NULL)
        AND u.id NOT IN (SELECT member_id FROM admin WHERE member_id IS NOT NULL) LIMIT 1`,
  )[0].id;
  expectApiError(() => deleteMember(router, db, enrolled), 409, 'MEMBER_HAS_ENROLLMENTS');

  // HOST 계정 주인(45)도 반기 등록을 지운 뒤 계정 때문에 막힌다.
  queryAll(
    db,
    "UPDATE member_enrollment SET deleted_at = datetime('now') WHERE member_id = ?",
    [45],
  );
  expectApiError(() => deleteMember(router, db, 45), 409, 'MEMBER_HAS_ADMIN_REFERENCES');
});

test('MEM-04가 성공하면 회원을 지운 것으로 표시하고(soft delete), 다시 지우면 404다', async () => {
  const { router, db } = await setup();
  const free = queryAll<{ id: number }>(
    db,
    `SELECT id FROM member WHERE deleted_at IS NULL
        AND id NOT IN (SELECT member_id FROM member_enrollment WHERE deleted_at IS NULL)
        AND id NOT IN (SELECT member_id FROM admin WHERE member_id IS NOT NULL) LIMIT 1`,
  )[0].id;

  assert.deepEqual(deleteMember(router, db, free), { status: 200, data: null });
  const [row] = queryAll<{ deleted_at: string | null }>(
    db,
    'SELECT deleted_at FROM member WHERE id = ?',
    [free],
  );
  assert.ok(row.deleted_at);
  expectApiError(() => deleteMember(router, db, free), 404, 'MEMBER_NOT_FOUND');
  expectApiError(
    () => router.dispatch(db, 'GET', `/api/v1/admin/members/${free}`),
    404,
    'MEMBER_NOT_FOUND',
  );
});

test('MEM-08은 기수가 없거나 1보다 작거나 모르는 칸이 있으면 400, 활동 회원이 없으면 409다', async () => {
  const { router, db } = await setup();
  for (const body of [{}, { term: 0 }, { term: 28, note: '메모' }]) {
    expectApiError(() => completeTerm(router, db, body), 400, 'INVALID_INPUT_VALUE');
  }
  expectApiError(() => completeTerm(router, db, { term: 99 }), 409, 'MEMBER_NO_ACTIVE_IN_TERM');
});

test('MEM-08은 대상 중 운영진 계정이 한 명이라도 있으면 아무도 바꾸지 않고 409다', async () => {
  const { router, db, list } = await setup();
  const before = list('?status=ACTIVE&term=27').length;

  expectApiError(() => completeTerm(router, db, { term: 27 }), 409, 'MEMBER_HAS_OPERATOR_ADMIN');
  assert.equal(list('?status=ACTIVE&term=27').length, before);
});

test('MEM-08은 그 기수의 활동 회원만 수료로 바꾸고 version을 올리며 인원을 돌려준다(HOST 계정은 막지 않는다)', async () => {
  const { router, db, list } = await setup();
  // 27기에서 HOST가 아닌 운영진 계정을 지워 HOST(45)만 남긴다.
  queryAll(
    db,
    "DELETE FROM admin WHERE role <> 'HOST' AND member_id IN (SELECT id FROM member WHERE term = 27)",
  );
  const rowsOf = () =>
    new Map(
      queryAll<{ id: number; version: number; status: string }>(
        db,
        'SELECT id, version, status FROM member WHERE term = 27 AND deleted_at IS NULL',
      ).map((row) => [row.id, row]),
    );
  const before = rowsOf();
  const activeIds = list('?status=ACTIVE&term=27').map((m) => m.member_id);
  assert.ok(activeIds.includes(45));
  const otherTerm = list('?status=ACTIVE&term=26').length;

  const { data } = completeTerm(router, db, { term: 27 });

  assert.deepEqual(data, { term: 27, completed_count: activeIds.length });
  assert.equal(list('?status=ACTIVE&term=27').length, 0);
  for (const [id, row] of rowsOf()) {
    const wasActive = activeIds.includes(id);
    assert.equal(row.version, before.get(id)!.version + (wasActive ? 1 : 0));
    assert.equal(row.status, wasActive ? 'COMPLETED' : before.get(id)!.status);
  }
  // 다른 기수는 그대로다.
  assert.equal(list('?status=ACTIVE&term=26').length, otherTerm);
});

// ─── 쓰기 권한: MEM-02·03·04·08 ───

/**
 * 감사 기록까지 거치는 라우터. accountId를 주지 않으면 로그인하지 않은 요청이다.
 * permissions를 주면 그 계정의 권한을 이 목록으로 바꾼다.
 */
async function setupGuard(accountId?: number, permissions?: string[]) {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  if (permissions) {
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
    router.dispatch(db, 'PUT', `/api/v1/admin/accounts/${accountId}/permissions`, { permissions });
  }
  if (accountId !== undefined) {
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId });
  }
  const call = <T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) =>
    (router.dispatch(db, method, path, body) as { data: T }).data;
  /** 그 상태의 운영진 계정 없는 회원 한 명. */
  const memberOf = (status: string) =>
    queryAll<{ id: number; version: number; term: number }>(
      db,
      `SELECT id, version, term FROM member WHERE deleted_at IS NULL AND status = ?
          AND id NOT IN (SELECT member_id FROM admin) LIMIT 1`,
      [status],
    )[0];
  const snapshot = () => [
    queryAll(db, 'SELECT * FROM member ORDER BY id'),
    queryAll(db, 'SELECT COUNT(*) FROM audit_log'),
  ];
  return { call, memberOf, snapshot };
}

/** 활동 회원을 대상으로 한 네 쓰기 요청. */
function activeWrites({ call, memberOf }: Awaited<ReturnType<typeof setupGuard>>) {
  const { id, version, term } = memberOf('ACTIVE');
  return [
    () => call('POST', BASE, { ...newMember, status: 'ACTIVE' }),
    () => call('PATCH', `${BASE}/${id}`, { version, major: '통계학' }),
    () => call('DELETE', `${BASE}/${id}`),
    () => call('POST', `${BASE}/completion`, { term }),
  ];
}

test('권한 없는 계정(디자인팀, HOST)의 회원 쓰기는 403이고 회원·version·감사 로그가 그대로다', async () => {
  for (const accountId of [7, 101]) {
    const guard = await setupGuard(accountId);
    const { id, version } = guard.memberOf('COMPLETED');
    const before = guard.snapshot();
    for (const write of [
      ...activeWrites(guard),
      () => guard.call('POST', BASE, newMember),
      () => guard.call('PATCH', `${BASE}/${id}`, { version, major: '통계학' }),
      () => guard.call('DELETE', `${BASE}/${id}`),
    ]) {
      expectApiError(write, 403, 'ACCESS_DENIED');
    }
    assert.deepEqual(guard.snapshot(), before);
  }
});

test('로그인하지 않은 회원 쓰기는 형식이 틀려도 401이다', async () => {
  const guard = await setupGuard();
  for (const write of [
    ...activeWrites(guard),
    () => guard.call('POST', BASE, {}),
    () => guard.call('PATCH', `${BASE}/abc`, {}),
    () => guard.call('DELETE', `${BASE}/abc`),
    () => guard.call('POST', `${BASE}/completion`, []),
  ]) {
    expectApiError(write, 401, 'TOKEN_NOT_FOUND');
  }
});

test('전체 기수 권한만 있으면(대표진) 비활동 회원은 쓰고, 활동 회원이 걸리면 403이다', async () => {
  const guard = await setupGuard(2);
  const { id, version } = guard.memberOf('COMPLETED');
  const before = guard.snapshot();
  for (const write of [
    ...activeWrites(guard),
    () => guard.call('PATCH', `${BASE}/${id}`, { version, status: 'ACTIVE' }),
  ]) {
    expectApiError(write, 403, 'ACCESS_DENIED');
  }
  assert.deepEqual(guard.snapshot(), before);

  const created = guard.call<{ member_id: number }>('POST', BASE, newMember).member_id;
  guard.call('PATCH', `${BASE}/${created}`, { version: 0, major: '통계학' });
  guard.call('DELETE', `${BASE}/${created}`);
});

test('활동 회원 권한만 있으면 활동 회원은 쓰고, 비활동 회원은 403이다', async () => {
  const guard = await setupGuard(7, ['MEMBER_ACTIVE_WRITE']);
  const { id, version } = guard.memberOf('COMPLETED');
  const before = guard.snapshot();
  for (const write of [
    () => guard.call('POST', BASE, newMember),
    () => guard.call('PATCH', `${BASE}/${id}`, { version, major: '통계학' }),
    () => guard.call('DELETE', `${BASE}/${id}`),
  ]) {
    expectApiError(write, 403, 'ACCESS_DENIED');
  }
  assert.deepEqual(guard.snapshot(), before);

  const active = guard.memberOf('ACTIVE');
  guard.call('PATCH', `${BASE}/${active.id}`, { version: active.version, major: '통계학' });
  // 권한(403)을 지나 상태 충돌(409)까지 간다.
  expectApiError(
    () => guard.call('POST', `${BASE}/completion`, { term: active.term }),
    409,
    'MEMBER_HAS_OPERATOR_ADMIN',
  );
});

test('형식 오류 400과 없는 회원 404는 403보다 먼저이고, 403은 version 409보다 먼저다', async () => {
  const { call, memberOf } = await setupGuard(7);
  expectApiError(() => call('POST', BASE, {}), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => call('PATCH', `${BASE}/9999`, {}), 400, 'INVALID_INPUT_VALUE');
  expectApiError(() => call('DELETE', `${BASE}/abc`), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => call('POST', `${BASE}/completion`, {}), 400, 'INVALID_INPUT_VALUE');
  expectApiError(
    () => call('PATCH', `${BASE}/9999`, { version: 0, major: '통계학' }),
    404,
    'MEMBER_NOT_FOUND',
  );
  expectApiError(() => call('DELETE', `${BASE}/9999`), 404, 'MEMBER_NOT_FOUND');
  expectApiError(
    () => call('PATCH', `${BASE}/${memberOf('ACTIVE').id}`, { version: 99, major: '통계학' }),
    403,
    'ACCESS_DENIED',
  );
});
