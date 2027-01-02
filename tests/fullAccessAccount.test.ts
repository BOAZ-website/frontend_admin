/**
 * 개발용 시험 계정(boaz_dev_all, #267): 임시 API의 권한 검사와 그룹장 검사를 모두 통과하고,
 * 일반 계정의 권한·그룹장 판정과 "마지막 관리자" 보호는 그대로인지 본다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { PERMISSIONS } from '../src/entities/admin-account/model/permissions';
import type { TeamAttendanceDto } from '../src/entities/study-team/model/dto';
import { FULL_ACCESS_USER_ID } from '../src/shared/api/mock/fullAccessAccount';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

const MASTER_ID = 1; // db/admin-seed.sql의 boaz_master: 맡은 스터디(1번)가 진행 중이 아니고 담당 그룹 권한도 없음
const OPS_ID = 4; // db/admin-seed.sql의 boaz_ops_1: 모든 그룹 출결 입력 권한
const LEADER_GROUPS = '/api/v1/admin/attendance/leader/groups';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function setup() {
  const db = createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter(MOCK_ROUTES);
  const call = <T>(method: Method, path: string, body?: unknown) =>
    (router.dispatch(db, method, path, body) as { data: T }).data;
  const login = (accountId: number) =>
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId });
  const testAccountId = queryAll<{ id: number }>(db, 'SELECT id FROM admin WHERE member_id = ?', [
    FULL_ACCESS_USER_ID,
  ])[0].id;
  const me = () => call<{ effective_permissions: string[] }>('GET', '/api/v1/admin/accounts/me');
  const leaderGroupIds = () =>
    call<{ group_id: number; group_type: string }[]>('GET', LEADER_GROUPS)
      .filter((group) => group.group_type === 'STUDY')
      .map((group) => group.group_id)
      .sort((a, b) => a - b);
  const raw = <T>(path: string) => router.dispatch(db, 'GET', path, undefined) as T;
  return { db, call, raw, login, me, testAccountId, leaderGroupIds };
}

/** 진행 중인 반기의 스터디 그룹. adminId를 주면 그 계정이 맡은 그룹만. */
function activeStudyGroupIds(db: Parameters<typeof queryAll>[0], adminId?: number) {
  const own =
    adminId === undefined
      ? ''
      : `AND g.id IN (SELECT l.current_group_id FROM admin_group_leader l
           JOIN member_enrollment e ON e.id = l.enrollment_id
           JOIN admin a ON a.member_id = e.member_id WHERE a.id = ?)`;
  return queryAll<{ id: number }>(
    db,
    `
    SELECT g.id FROM activity_group g JOIN activity_season s ON s.id = g.activity_season_id
    WHERE g.deleted_at IS NULL AND g.group_type = 'STUDY' AND s.status = 'ACTIVE' ${own}
    ORDER BY g.id`,
    adminId === undefined ? [] : [adminId],
  ).map((row) => row.id);
}

function expectApiError(work: () => unknown, status: number, code?: string) {
  assert.throws(
    work,
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === status &&
      (code === undefined || error.code === code),
  );
}

test('시험 계정은 담당 그룹 권한까지 모든 권한을 갖고, 일반 계정의 권한은 그대로다', async () => {
  const { db, login, me, testAccountId } = await setup();
  login(testAccountId);
  assert.deepEqual([...me().effective_permissions].sort(), PERMISSIONS.map((p) => p.key).sort());
  // 운영 기간이 끝난 스터디도 반기가 진행 중이면 담당 권한이 남으므로(ATT-70), 맡은 그룹을 비워 둔다.
  execute(
    db,
    `UPDATE admin_group_leader SET revoked_at = datetime('now') WHERE revoked_at IS NULL
       AND enrollment_id IN (SELECT e.id FROM member_enrollment e
         JOIN admin a ON a.member_id = e.member_id WHERE a.id = ?)`,
    [MASTER_ID],
  );
  login(MASTER_ID);
  assert.ok(!me().effective_permissions.includes('ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ'));
});

test('시험 계정은 그룹을 맡지 않아도 진행 중인 반기의 스터디 그룹을 모두 보고 회차를 연다', async () => {
  const { db, call, login, testAccountId, leaderGroupIds } = await setup();
  // 운영 기간이 끝난 스터디도 반기가 진행 중이면 담당 권한이 남으므로(ATT-70), 맡은 그룹을 비워 둔다.
  execute(
    db,
    `UPDATE admin_group_leader SET revoked_at = datetime('now') WHERE revoked_at IS NULL
       AND enrollment_id IN (SELECT e.id FROM member_enrollment e
         JOIN admin a ON a.member_id = e.member_id WHERE a.id = ?)`,
    [MASTER_ID],
  );
  login(MASTER_ID);
  expectApiError(() => call('GET', LEADER_GROUPS), 403);

  login(testAccountId);
  const groups = leaderGroupIds();
  assert.deepEqual(groups, activeStudyGroupIds(db));
  const round = call<{ round_no: number }>(
    'GET',
    `${LEADER_GROUPS}/${groups[0]}/rounds/1/submission`,
  );
  assert.equal(round.round_no, 1);
});

test('ATT-67 목록은 멘멘의 부문을 주고 일반 스터디의 부문은 null이다', async () => {
  const { call, login, testAccountId } = await setup();
  login(testAccountId);
  const groups = call<{ name: string; study_kind: string; track: string | null }[]>(
    'GET',
    LEADER_GROUPS,
  );
  const menmen = groups.filter((group) => group.study_kind === 'MENMEN');
  assert.deepEqual(
    menmen
      .filter((group) => group.name === 'A조')
      .map((group) => group.track)
      .sort(),
    ['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'],
  );
  assert.ok(groups.length > menmen.length);
  assert.ok(groups.every((group) => (group.track === null) === (group.study_kind === 'GENERAL')));
});

test('실제 그룹장은 맡은 그룹만 보고, 맡지 않은 그룹 회차는 403이다', async () => {
  const { db, call, login, leaderGroupIds } = await setup();
  const leader = queryAll<{ admin_id: number }>(
    db,
    `
    SELECT a.id AS admin_id FROM admin_group_leader l
    JOIN member_enrollment e ON e.id = l.enrollment_id JOIN admin a ON a.member_id = e.member_id
    JOIN activity_group g ON g.id = l.current_group_id JOIN activity_season s ON s.id = g.activity_season_id
    WHERE s.status = 'ACTIVE' AND g.deleted_at IS NULL LIMIT 1`,
  )[0].admin_id;
  // 담당 그룹 권한(_OWN_GROUP_)은 진행 중인 기간의 그룹장에게 계산된다. 오늘 날짜와 상관없이 기간이 진행 중이게 한다.
  execute(db, "UPDATE season_period SET end_date = '2999-12-31'");
  login(leader);
  const own = activeStudyGroupIds(db, leader);
  assert.ok(own.length > 0);
  assert.deepEqual(leaderGroupIds(), own);

  const other = activeStudyGroupIds(db).find((id) => !own.includes(id));
  assert.ok(other);
  expectApiError(
    () => call('GET', `${LEADER_GROUPS}/${other}/rounds/1/submission`),
    403,
    'ACCESS_DENIED',
  );
});

test('시험 계정은 ADV 출결 입력에서 모든 그룹 권한 계정과 같은 그룹 목록을 본다', async () => {
  const { raw, login, testAccountId } = await setup();
  // 팀 출결 응답은 data로 감싸지 않는다(tests/groupEntry.test.ts와 같음).
  const entryTeamIds = () =>
    raw<TeamAttendanceDto[]>('/api/v1/adv-teams/attendance?scope=entry')
      .map((team) => team.teamId)
      .sort();
  login(OPS_ID);
  const all = entryTeamIds();
  assert.ok(all.length > 0);
  login(testAccountId);
  assert.deepEqual(entryTeamIds(), all);
});

test('시험 계정이 있어도 "타 계정 정보 수정" 권한의 마지막 보유자에게서 그 권한을 회수할 수 없다', async () => {
  const { db, call, raw, login } = await setup();
  // 서비스운영팀장(1번) 대신 5번만 "타 계정 정보 수정"을 갖게 한다.
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES
       (1, 'ADMIN_ACCOUNT_WRITE', 'REVOKE', 1, '2026-10-17 10:00:00'),
       (5, 'ADMIN_ACCOUNT_WRITE', 'GRANT', 1, '2026-10-17 10:00:00')`,
  );
  login(1);
  const five = raw<{ data: { admin_id: number; effective_permissions: string[] }[] }>(
    '/api/v1/admin/accounts',
  ).data.find((account) => account.admin_id === 5)!;
  const permissions = five.effective_permissions.filter((key) => key !== 'ADMIN_ACCOUNT_WRITE');
  expectApiError(
    () => call('PUT', '/api/v1/admin/accounts/5/permissions', { permissions }),
    409,
    'LAST_ACCOUNT_MANAGER',
  );
});

test('시험 계정이 있어도 마지막 MASTER는 지울 수 없고, 시험 계정은 지울 수 있다', async () => {
  const { db, raw, login, testAccountId } = await setup();
  const router = createRouter(MOCK_ROUTES);
  const remove = (id: number) =>
    router.dispatch(db, 'DELETE', `/api/v1/admin/accounts/${id}`, undefined);
  login(testAccountId);
  expectApiError(() => remove(MASTER_ID), 400, 'LAST_MASTER');
  login(MASTER_ID);
  remove(testAccountId);
  assert.ok(
    !raw<{ data: { admin_id: number }[] }>('/api/v1/admin/accounts').data.some(
      (account) => account.admin_id === testAccountId,
    ),
  );
});
