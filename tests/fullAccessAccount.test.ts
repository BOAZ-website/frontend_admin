import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { PERMISSIONS } from '../src/entities/admin-account/model/permissions';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { adminAccountRoutes } from '../src/shared/api/mock/routes/adminAccountRoutes';
import { studyAttendanceRoutes } from '../src/shared/api/mock/routes/studyAttendanceRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const TEST_ACCOUNT_ID = 41; // db/seed-dev.sql의 boaz_dev_all
const MASTER_ID = 1; // db/seed.sql의 boaz_master(맡은 스터디가 진행 중이 아님)

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(
    SQL,
    [read('schema.sql'), read('event-schema.sql')].join('\n'),
    [read('seed.sql'), read('event-seed.sql'), read('seed-dev.sql')].join('\n'),
  );
  const router = createRouter([...adminAccountRoutes, ...studyAttendanceRoutes]);
  const login = (accountId: number) =>
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId });
  const get = <T>(path: string) => router.dispatch(db, 'GET', path, undefined) as { data: T };
  const me = () =>
    router.dispatch(db, 'GET', '/api/v1/admin/accounts/me', undefined) as {
      effectivePermissions: string[];
    };
  return { login, get, me };
}

test('full access test account has every permission, including own-group ones', async () => {
  const { login, me } = await setup();
  login(TEST_ACCOUNT_ID);
  assert.deepEqual([...me().effectivePermissions].sort(), PERMISSIONS.map((p) => p.key).sort());
  login(MASTER_ID);
  assert.ok(!me().effectivePermissions.includes('ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ'));
});

test('full access test account opens the study leader entry without leading a group', async () => {
  const { login, get } = await setup();
  const groupsPath = '/api/v1/admin/attendance/leader/groups';

  login(MASTER_ID);
  assert.throws(
    () => get(groupsPath),
    (error) => error instanceof ApiError && error.status === 403,
  );

  login(TEST_ACCOUNT_ID);
  const groups = get<{ group_id: number; planned_sessions: number }[]>(groupsPath).data;
  assert.ok(groups.length > 0);
  const round = get<{ round_no: number; members: unknown[] }>(
    `${groupsPath}/${groups[0].group_id}/rounds/1/submission`,
  ).data;
  assert.equal(round.round_no, 1);
});
