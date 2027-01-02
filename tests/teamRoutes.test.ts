import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { toRosterEntry } from '../src/entities/cohort/api/seasonApi';
import type { EnrollmentList } from '../src/entities/cohort/model/seasonDto';
import { studiesOfRoster } from '../src/entities/study-team/model/adapters';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { listMembers, listTeams } from '../src/shared/api/mock/queries';
import { createRouter } from '../src/shared/api/mock/router';
import { devSeedSql as devSeed, schemaSql as schema, seedSql as seed } from './dbSql';

// 유저 DB + 행사 DB(앱과 같은 순서로 함께 올린다)

test('그룹 자체를 조회하거나 구성하는 옛 경로는 없고, 주차 출결 경로만 남는다', () => {
  const legacy = MOCK_ROUTES.filter((route) =>
    /^\/api\/v1\/(study-teams|adv-teams|base-tracks)/.test(route.pattern),
  ).map((route) => `${route.method} ${route.pattern}`);
  assert.deepEqual(legacy.sort(), [
    'GET /api/v1/adv-teams/attendance',
    'POST /api/v1/adv-teams/:teamId/weeks/:weekNum/submit',
    'POST /api/v1/base-tracks/:teamId/weeks/:weekNum/submit',
    'PUT /api/v1/adv-teams/:teamId/weeks/:weekNum/attendance',
    'PUT /api/v1/base-tracks/:teamId/weeks/:weekNum/attendance',
  ]);
});

test('팀원 응답의 parallelTrack은 그 반기 등록의 병행 부문이다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const members = listTeams(db, { group: 'BASE' }).flatMap((team) => listMembers(db, team));
  const expected = new Set(
    queryAll<{ id: string }>(
      db,
      `SELECT tm.id FROM base_track_members tm JOIN member_enrollment e ON e.id = tm.enrollment_id
        WHERE e.parallel_track IS NOT NULL`,
    ).map((row) => row.id),
  );
  assert.ok(expected.size > 0);
  assert.deepEqual(
    new Set(members.filter((member) => member.parallelTrack).map((member) => member.id)),
    expected,
  );
});

test('반기 명단에서 모은 스터디는 그룹 목록(ATT-24)과 id, 유형이 같다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, `${seed}\n${devSeed}`);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const { data: groups } = router.dispatch(
    db,
    'GET',
    '/api/v1/admin/attendance/seasons/27/groups?group_type=STUDY',
    undefined,
  ) as { data: { group_id: number; study_kind: 'MENMEN' | 'GENERAL' }[] };
  const { data } = router.dispatch(
    db,
    'GET',
    '/api/v1/admin/attendance/seasons/27/enrollments',
    undefined,
  ) as { data: EnrollmentList };
  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

  assert.ok(groups.length > 0);
  assert.deepEqual(
    studiesOfRoster(data.enrollments.map(toRosterEntry))
      .map(({ id, studyKind }) => ({ id, studyKind }))
      .sort(byId),
    groups
      .map(({ group_id, study_kind }) => ({
        id: String(group_id),
        studyKind: study_kind === 'MENMEN' ? 'MENTORING' : 'GENERAL',
      }))
      .sort(byId),
  );
});
