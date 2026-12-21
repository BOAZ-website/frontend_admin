import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite';

const originalFetch = globalThis.fetch;
const servers = new Map<boolean, ViteDevServer>();
async function modules(mock = false) {
  let server = servers.get(mock);
  if (!server) {
    server = await createServer({
      configFile: false,
      optimizeDeps: { noDiscovery: true, include: [] },
      resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
      server: { middlewareMode: true, hmr: false },
      define: {
        'import.meta.env.DEV': JSON.stringify(mock),
        'import.meta.env.VITE_API_BASE_URL': JSON.stringify(mock ? '' : 'https://api.example.test'),
      },
    });
    servers.set(mock, server);
  }
  return {
    client: (await server.ssrLoadModule(
      '/src/shared/api/client.ts',
    )) as typeof import('../src/shared/api/client'),
    auth: (await server.ssrLoadModule(
      '/src/entities/auth/api/authApi.ts',
    )) as typeof import('../src/entities/auth/api/authApi'),
    recruitment: (await server.ssrLoadModule(
      '/src/entities/recruitment/api/recruitmentApi.ts',
    )) as typeof import('../src/entities/recruitment/api/recruitmentApi'),
    account: (await server.ssrLoadModule(
      '/src/entities/admin-account/api/adminAccountApi.ts',
    )) as typeof import('../src/entities/admin-account/api/adminAccountApi'),
    csv: (await server.ssrLoadModule(
      '/src/pages/recruiting-manage/model/subscriptionCsv.ts',
    )) as typeof import('../src/pages/recruiting-manage/model/subscriptionCsv'),
  };
}

afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const server of servers.values()) {
    const client = await server.ssrLoadModule('/src/shared/api/client.ts');
    client.setAccessToken(null);
  }
});
after(async () => Promise.all([...servers.values()].map((server) => server.close())));

// 표시용 토큰 payload만 재현한다. 실제 토큰 검증은 서버 역할이며 실서버에는 요청하지 않는다.
const token = `header.${Buffer.from(JSON.stringify({ type: 'ADMIN', tokenType: 'ACCESS', sub: '42', username: 'operator', role: 'TEAM' })).toString('base64url')}.signature`;
const me = {
  admin_id: 42,
  name: '운영진',
  display_name: '운영진',
  team_name: '서비스운영팀',
  effective_permissions: ['PRE_NOTIFICATION_READ', 'PRE_NOTIFICATION_DELETE'],
};
const list = [
  { id: 2, email: 'second@example.com', created_at: '2026-12-22T12:30:00' },
  { id: 1, email: 'first@example.com', created_at: '2026-12-21T09:00:00' },
];
const envelope = (data: unknown) => Response.json({ status: 200, data });

test('관리자 로그인 → Bearer 내 계정·명단 조회 → 전체 CSV가 확정 계약으로 이어진다', async () => {
  const { auth, recruitment, csv } = await modules();
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push(path);
    assert.equal(init?.credentials, 'include');
    if (path === '/api/v1/auth/admin/login') {
      assert.equal(init?.method, 'POST');
      assert.deepEqual(JSON.parse(String(init?.body)), {
        username: 'operator',
        password: 'test-password',
      });
      assert.equal(new Headers(init?.headers).has('Authorization'), false);
      return envelope({ access_token: token });
    }
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${token}`);
    if (path === '/api/v1/admin/accounts/me') return envelope(me);
    assert.equal(path, '/api/v1/admin/recruitment/subscriptions');
    assert.equal(init?.method, 'GET');
    return envelope(list);
  };
  const session = await auth.login({ username: 'operator', password: 'test-password' });
  assert.equal(session.accountId, 42);
  assert.equal(session.role, 'TEAM');
  const loaded = await recruitment.fetchSubscriptions();
  assert.deepEqual(loaded, list);
  assert.equal(
    csv.buildSubscriptionCsv(loaded),
    '\uFEFF"이메일","신청 일시"\n"second@example.com","2026-12-22 12:30:00"\n"first@example.com","2026-12-21 09:00:00"\n',
  );
  assert.deepEqual(calls, [
    '/api/v1/auth/admin/login',
    '/api/v1/admin/accounts/me',
    '/api/v1/admin/recruitment/subscriptions',
  ]);
});

test('전체 삭제는 필터·ID 없이 DELETE하고 data:null을 성공으로 받아 재조회한다', async () => {
  const { client, recruitment } = await modules();
  client.setAccessToken(token);
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), 'https://api.example.test/api/v1/admin/recruitment/subscriptions');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${token}`);
    assert.equal(init?.body, undefined);
    calls.push(init?.method ?? '');
    return envelope(init?.method === 'DELETE' ? null : []);
  };
  await recruitment.deleteAllSubscriptions();
  assert.deepEqual(await recruitment.fetchSubscriptions(), []);
  assert.deepEqual(calls, ['DELETE', 'GET']);
});

test('조회·삭제 권한 거절은 예시·빈 명단으로 대체하거나 재시도하지 않는다', async () => {
  const { recruitment } = await modules();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json(
      { status: 403, data: null, error_code: 'ACCESS_DENIED', message: '권한 없음' },
      { status: 403 },
    );
  };
  await assert.rejects(recruitment.fetchSubscriptions(), {
    status: 403,
    code: 'ACCESS_DENIED',
    message: '권한 없음',
  });
  await assert.rejects(recruitment.deleteAllSubscriptions(), {
    status: 403,
    code: 'ACCESS_DENIED',
    message: '권한 없음',
  });
  assert.equal(calls, 2);
});

test('잘못된 응답·날짜 누락은 CSV용 목록으로 전달하지 않는다', async () => {
  const { recruitment } = await modules();
  for (const data of [null, {}, [{ id: 1, email: 'a@example.com' }]]) {
    globalThis.fetch = async () => envelope(data);
    await assert.rejects(recruitment.fetchSubscriptions(), { code: 'HTTP_ERROR' });
  }
});

test('부모의 공고·문항 목록도 서버 data 배열을 읽고 잘못된 응답은 거절한다', async () => {
  const { recruitment } = await modules();
  globalThis.fetch = async () => envelope([]);
  assert.deepEqual(await recruitment.fetchRecruitments(), []);
  assert.deepEqual(await recruitment.fetchQuestions(2), []);
  globalThis.fetch = async () => envelope(null);
  await assert.rejects(recruitment.fetchRecruitments(), { code: 'HTTP_ERROR' });
});

test('실서버 형식에서 래퍼 누락을 허용하지 않고 삭제 응답도 확인한다', async () => {
  const { recruitment } = await modules();
  for (const body of [[], { data: list }, { status: 200 }, { status: 500, data: list }]) {
    globalThis.fetch = async () => Response.json(body);
    await assert.rejects(recruitment.fetchSubscriptions(), { code: 'HTTP_ERROR' });
  }
  globalThis.fetch = async () => envelope({});
  await assert.rejects(recruitment.deleteAllSubscriptions(), { code: 'HTTP_ERROR' });
});

test('계정 권한 응답이 없으면 표시 권한을 추측하지 않는다', async () => {
  const { account } = await modules();
  globalThis.fetch = async () => envelope({ ...me, effective_permissions: null });
  await assert.rejects(account.fetchMyAccount(), { code: 'HTTP_ERROR' });
});

test('새로고침은 refresh 쿠키 요청·내 계정으로 복구하고 로그아웃 뒤 토큰을 지운다', async () => {
  const { auth, account, client } = await modules();
  client.setAccessToken(token);
  let loggedOut = false;
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === '/api/v1/auth/admin/refresh') {
      assert.equal(init?.method, 'POST');
      assert.equal(init?.credentials, 'include');
      assert.equal(new Headers(init?.headers).has('Authorization'), false);
      assert.equal(init?.body, undefined);
      return envelope({ access_token: token });
    }
    if (path === '/api/v1/auth/admin/logout') {
      assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${token}`);
      loggedOut = true;
      return envelope(null);
    }
    assert.equal(path, '/api/v1/admin/accounts/me');
    assert.equal(
      new Headers(init?.headers).get('Authorization'),
      loggedOut ? null : `Bearer ${token}`,
    );
    return envelope(me);
  };
  assert.equal((await auth.restoreSession('operator')).accountId, 42);
  assert.deepEqual(await account.fetchMyAccount(), me);
  await auth.logout();
  await account.fetchMyAccount();
  assert.equal(loggedOut, true);
});

test('로그인 실패는 내 계정을 조회하지 않고 기존 토큰도 남기지 않는다', async () => {
  const { auth, client, account } = await modules();
  client.setAccessToken(token);
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push(String(input));
    assert.equal(new Headers(init?.headers).has('Authorization'), false);
    if (String(input).endsWith('/login'))
      return Response.json(
        { error_code: 'INVALID_CREDENTIALS', message: '로그인 실패' },
        { status: 401 },
      );
    return envelope(me);
  };
  await assert.rejects(auth.login({ username: 'operator', password: 'wrong-password' }), {
    status: 401,
    code: 'INVALID_CREDENTIALS',
  });
  assert.equal(calls.length, 1);
  await account.fetchMyAccount();
});

test('임시 API 로그인·명단 응답은 유지하고 실제 Bearer 토큰을 보내지 않는다', async () => {
  const { auth, client, recruitment } = await modules(true);
  client.setAccessToken(token);
  globalThis.fetch = async (input, init) => {
    assert.equal(new Headers(init?.headers).has('Authorization'), false);
    if (input === '/api/v1/auth/login') return Response.json({ kind: 'ADMIN', accountId: 42 });
    assert.equal(input, '/api/v1/admin/recruitment/subscriptions');
    return Response.json(list);
  };
  assert.equal(
    (await auth.login({ username: 'operator', password: 'test-password' })).accountId,
    42,
  );
  assert.deepEqual(await recruitment.fetchSubscriptions(), list);
});
