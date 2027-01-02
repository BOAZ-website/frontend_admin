/**
 * 개발용 기준 날짜(boaz_dev_today)를 바꾸면 임시 API의 "오늘" 판정이 그 날짜를 따르는지 본다.
 * 개발 모드 + 임시 API 조건이 필요해 vite ssr로 로드한다. clock 모듈이 둘이 되지 않게 전부 ssr로만 가져온다.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';
import { createServer, type ViteDevServer } from 'vite';

import type { AdvLeaderWeek } from '../src/entities/attendance/api/advLeaderApi';
import type { SeasonWeek } from '../src/entities/cohort/model/seasonDto';
import { devSeedSql, schemaSql as schema, seedSql as seed } from './dbSql';

const BASE = '/api/v1/admin/attendance';
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

let server: ViteDevServer;
let stored: string | null = null;

before(async () => {
  // 서버는 시계를 고정하기 전에 만든다.
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { '@': join(import.meta.dirname, '..', 'src') } },
    server: { middlewareMode: true, hmr: false },
    define: {
      'import.meta.env.DEV': 'true',
      'import.meta.env.VITE_API_BASE_URL': '""',
    },
  });
  const storage: Storage = {
    length: 0,
    clear: () => undefined,
    key: () => null,
    getItem: () => stored,
    setItem: (_key, value) => {
      stored = value;
    },
    removeItem: () => {
      stored = null;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') });
});

after(async () => {
  mock.timers.reset();
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
  await server.close();
});

async function setup() {
  const SQL = await initSqlJs();
  const { createDatabase } = (await server.ssrLoadModule(
    '/src/shared/db/createDatabase.ts',
  )) as typeof import('../src/shared/db/createDatabase');
  const { recordWrite } = (await server.ssrLoadModule(
    '/src/shared/api/mock/audit.ts',
  )) as typeof import('../src/shared/api/mock/audit');
  const { MOCK_ROUTES } = (await server.ssrLoadModule(
    '/src/shared/api/mock/mockRoutes.ts',
  )) as typeof import('../src/shared/api/mock/mockRoutes');
  const { createRouter } = (await server.ssrLoadModule(
    '/src/shared/api/mock/router.ts',
  )) as typeof import('../src/shared/api/mock/router');
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const data = (path: string): unknown => {
    const response = router.dispatch(db, 'GET', path);
    assert.ok(typeof response === 'object' && response !== null && 'data' in response);
    return response.data;
  };
  return {
    db,
    router,
    canArchive: () => {
      const readiness = data(`${BASE}/seasons/27/archive-readiness`);
      assert.ok(typeof readiness === 'object' && readiness !== null && 'can_archive' in readiness);
      assert.equal(typeof readiness.can_archive, 'boolean');
      return readiness.can_archive;
    },
    weeks: () => {
      const list = data(`${BASE}/seasons/27/weeks`);
      assert.ok(Array.isArray(list));
      return list.map((week): Pick<SeasonWeek, 'week_id' | 'is_current' | 'is_closed'> => {
        assert.ok(typeof week === 'object' && week !== null);
        assert.ok('week_id' in week && typeof week.week_id === 'number');
        assert.ok('is_current' in week && typeof week.is_current === 'boolean');
        assert.ok('is_closed' in week && typeof week.is_closed === 'boolean');
        return { week_id: week.week_id, is_current: week.is_current, is_closed: week.is_closed };
      });
    },
  };
}

test('기준 날짜를 바꾸면 종료 가능 여부가 따르고, 지우면 바로 원래대로 돌아온다', async () => {
  const { canArchive } = await setup();

  stored = null;
  assert.equal(canArchive(), false);

  // 26-2의 마지막 주차가 지난 날(요청 사이에 바꿔도 캐시 없이 반영된다).
  stored = '2027-01-04';
  assert.equal(canArchive(), true);

  stored = null;
  assert.equal(canArchive(), false);
});

test('주차의 is_current·is_closed가 기준 날짜를 따른다', async () => {
  const { weeks } = await setup();

  stored = null;
  const real = weeks();
  stored = '2027-01-04';
  const moved = weeks();

  assert.ok(real.length > 0);
  assert.deepEqual(
    moved.map((week) => week.week_id),
    real.map((week) => week.week_id),
  );
  const currentId = real.find((week) => week.is_current)?.week_id;
  assert.notEqual(currentId, undefined);
  assert.equal(moved.find((week) => week.week_id === currentId)?.is_current, false);
  assert.ok(real.some((week) => !week.is_closed));
  assert.ok(moved.every((week) => week.is_closed));
});

test('ADV 팀장 제출 시각이 기준 날짜를 따라 마감 전 제출이 지각이 되지 않는다', async () => {
  const { db, router } = await setup();
  const path = `${BASE}/leader/groups/101/weeks/104/submission`;
  const items = db
    .exec('SELECT enrollment_id FROM group_membership WHERE group_id = 101')[0]!
    .values.map(([enrollment_id]) => ({ enrollment_id, status: 'PRESENT' }));
  const photo = { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' };
  // db/admin-seed.sql의 101번 팀장 계정.
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 102 });
  // 실제 시각은 12월 1일이고, 기준 날짜는 4주차(7월 27일~8월 2일) 안이다.
  stored = '2026-07-30';
  router.dispatch(db, 'PUT', path, { data: { version: null, items }, photo });
  const { data } = router.dispatch(db, 'GET', path, undefined) as { data: AdvLeaderWeek };
  stored = null;
  assert.equal(data.submission.submitted_at?.slice(0, 10), '2026-07-30');
  assert.equal(data.submission.is_late, false);
});

test('종료 반기의 보관 점수는 기준 날짜를 바꿔도 같다', async () => {
  const SQL = await initSqlJs();
  const { createDatabase } = (await server.ssrLoadModule(
    '/src/shared/db/createDatabase.ts',
  )) as typeof import('../src/shared/db/createDatabase');
  const { seedArchivedSeasonScores } = (await server.ssrLoadModule(
    '/src/shared/api/mock/routes/seasonScoreRoutes.ts',
  )) as typeof import('../src/shared/api/mock/routes/seasonScoreRoutes');
  const snapshots = (date: string | null) => {
    stored = date;
    const db = createDatabase(SQL, schema, `${seed}\n${devSeedSql}`);
    seedArchivedSeasonScores(db);
    const [result] = db.exec(
      'SELECT activity_season_id, enrollment_id, kind, unit, payload FROM score_snapshot ORDER BY 1, 2, 3, 4',
    );
    return result?.values ?? [];
  };

  const real = snapshots(null);
  assert.ok(real.length > 0);
  assert.deepEqual(snapshots('2020-01-01'), real);
  assert.deepEqual(snapshots('2030-01-01'), real);
  stored = null;
});
