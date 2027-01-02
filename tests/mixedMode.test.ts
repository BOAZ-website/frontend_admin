/** 섞는 모드에서 화면과 경로에 따라 요청이 임시 API와 실제 서버 중 어디로 가는지 본다. */
import assert from 'node:assert/strict';
import path from 'node:path';
import test, { type TestContext } from 'node:test';

import { createServer, resolveConfig } from 'vite';

import { isMockTarget, MOCK_PAGES } from '../src/shared/api/mixedMode';

test('백엔드에 없는 화면의 요청만 임시 API로 보낸다', () => {
  for (const page of MOCK_PAGES)
    assert.equal(isMockTarget(page, 'GET', '/api/v1/events'), true, page);
  // 같은 경로라도 화면이 다르면 실제 서버로 간다.
  assert.equal(isMockTarget('att-events', 'GET', '/api/v1/admin/attendance/seasons'), true);
  assert.equal(isMockTarget('system-semesters', 'GET', '/api/v1/admin/attendance/seasons'), false);
  assert.equal(isMockTarget(null, 'GET', '/api/v1/events'), false);
});

test('로그인, 내 계정, 담당 그룹은 임시 화면에서도 실제 서버로 보낸다', () => {
  for (const url of [
    '/api/v1/auth/admin/login',
    '/api/v1/auth/admin/refresh',
    '/api/v1/auth/admin/logout',
    '/api/v1/admin/accounts/me',
    '/api/v1/admin/accounts/3/password',
    '/api/v1/admin/attendance/leader/groups',
  ]) {
    assert.equal(isMockTarget('att-events', 'GET', url), false, url);
  }
});

/** 섞는 모드로 client를 불러오고, 보낸 요청의 방식·주소·토큰을 모은다. */
async function loadMixedClient(t: TestContext) {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    define: {
      'import.meta.env.DEV': 'true',
      'import.meta.env.VITE_API_BASE_URL': '"/"',
      'import.meta.env.DEV_API_MIXED': '"true"',
    },
  });
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await server.close();
  });
  const client = (await server.ssrLoadModule(
    '/src/shared/api/client.ts',
  )) as typeof import('../src/shared/api/client');
  const mixed = (await server.ssrLoadModule(
    '/src/shared/api/mixedMode.ts',
  )) as typeof import('../src/shared/api/mixedMode');
  const sent: [string | undefined, unknown, string | null][] = [];
  globalThis.fetch = async (input, init) => {
    sent.push([init?.method, input, new Headers(init?.headers).get('Authorization')]);
    return Response.json({});
  };
  client.setAccessToken('token');
  return { client, mixed, sent };
}

test('섞는 모드의 client는 화면에 따라 주소를 나누고 임시 API에는 토큰을 붙이지 않는다', async (t) => {
  const { client, mixed, sent } = await loadMixedClient(t);

  mixed.setCurrentPage('att-events');
  await client.api.get('/api/v1/events');
  await client.api.get('/api/v1/admin/accounts/me');
  mixed.setCurrentPage('system-members');
  await client.api.get('/api/v1/admin/members');

  assert.deepEqual(sent, [
    ['GET', '/__mock/api/v1/events', null],
    ['GET', '/api/v1/admin/accounts/me', 'Bearer token'],
    ['GET', '/api/v1/admin/members', 'Bearer token'],
  ]);
});

test('쓰기는 지금 화면과 무관하게 경로로 보낼 곳을 정한다', async (t) => {
  const { client, mixed, sent } = await loadMixedClient(t);

  mixed.setCurrentPage('att-events');
  await client.api.patch('/api/v1/admin/recruitments/questions/3', {});
  mixed.setCurrentPage('recruiting-questions');
  await client.api.put('/api/v1/events/3', {});
  await client.api.post('/api/v1/score-rules', {});

  assert.deepEqual(sent, [
    ['PATCH', '/api/v1/admin/recruitments/questions/3', 'Bearer token'],
    ['PUT', '/__mock/api/v1/events/3', null],
    ['POST', '/__mock/api/v1/score-rules', null],
  ]);
});

test('임시 API가 받은 경로에서 섞는 모드의 앞부분만 떼고 쿼리는 남긴다', async (t) => {
  const { client } = await loadMixedClient(t);

  assert.equal(
    client.withoutMockBase('/__mock/api/v1/events?semester=1'),
    '/api/v1/events?semester=1',
  );
});

test('DEV_API_MIXED는 프록시 대상이 있는 개발 서버에서만 켜진다', async (t) => {
  t.after(() => {
    delete process.env.DEV_API_PROXY_TARGET;
    delete process.env.DEV_API_MIXED;
  });
  const definedValue = async (target: string, mixed: string, command: 'serve' | 'build') => {
    process.env.DEV_API_PROXY_TARGET = target;
    process.env.DEV_API_MIXED = mixed;
    const configFile = path.resolve(import.meta.dirname, '../vite.config.ts');
    const config = await resolveConfig({ configFile, logLevel: 'silent' }, command);
    return config.define?.['import.meta.env.DEV_API_MIXED'] as unknown;
  };
  const target = 'http://localhost:8080';
  assert.equal(await definedValue(target, 'true', 'serve'), '"true"');
  assert.equal(await definedValue(target, '', 'serve'), undefined);
  assert.equal(await definedValue('', 'true', 'serve'), undefined);
  assert.equal(await definedValue(target, 'true', 'build'), undefined);
});
