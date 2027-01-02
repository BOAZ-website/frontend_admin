import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

import initSqlJs from 'sql.js';

import { ApiError } from '../src/shared/api/apiError';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { readTokenClaims } from '../src/shared/api/tokenClaims';
import { createDatabase, execute } from '../src/shared/db/createDatabase';
import { schemaSql, seedSql } from './dbSql';

const saved = new Map<string, string>();
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  },
});
beforeEach(() => saved.clear());
after(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

const router = createRouter(MOCK_ROUTES);

/** 새로고침처럼 세션이 없는 새 DB를 연다. */
async function reload() {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const post = (path: string, body?: unknown) =>
    router.dispatch(db, 'POST', `/api/v1/auth/admin/${path}`, body) as {
      data: { access_token: string };
    };
  return { db, post };
}

const LOGIN = { username: 'boaz_plan_1', password: 'Boaz!2026' };
const rejects = (work: () => unknown, code: string) =>
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === 401 && error.code === code,
  );

test('새로고침한 뒤 refresh는 로그인한 계정의 토큰을 주고 세션을 다시 연다', async () => {
  (await reload()).post('login', LOGIN);
  const { db, post } = await reload();

  const { data } = post('refresh');

  assert.equal(readTokenClaims(data.access_token)?.sub, '6');
  assert.ok(router.dispatch(db, 'GET', '/api/v1/admin/accounts/me', undefined));
});

test('로그인한 적이 없거나 로그아웃한 뒤의 refresh는 401 TOKEN_NOT_FOUND다', async () => {
  const { post } = await reload();
  rejects(() => post('refresh'), 'TOKEN_NOT_FOUND');
  post('login', LOGIN);
  post('logout');
  rejects(() => post('refresh'), 'TOKEN_NOT_FOUND');
});

test('쿠키의 계정이 없어졌으면 refresh는 401 INVALID_TOKEN이다', async () => {
  (await reload()).post('login', LOGIN);
  const { db, post } = await reload();
  execute(db, 'DELETE FROM admin WHERE id = 6');
  rejects(() => post('refresh'), 'INVALID_TOKEN');
});

test('저장값이 깨졌으면 refresh는 401 INVALID_TOKEN이다', async () => {
  saved.set('boaz_mock_admin_refresh_token', '깨진 값');
  const { post } = await reload();
  rejects(() => post('refresh'), 'INVALID_TOKEN');
});
