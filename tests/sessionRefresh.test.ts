import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite';

// 실제 서버 모드에서 열린 탭의 토큰이 만료됐을 때의 갱신·재전송·로그아웃 시험(#340). 실제 토큰과 실제 서버는 쓰지 않는다.

const tokenOf = (accountId: string, version: string) =>
  `header.${Buffer.from(JSON.stringify({ sub: accountId, version })).toString('base64url')}.signature`;
const OLD = tokenOf('42', 'old');
const NEW = tokenOf('42', 'new');
const OTHER = tokenOf('7', 'other');

const REFRESH = '/api/v1/auth/admin/refresh';
const LOGOUT = '/api/v1/auth/admin/logout';
const SAVE = '/api/v1/test/save';

const ok = (data: unknown) => Response.json({ status: 200, data });
const fail = (status: number, error_code: string) =>
  Response.json({ status, error_code, message: error_code }, { status });
const timeout = (): never => {
  throw new DOMException('timeout', 'TimeoutError');
};

const originalFetch = globalThis.fetch;
let server: ViteDevServer;
let client: typeof import('../src/shared/api/client');
let auth: typeof import('../src/entities/auth/api/authApi');
let errors: typeof import('../src/shared/api/apiError');
/** 로그인이 끝났다고 App에 알린 오류 코드. */
let ended: string[] = [];

before(async () => {
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    server: { middlewareMode: true, hmr: false },
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify('https://api.example.test'),
    },
  });
  client = (await server.ssrLoadModule('/src/shared/api/client.ts')) as typeof client;
  auth = (await server.ssrLoadModule('/src/entities/auth/api/authApi.ts')) as typeof auth;
  errors = (await server.ssrLoadModule('/src/shared/api/apiError.ts')) as typeof errors;
  client.setSessionEndedHandler((error) => ended.push(error.code));
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  client.setAccessToken(null);
  ended = [];
});
after(() => server.close());

interface Call {
  path: string;
  token: string | null;
  body: unknown;
}

/** OLD는 만료된 토큰이다. 갱신 응답만 시험마다 바꾼다. */
function serve(
  refresh: () => Response | Promise<Response>,
  handle: (call: Call) => Response | Promise<Response> = () => ok('saved'),
) {
  const calls: Call[] = [];
  globalThis.fetch = async (input, init) => {
    const call = {
      path: new URL(String(input)).pathname,
      token: new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '') ?? null,
      body: init?.body,
    };
    calls.push(call);
    if (call.path === REFRESH) return refresh();
    return call.token === OLD ? fail(401, 'EXPIRED_TOKEN') : handle(call);
  };
  client.setAccessToken(OLD);
  return calls;
}
const summary = (calls: Call[]) => calls.map(({ path, token }) => [path, token]);

test('토큰이 만료되면 갱신한 뒤 같은 요청을 한 번만 다시 보낸다', async () => {
  const calls = serve(() => ok({ access_token: NEW }));
  assert.deepEqual(await client.api.post(SAVE, { name: '값' }), { status: 200, data: 'saved' });
  assert.deepEqual(summary(calls), [
    [SAVE, OLD],
    [REFRESH, null],
    [SAVE, NEW],
  ]);
  assert.equal(calls[2].body, calls[0].body);
  await sleep(5);
  assert.deepEqual(ended, []);
});

test('다시 보낸 요청도 401이면 더 갱신하지 않는다', async () => {
  const calls = serve(
    () => ok({ access_token: NEW }),
    () => fail(401, 'EXPIRED_TOKEN'),
  );
  await assert.rejects(client.api.get(SAVE), { status: 401, code: 'EXPIRED_TOKEN' });
  assert.equal(calls.length, 3);
});

test('동시에 만료된 요청은 갱신 하나를 함께 쓰고, 늦게 거절된 요청은 새 토큰으로 보낸다', async () => {
  const calls = serve(async () => {
    await sleep(10);
    return ok({ access_token: NEW });
  });
  const base = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const response = await base(input, init);
    // 갱신이 끝난 뒤에야 거절 응답이 도착하는 요청.
    if (String(input).endsWith('/slow') && response.status === 401) await sleep(40);
    return response;
  };
  await Promise.all([client.api.get(SAVE), client.api.post(SAVE), client.api.get('/slow')]);
  assert.equal(calls.filter(({ path }) => path === REFRESH).length, 1);
  assert.equal(calls.filter(({ token }) => token === NEW).length, 3);
});

for (const [name, response] of [
  ['401', () => fail(401, 'INVALID_TOKEN')],
  ['삭제된 계정 404', () => fail(404, 'ADMIN_NOT_FOUND')],
] as const) {
  test(`갱신이 거절되면(${name}) 다시 보내지 않고 로그인이 끝났다고 한 번 알린다`, async () => {
    const calls = serve(response);
    const results = await Promise.allSettled([client.api.post(SAVE), client.api.get(SAVE)]);
    for (const result of results) {
      assert.equal(result.status, 'rejected');
      assert.ok(errors.isApiError(result.reason, { status: 401, code: 'SESSION_EXPIRED' }));
    }
    assert.equal(calls.filter(({ path }) => path === SAVE).length, 2);
    assert.deepEqual(ended, [], '화면이 오류를 먼저 알린다');
    await sleep(5);
    assert.deepEqual(ended, ['SESSION_EXPIRED']);
  });
}

for (const [name, response] of [
  ['시간 초과', timeout],
  ['503', () => fail(503, 'HTTP_ERROR')],
  ['게이트웨이 404', () => new Response('<html></html>', { status: 404 })],
  ['토큰 없는 200', () => ok(null)],
] as const) {
  test(`갱신이 일시 장애면(${name}) 로그인을 유지하고 저장 결과 불명으로 보지 않는다`, async () => {
    serve(response);
    await assert.rejects(client.api.post(SAVE), (error: unknown) => {
      assert.ok(errors.isApiError(error, { status: 0, code: 'TOKEN_REFRESH_FAILED' }));
      assert.equal(errors.isResultUnknownError(error), false);
      return true;
    });
    await sleep(5);
    assert.deepEqual(ended, []);
    // 토큰이 남아 있어 장애가 풀리면 이어서 쓴다.
    const base = globalThis.fetch;
    globalThis.fetch = (input, init) =>
      String(input).endsWith(REFRESH)
        ? Promise.resolve(ok({ access_token: NEW }))
        : base(input, init);
    assert.deepEqual(await client.api.post(SAVE), { status: 200, data: 'saved' });
  });
}

test('쿠키가 다른 계정으로 바뀌었으면 그 계정의 토큰으로 보내지 않는다', async () => {
  const calls = serve(() => ok({ access_token: OTHER }));
  await assert.rejects(client.api.post(SAVE), { status: 401, code: 'SESSION_ACCOUNT_CHANGED' });
  assert.deepEqual(summary(calls), [
    [SAVE, OLD],
    [REFRESH, null],
  ]);
  await sleep(5);
  assert.deepEqual(ended, ['SESSION_ACCOUNT_CHANGED']);
});

for (const [name, next] of [
  ['로그아웃', null],
  ['다른 계정 로그인', OTHER],
] as const) {
  test(`갱신을 기다리는 사이 ${name}하면 이전 요청을 보내지 않고 새 상태를 덮지 않는다`, async () => {
    const calls = serve(() => {
      client.setAccessToken(next);
      return ok({ access_token: NEW });
    });
    await assert.rejects(client.api.post(SAVE), { status: 401, code: 'EXPIRED_TOKEN' });
    assert.equal(calls.length, 2);
    await client.api.get(SAVE);
    assert.equal(calls.at(-1)?.token, next);
  });
}

test('쓰기 요청의 시간 초과와 토큰과 관계없는 401은 갱신하거나 다시 보내지 않는다', async () => {
  const calls = serve(() => ok({ access_token: NEW }));
  client.setAccessToken(NEW);
  const base = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    await base(input, init);
    return timeout();
  };
  await assert.rejects(client.api.post(SAVE), { code: 'TIMEOUT' });
  globalThis.fetch = async (input, init) => {
    await base(input, init);
    return fail(401, 'INVALID_CREDENTIALS');
  };
  await assert.rejects(client.api.post(SAVE), { code: 'INVALID_CREDENTIALS' });
  assert.equal(calls.length, 2);
});

test('만료된 뒤 로그아웃하면 갱신하고 다시 로그아웃한다', async () => {
  const calls = serve(
    () => ok({ access_token: NEW }),
    () => ok(null),
  );
  await auth.logout();
  assert.deepEqual(summary(calls), [
    [LOGOUT, OLD],
    [REFRESH, null],
    [LOGOUT, NEW],
  ]);
  await client.api.get(SAVE);
  assert.equal(calls.at(-1)?.token, null);
});

test('갱신이 거절되거나 계정이 바뀐 뒤의 로그아웃은 끝난 것으로 보고 다시 묻지 않는다', async () => {
  for (const response of [() => fail(401, 'EXPIRED_TOKEN'), () => ok({ access_token: OTHER })]) {
    const calls = serve(response);
    await auth.logout();
    await client.api.get(SAVE);
    assert.equal(calls.at(-1)?.token, null);
    assert.equal(calls.filter(({ path }) => path === LOGOUT).length, 1);
  }
  await sleep(5);
  assert.deepEqual(ended, []);
});

test('로그아웃이 장애로 실패하면 토큰을 남겨 다시 시도할 수 있다', async () => {
  let respond: () => Response = timeout;
  const calls = serve(
    () => ok({ access_token: NEW }),
    () => respond(),
  );
  client.setAccessToken(NEW);
  await assert.rejects(auth.logout(), { code: 'TIMEOUT' });
  respond = () => fail(500, 'INTERNAL_SERVER_ERROR');
  await assert.rejects(auth.logout(), { status: 500 });
  respond = () => ok(null);
  await auth.logout();
  assert.deepEqual(
    calls.map(({ token }) => token),
    [NEW, NEW, NEW],
  );
});
