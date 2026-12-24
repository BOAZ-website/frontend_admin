import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { toRosterEntry } from '../src/entities/cohort/api/seasonApi';
import type { EnrollmentList } from '../src/entities/cohort/model/seasonDto';
import { studiesOfRoster } from '../src/entities/study-team/model/adapters';
import type { TeamListResponse } from '../src/entities/study-team/model/dto';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { teamRoutes } from '../src/shared/api/mock/routes/teamRoutes';
import { devSeedSql as devSeed, schemaSql as schema, seedSql as seed } from './dbSql';

// 유저 DB + 행사 DB(앱과 같은 순서로 함께 올린다)

test('팀 목록은 sessions 포함 여부와 무관하게 같은 팀을 반환한다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(teamRoutes);
  const get = (path: string) => router.dispatch(db, 'GET', path, undefined) as TeamListResponse;
  const list = get('/api/v1/adv-teams');

  assert.ok(list.teams.length > 0);
  assert.deepEqual(
    list.teams.map((team) => team.id),
    get('/api/v1/adv-teams?include=sessions').teams.map((team) => team.id),
  );
});

test('스터디 옛 경로(/api/v1/study-teams)는 없다', () => {
  assert.deepEqual(
    MOCK_ROUTES.filter((route) => route.pattern.startsWith('/api/v1/study-teams')),
    [],
  );
});

test('팀원 응답의 parallelTrack은 그 반기 등록의 병행 부문이다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(teamRoutes);
  const { teams } = router.dispatch(
    db,
    'GET',
    '/api/v1/base-tracks?semester=all',
    undefined,
  ) as TeamListResponse;
  const members = teams.flatMap((team) => team.members);
  const expected = new Set(
    queryAll<{ id: string }>(
      db,
      `SELECT tm.id FROM team_members tm JOIN teams t ON t.id = tm.team_id
         JOIN member_enrollment e ON e.member_id = tm.user_id
          AND e.activity_season_id = t.semester_cohort AND e.deleted_at IS NULL
        WHERE t.group_type = 'BASE' AND e.parallel_track IS NOT NULL`,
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
