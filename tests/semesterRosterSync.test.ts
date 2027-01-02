import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { UserProfile } from '../src/entities/user/model/types';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';
import { groupApi } from './groupApi';

// 동아리원 명단(회원 마스터)과 스터디·팀 생성 창의 회원 목록(GET /api/v1/users)이 맞는지(#83).

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES);
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const pickable = () => call<UserProfile[]>('GET', '/api/v1/users');
  return { db, call, pickable };
}

test('동아리원 관리에서 추가한 활동 회원은 반기 명단에 넣어야 회원 선택 목록에 나온다', async () => {
  const { db, call, pickable } = await setup();
  const created = call<{ data: { member_id: number } }>('POST', '/api/v1/admin/members', {
    name: '신입회원',
    term: 28,
    track: 'ANALYSIS',
    status: 'ACTIVE',
    email: 'new@example.com',
    phone: '01000000000',
  }).data.member_id;
  // 회원 추가(MEM-02)는 반기 명단에 자동으로 넣지 않는다. 명단은 반기 관리에서 넣는다(ATT-19).
  assert.ok(!pickable().some((user) => user.id === created));

  enrollInCurrentSeason(db, call, created);
  assert.ok(pickable().some((user) => user.id === created));
});

/** 지금 반기 명단에 BASE 회원으로 넣는다(ATT-19). */
function enrollInCurrentSeason(
  db: Awaited<ReturnType<typeof setup>>['db'],
  call: Awaited<ReturnType<typeof setup>>['call'],
  memberId: number,
) {
  const [{ cohort }] = queryAll<{ cohort: number }>(
    db,
    'SELECT cohort FROM cohorts WHERE is_current = 1',
  );
  call('POST', `/api/v1/admin/attendance/seasons/${cohort}/enrollments`, {
    enrollments: [{ member_id: memberId, season_role: 'BASE' }],
  });
}

test('탈동·수료 회원은 회원 선택 목록에 나오지 않지만 반기 명단에는 남는다', async () => {
  const { db, call, pickable } = await setup();
  const enrolled = 90;
  assert.ok(pickable().some((user) => user.id === enrolled));
  const [{ version }] = queryAll<{ version: number }>(
    db,
    'SELECT version FROM member WHERE id = ?',
    [enrolled],
  );
  call('PATCH', `/api/v1/admin/members/${enrolled}`, { version, status: 'WITHDRAWN' });
  const statusOf = new Map(
    queryAll<{ id: number; status: string }>(db, 'SELECT id, status FROM member').map((row) => [
      row.id,
      row.status,
    ]),
  );

  assert.ok(pickable().every((user) => statusOf.get(user.id) === 'ACTIVE'));
  // 탈퇴해도 현재 반기 명단에는 남는다(지난 출결 기록 보존).
  assert.equal(
    queryAll(
      db,
      'SELECT 1 FROM member_enrollment WHERE member_id = ? AND deleted_at IS NULL AND activity_season_id = (SELECT cohort FROM cohorts WHERE is_current = 1)',
      [enrolled],
    ).length,
    1,
  );
});

// 활동 회원의 이름은 화면·API로 고치지 않고 DB에서 직접 고친다(백엔드 협의 2026-11-05).
// 그래서 개명은 member 표를 직접 고쳐 만들고, 다른 목록이 member의 이름을 읽는지 확인한다.
const renameInDb = (db: Awaited<ReturnType<typeof setup>>['db'], userId: number, name: string) =>
  execute(db, 'UPDATE member SET name = ? WHERE id = ?', [name, userId]);

test('회원 이름을 고치면 회원 선택 목록에도 바뀐 이름이 나온다', async () => {
  const { db, pickable } = await setup();
  renameInDb(db, 71, '이름바꿈');

  assert.equal(pickable().find((user) => user.id === 71)?.name, '이름바꿈');
});

test('수료 회원을 활동으로 되돌리고 반기 명단에 넣으면 회원 선택 목록에 나온다', async () => {
  const { db, call, pickable } = await setup();
  const alumni = queryAll<{ id: number; version: number }>(
    db,
    "SELECT id, version FROM member WHERE status = 'COMPLETED' AND deleted_at IS NULL LIMIT 1",
  )[0];
  // 반기 명단에 없는 수료 회원으로 만든다(수료 기수는 명단에 등록하지 않는다).
  execute(db, 'DELETE FROM member_enrollment WHERE member_id = ?', [alumni.id]);

  call('PATCH', `/api/v1/admin/members/${alumni.id}`, {
    version: alumni.version,
    status: 'ACTIVE',
  });
  // 상태만 바꿔서는 명단에 들어가지 않는다.
  assert.ok(!pickable().some((user) => user.id === alumni.id));

  enrollInCurrentSeason(db, call, alumni.id);
  assert.ok(pickable().some((user) => user.id === alumni.id));

  // 다시 수료로 바꾸면 목록에서 빠진다.
  execute(db, "UPDATE member SET status = 'COMPLETED' WHERE id = ?", [alumni.id]);
  assert.ok(!pickable().some((user) => user.id === alumni.id));
});

test('탈동 회원은 API를 직접 불러도 그룹 구성원으로 추가할 수 없다(400)', async () => {
  const { db, call } = await setup();
  execute(db, "UPDATE member SET status = 'WITHDRAWN' WHERE id = 90");
  assert.throws(
    () => groupApi(db, call, 101).addMember(90),
    (error: unknown) => error instanceof Error && 'status' in error && error.status === 400,
  );
});

test('그룹 구성원 명단(ATT-25)에도 고친 이름이 나온다', async () => {
  const { db, call } = await setup();
  renameInDb(db, 81, '개명한이름');
  const { data } = call<{ data: { members: { member_id: number; name: string }[] } }>(
    'GET',
    '/api/v1/admin/attendance/groups/102',
  );
  assert.equal(data.members.find((member) => member.member_id === 81)?.name, '개명한이름');
});
