import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { toRosterEntry } from '../src/entities/cohort/api/seasonApi';
import type { EnrollmentList } from '../src/entities/cohort/model/seasonDto';
import { studiesOfRoster } from '../src/entities/study-team/model/adapters';
import type { TeamListResponse } from '../src/entities/study-team/model/dto';
import { createDatabase } from '../src/shared/db/createDatabase';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { teamRoutes } from '../src/shared/api/mock/routes/teamRoutes';
import { devSeedSql as devSeed, schemaSql as schema, seedSql as seed } from './dbSql';

// 유저 DB + 행사 DB(앱과 같은 순서로 함께 올린다)

test('현재 팀 목록은 sessions 포함 여부와 무관하게 현재 반기·현재 기간의 같은 팀을 반환한다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(teamRoutes);
  const list = router.dispatch(db, 'GET', '/api/v1/study-teams', undefined) as TeamListResponse;
  const withSessions = router.dispatch(
    db,
    'GET',
    '/api/v1/study-teams?include=sessions',
    undefined,
  ) as TeamListResponse;

  assert.ok(list.semester.currentPeriod);
  assert.ok(list.teams.every((team) => team.period === list.semester.currentPeriod));
  assert.deepEqual(
    list.teams.map((team) => team.id),
    withSessions.teams.map((team) => team.id),
  );
});

test('기간을 명시하거나 모든 반기를 요청하면 API가 그 범위를 그대로 따른다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(teamRoutes);
  const semester = router.dispatch(
    db,
    'GET',
    '/api/v1/study-teams?period=학기',
    undefined,
  ) as TeamListResponse;
  const allPeriods = router.dispatch(
    db,
    'GET',
    '/api/v1/study-teams?period=all',
    undefined,
  ) as TeamListResponse;
  const all = router.dispatch(
    db,
    'GET',
    '/api/v1/study-teams?semester=all',
    undefined,
  ) as TeamListResponse;

  assert.ok(semester.teams.length > 0);
  assert.ok(semester.teams.every((team) => team.period === '학기'));
  assert.deepEqual(new Set(allPeriods.teams.map((team) => team.period)), new Set(['방학', '학기']));
  assert.ok(all.teams.some((team) => team.semester !== all.semester.semester));
});

test('스터디 옛 경로는 목록 조회만 있고 쓰기, 상세 경로는 없다', () => {
  const legacy = MOCK_ROUTES.filter((route) => route.pattern.startsWith('/api/v1/study-teams'));
  assert.deepEqual(
    legacy.map((route) => `${route.method} ${route.pattern}`),
    ['GET /api/v1/study-teams'],
  );
});

test('반기 명단에서 모은 스터디는 스터디 목록과 id, 이름, 유형이 같다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, `${seed}\n${devSeed}`);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const { teams } = router.dispatch(
    db,
    'GET',
    '/api/v1/study-teams?period=all',
    undefined,
  ) as TeamListResponse;
  const { data } = router.dispatch(
    db,
    'GET',
    '/api/v1/admin/attendance/seasons/27/enrollments',
    undefined,
  ) as { data: EnrollmentList };
  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

  assert.ok(teams.length > 0);
  assert.deepEqual(
    studiesOfRoster(data.enrollments.map(toRosterEntry)).sort(byId),
    teams
      .map(({ id, studyName, kind }) => ({
        id,
        teamName: studyName,
        studyName,
        studyKind: kind,
      }))
      .sort(byId),
  );
});
