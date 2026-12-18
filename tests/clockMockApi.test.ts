/**
 * 개발용 기준 날짜(boaz_dev_today)를 바꾸면 임시 API의 "오늘" 판정이 그 날짜를 따르는지 본다.
 * 개발 모드 + 임시 API 조건이 필요해 vite ssr로 로드한다. clock 모듈이 둘이 되지 않게 전부 ssr로만 가져온다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';
import { createServer, type ViteDevServer } from 'vite';

import type { ArchiveReadiness, SeasonWeek } from '../src/entities/cohort/model/seasonDto';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}
${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}
${read('event-seed.sql')}`;

const BASE = '/api/v1/admin/attendance';
const g = globalThis as unknown as Record<string, unknown>;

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
  g.localStorage = {
    getItem: () => stored,
    setItem: (_key: string, value: string) => {
      stored = value;
    },
    removeItem: () => {
      stored = null;
    },
  };
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') });
});

after(async () => {
  mock.timers.reset();
  delete g.localStorage;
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
  const data = <T>(path: string) => (router.dispatch(db, 'GET', path) as { data: T }).data;
  return {
    canArchive: () => data<ArchiveReadiness>(`${BASE}/seasons/27/archive-readiness`).can_archive,
    weeks: () => data<SeasonWeek[]>(`${BASE}/seasons/27/weeks`),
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

  assert.ok(real.some((week) => !week.is_closed));
  assert.ok(moved.every((week) => week.is_closed));
  assert.ok(moved.every((week) => !week.is_current));
});
