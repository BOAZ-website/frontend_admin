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
    hosts: (await server.ssrLoadModule(
      '/src/entities/host-account/api/hostApi.ts',
    )) as typeof import('../src/entities/host-account/api/hostApi'),
    leaderEnrollment: (await server.ssrLoadModule(
      '/src/pages/attendance-hosts/model/leaderEnrollment.ts',
    )) as typeof import('../src/pages/attendance-hosts/model/leaderEnrollment'),
    csv: (await server.ssrLoadModule(
      '/src/pages/recruiting-manage/model/subscriptionCsv.ts',
    )) as typeof import('../src/pages/recruiting-manage/model/subscriptionCsv'),
    errors: (await server.ssrLoadModule(
      '/src/shared/api/apiError.ts',
    )) as typeof import('../src/shared/api/apiError'),
  };
}

afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const server of servers.values()) {
    (await server.ssrLoadModule('/src/shared/api/client.ts')).setAccessToken(null);
  }
});
after(async () => Promise.all([...servers.values()].map((server) => server.close())));

// 서버가 인증한 뒤 표시 정보만 읽는 payload를 재현한다. 실제 토큰·실서버는 사용하지 않는다.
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
type Request = {
  url: string;
  path: string;
  method: string;
  credentials: RequestCredentials | undefined;
  authorization: string | null;
  body: BodyInit | null | undefined;
};
function capture(respond: (request: Request) => Response) {
  const calls: Request[] = [];
  globalThis.fetch = async (input, init) => {
    const request = {
      url: String(input),
      path: new URL(String(input), 'https://api.example.test').pathname,
      method: init?.method ?? 'GET',
      credentials: init?.credentials,
      authorization: new Headers(init?.headers).get('Authorization'),
      body: init?.body,
    };
    calls.push(request);
    return respond(request);
  };
  return calls;
}

test('로그인·내 계정·명단·전체 CSV가 계약대로 연결되며 요청은 호출 뒤 검사한다', async () => {
  const { auth, recruitment, csv } = await modules();
  const calls = capture(({ path }) =>
    path.endsWith('/login')
      ? envelope({ access_token: token })
      : path.endsWith('/me')
        ? envelope(me)
        : // 백엔드 LocalDateTime은 소수 초까지 온다.
          envelope(list.map((item) => ({ ...item, created_at: `${item.created_at}.123456` }))),
  );
  const session = await auth.login({ username: 'operator', password: 'test-password' });
  const loaded = await recruitment.fetchSubscriptions();
  assert.equal(session.accountId, 42);
  assert.equal(session.role, 'TEAM');
  assert.deepEqual(loaded, list);
  assert.equal(
    csv.buildSubscriptionCsv(loaded),
    '\uFEFF"이메일","신청 일시"\n"second@example.com","2026-12-22 12:30:00"\n"first@example.com","2026-12-21 09:00:00"\n',
  );
  assert.deepEqual(
    calls.map(({ path, method, authorization }) => ({ path, method, authorization })),
    [
      { path: '/api/v1/auth/admin/login', method: 'POST', authorization: null },
      { path: '/api/v1/admin/accounts/me', method: 'GET', authorization: `Bearer ${token}` },
      {
        path: '/api/v1/admin/recruitment/subscriptions',
        method: 'GET',
        authorization: `Bearer ${token}`,
      },
    ],
  );
  assert.deepEqual(JSON.parse(String(calls[0].body)), {
    username: 'operator',
    password: 'test-password',
  });
  assert.ok(calls.every(({ credentials }) => credentials === 'include'));
});

test('전체 삭제는 ID·필터 없이 DELETE하고 data:null 뒤 빈 명단을 읽는다', async () => {
  const { client, recruitment } = await modules();
  client.setAccessToken(token);
  const calls = capture(({ method }) => envelope(method === 'DELETE' ? null : []));
  await recruitment.deleteAllSubscriptions();
  assert.deepEqual(await recruitment.fetchSubscriptions(), []);
  assert.deepEqual(
    calls.map(({ method }) => method),
    ['DELETE', 'GET'],
  );
  assert.ok(
    calls.every(
      ({ url, authorization, body }) =>
        url === 'https://api.example.test/api/v1/admin/recruitment/subscriptions' &&
        authorization === `Bearer ${token}` &&
        body === undefined,
    ),
  );
});

test('조회·삭제 403은 예시·빈 목록으로 바꾸거나 재전송하지 않는다', async () => {
  const { recruitment } = await modules();
  const calls = capture(() =>
    Response.json({ error_code: 'ACCESS_DENIED', message: '권한 없음' }, { status: 403 }),
  );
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
  assert.equal(calls.length, 2);
});

test('잘못된 읽기 응답은 INVALID_RESPONSE이며 쓰기 결과 불명으로 분류하지 않는다', async () => {
  const { recruitment, errors } = await modules();
  for (const data of [null, {}, [{ id: 1, email: 'a@example.com' }]]) {
    capture(() => envelope(data));
    await assert.rejects(recruitment.fetchSubscriptions(), (error: unknown) => {
      assert.ok(errors.isApiError(error, { code: 'INVALID_RESPONSE' }));
      assert.equal(errors.isResultUnknownError(error), false);
      assert.equal(error.message, '요청을 처리하지 못했습니다.');
      return true;
    });
  }
});

test('공고·문항도 data 배열을 읽고 잘못된 래퍼는 거절한다', async () => {
  const { recruitment } = await modules();
  capture(() => envelope([]));
  assert.deepEqual(await recruitment.fetchRecruitments(), []);
  assert.deepEqual(await recruitment.fetchQuestions(2), []);
  for (const body of [[], { data: list }, { status: 200 }, { status: 500, data: list }]) {
    capture(() => Response.json(body));
    await assert.rejects(recruitment.fetchSubscriptions(), { code: 'INVALID_RESPONSE' });
  }
});

test('삭제의 불명확한 2xx·시간 초과는 목록 재조회가 필요한 오류로 남는다', async () => {
  const { recruitment, errors } = await modules();
  for (const response of [
    () => envelope({}),
    () => Response.json({}),
    () => new Response('<html>unknown</html>'),
  ]) {
    capture(response);
    await assert.rejects(recruitment.deleteAllSubscriptions(), (error: unknown) => {
      assert.ok(errors.isResultUnknownError(error));
      assert.equal(error.code, 'HTTP_ERROR');
      return true;
    });
  }
  globalThis.fetch = async () => {
    throw new DOMException('timeout', 'TimeoutError');
  };
  await assert.rejects(recruitment.deleteAllSubscriptions(), (error: unknown) => {
    assert.ok(errors.isResultUnknownError(error));
    assert.equal(error.code, 'TIMEOUT');
    return true;
  });
});

test('권한 응답이 없으면 표시 권한을 추측하지 않는다', async () => {
  const { account } = await modules();
  capture(() => envelope({ ...me, effective_permissions: null }));
  await assert.rejects(account.fetchMyAccount(), { code: 'INVALID_RESPONSE' });
});

test('복구는 refresh 쿠키를 쓰고 로그아웃 뒤 조회 결과와 토큰 제거를 확인한다', async () => {
  const { auth, account, client } = await modules();
  client.setAccessToken(token);
  const calls = capture(({ path }) =>
    path.endsWith('/refresh')
      ? envelope({ access_token: token })
      : path.endsWith('/logout')
        ? envelope(null)
        : envelope(me),
  );
  assert.equal((await auth.restoreSession('operator')).accountId, 42);
  assert.deepEqual(await account.fetchMyAccount(), me);
  await auth.logout();
  assert.deepEqual(await account.fetchMyAccount(), me);
  assert.deepEqual(
    calls.map(({ path, authorization }) => ({ path, authorization })),
    [
      { path: '/api/v1/auth/admin/refresh', authorization: null },
      { path: '/api/v1/admin/accounts/me', authorization: `Bearer ${token}` },
      { path: '/api/v1/admin/accounts/me', authorization: `Bearer ${token}` },
      { path: '/api/v1/auth/admin/logout', authorization: `Bearer ${token}` },
      { path: '/api/v1/admin/accounts/me', authorization: null },
    ],
  );
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].credentials, 'include');
  assert.equal(calls[0].body, undefined);
});

test('복구한 세션이 다른 계정이면 열지 않고 토큰을 지운다', async () => {
  const { auth, account } = await modules();
  // 다른 탭에서 다른 계정으로 로그인해 공용 refresh 쿠키가 바뀐 경우를 재현한다.
  const calls = capture(({ path }) =>
    path.endsWith('/refresh') ? envelope({ access_token: token }) : envelope(me),
  );
  await assert.rejects(auth.restoreSession('previous-operator'), {
    status: 401,
    code: 'SESSION_ACCOUNT_CHANGED',
  });
  await account.fetchMyAccount();
  assert.equal(calls.at(-1)?.authorization, null);
});

test('로그인 거절은 내 계정을 읽지 않고 기존 토큰을 제거한다', async () => {
  const { auth, client, account } = await modules();
  client.setAccessToken(token);
  const calls = capture(({ path }) =>
    path.endsWith('/login')
      ? Response.json(
          { error_code: 'INVALID_CREDENTIALS', message: '로그인 실패' },
          { status: 401 },
        )
      : envelope(me),
  );
  await assert.rejects(auth.login({ username: 'operator', password: 'wrong-password' }), {
    status: 401,
    code: 'INVALID_CREDENTIALS',
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(await account.fetchMyAccount(), me);
  assert.ok(calls.every(({ authorization }) => authorization === null));
});

test('로그인 중 내 계정 조회가 실패하면 얻었던 토큰도 제거한다', async () => {
  const { auth, account } = await modules();
  let rejectMe = true;
  const calls = capture(({ path }) =>
    path.endsWith('/login')
      ? envelope({ access_token: token })
      : rejectMe
        ? Response.json({ error_code: 'SERVER_ERROR' }, { status: 502 })
        : envelope(me),
  );
  await assert.rejects(auth.login({ username: 'operator', password: 'test-password' }), {
    status: 502,
    code: 'SERVER_ERROR',
  });
  rejectMe = false;
  assert.deepEqual(await account.fetchMyAccount(), me);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].authorization, `Bearer ${token}`);
  assert.equal(calls[2].authorization, null);
});

test('임시 API도 같은 인증 경로를 쓰고 Bearer 토큰은 보내지 않는다', async () => {
  const { auth, client, recruitment } = await modules(true);
  client.setAccessToken(token);
  const calls = capture(({ path }) =>
    path.endsWith('/login')
      ? envelope({ access_token: token })
      : path.endsWith('/me')
        ? envelope(me)
        : envelope(list),
  );
  assert.equal(
    (await auth.login({ username: 'operator', password: 'test-password' })).accountId,
    42,
  );
  assert.deepEqual(await recruitment.fetchSubscriptions(), list);
  assert.deepEqual(
    calls.map(({ url }) => url),
    [
      '/api/v1/auth/admin/login',
      '/api/v1/admin/accounts/me',
      '/api/v1/admin/recruitment/subscriptions',
    ],
  );
  assert.ok(calls.every(({ authorization }) => authorization === null));
});

const hostClaims = {
  type: 'ADMIN',
  tokenType: 'ACCESS',
  sub: '42',
  username: 'host',
  role: 'HOST',
};
const hostToken = `header.${Buffer.from(JSON.stringify(hostClaims)).toString('base64url')}.signature`;
/** 로그인·갱신·내 계정은 성공하고 담당 그룹 조회만 groups로 답한다. */
const captureHost = (groups: () => Response) =>
  capture(({ path }) =>
    path.endsWith('/login') || path.endsWith('/refresh')
      ? envelope({ access_token: hostToken })
      : path.endsWith('/me')
        ? envelope(me)
        : groups(),
  );
const fail = (status: number) => () =>
  Response.json({ error_code: 'FAILED', message: '실패' }, { status });
const leaderGroups = () =>
  envelope([
    { group_id: 101, group_type: 'ADV_TEAM' },
    { group_id: 5, group_type: 'STUDY' },
  ]);
const hostLogin = { username: 'host', password: 'pw' };

test('HOST 담당 그룹 조회가 500이나 연결 실패여도 토큰이 남고, 다시 조회하면 로그인 없이 채워진다', async () => {
  const { auth } = await modules();
  const disconnect = () => {
    throw new TypeError('연결 실패');
  };
  for (const [broken, status] of [
    [fail(500), 500],
    [disconnect, 0],
  ] as const) {
    let groups: () => Response = broken;
    const calls = captureHost(() => groups());
    const session = await auth.login(hostLogin);
    await assert.rejects(auth.withLeaderGroups(session), { status });

    groups = leaderGroups;
    const ready = await auth.withLeaderGroups(session);
    assert.equal(ready.kind, 'HOST');
    assert.equal(ready.advTeamId, '101');
    assert.equal(calls.at(-1)?.authorization, `Bearer ${hostToken}`);
    assert.equal(calls.filter(({ path }) => path.endsWith('/login')).length, 1);
  }
});

test('HOST 담당 그룹 조회가 403이면 ADV 팀이 없고, 401이면 거절하고 토큰을 지운다', async () => {
  const { auth, account } = await modules();
  captureHost(fail(403));
  const session = await auth.login(hostLogin);
  assert.equal((await auth.withLeaderGroups(session)).advTeamId, null);

  const calls = captureHost(fail(401));
  await assert.rejects(auth.withLeaderGroups(session), { status: 401 });
  await account.fetchMyAccount();
  assert.equal(calls.at(-1)?.authorization, null);
});

test('HOST의 ADV 팀은 목록 순서와 상관없이 group_type으로 정하고, 앞 계정의 팀은 남지 않는다', async () => {
  const { auth } = await modules();
  const adv = { group_id: 3, group_type: 'ADV_TEAM' };
  const study = { group_id: 5, group_type: 'STUDY' };
  let groups: object[] = [];
  captureHost(() => envelope(groups));
  // 같은 세션을 이어서 채워 앞 계정(HOST)의 값이 바뀌는지 본다.
  let session = await auth.login(hostLogin);
  for (const [list, advTeamId] of [
    [[adv], '3'],
    [[study], null],
    [[study, adv], '3'],
    [[], null],
  ] as const) {
    groups = [...list];
    session = await auth.withLeaderGroups(session);
    assert.equal(session.advTeamId, advTeamId);
  }
});

test('HOST 세션 복구도 담당 그룹을 채우고, 조회가 500이면 거절해 다시 복구할 수 있다', async () => {
  const { auth } = await modules();
  captureHost(fail(500));
  await assert.rejects(auth.restoreSession('host'), { status: 500 });
  captureHost(leaderGroups);
  assert.equal((await auth.restoreSession('host')).advTeamId, '101');
});

test('운영진은 담당 그룹을 조회하지 않는다', async () => {
  const { auth } = await modules();
  const calls = capture(({ path }) =>
    path.endsWith('/login') ? envelope({ access_token: token }) : envelope(me),
  );
  const session = await auth.login({ username: 'operator', password: 'pw' });
  assert.equal(await auth.withLeaderGroups(session), session);
  assert.equal(calls.length, 2);
});

test('그룹 계정 표는 두 종류를 따로 읽어 ADV 다음 스터디, 팀 이름순으로 화면 모양을 만든다', async () => {
  const { hosts } = await modules();
  const row = (group_id: number, group_name: string, group_type: string) => ({
    group_id,
    group_name,
    group_type,
    member_id: 7,
    name: '홍길동',
    display_name: '홍길동26',
    term: 26,
    track: 'ANALYSIS',
    admin_id: null,
    username: null,
    role: null,
  });
  const calls = capture(({ url }) =>
    envelope(
      url.includes('group_type=ADV_TEAM')
        ? [row(102, '나팀', 'ADV_TEAM'), row(101, '가팀', 'ADV_TEAM')]
        : [
            row(9, '나조', 'STUDY'),
            { ...row(5, '가조', 'STUDY'), admin_id: 3, username: 'host_a', role: 'HOST' },
          ],
    ),
  );

  const leader = {
    leaderUserId: 7,
    leaderName: '홍길동26',
    leaderTerm: 26,
    leaderTrack: 'ANALYSIS',
  };
  const empty = { ...leader, account: null };
  assert.deepEqual(await hosts.fetchGroupLeaderAccounts(), [
    { teamId: '101', groupType: 'ADV', ...empty },
    { teamId: '102', groupType: 'ADV', ...empty },
    {
      teamId: '5',
      groupType: 'STUDY',
      ...leader,
      account: { id: 3, username: 'host_a', role: 'HOST' },
    },
    { teamId: '9', groupType: 'STUDY', ...empty },
  ]);
  assert.ok(calls.every(({ path }) => path === '/api/v1/admin/host-accounts/groups'));
  assert.equal(calls.length, 2);
});

test('HOST 계정 발급은 명단에서 찾은 팀장 등록 id를 보내고, 명단에 팀장이 없으면 404 오류를 낸다', async () => {
  const { hosts, leaderEnrollment } = await modules();
  const { leaderEnrollmentIdOf } = leaderEnrollment;
  const roster = [
    { userId: 6, enrollmentId: 60 },
    { userId: 7, enrollmentId: 70 },
  ] as Parameters<typeof leaderEnrollmentIdOf>[0];
  const calls = capture(() => envelope({ admin_id: 3 }));
  const request = {
    enrollment_id: leaderEnrollmentIdOf(roster, 7),
    username: 'host_a',
    password: 'pw',
  };

  await hosts.issueHostAccount('5', request);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].path, '/api/v1/admin/attendance/groups/5/leader/account');
  assert.deepEqual(JSON.parse(String(calls[0].body)), { ...request, enrollment_id: 70 });
  for (const missing of [8, undefined]) {
    assert.throws(() => leaderEnrollmentIdOf(roster, missing), {
      status: 404,
      code: 'HTTP_ERROR',
    });
  }
});

test('로그인 응답의 data가 null이거나 access_token이 없으면 INVALID_RESPONSE로 거절한다', async () => {
  const { auth, client } = await modules();
  for (const data of [null, {}, { access_token: 1 }]) {
    const calls = capture(() => envelope(data));
    await assert.rejects(auth.login({ username: 'operator', password: 'pw' }), {
      code: 'INVALID_RESPONSE',
    });
    assert.equal(calls.length, 1);
  }
  client.setAccessToken(null);
});

test('로그인 응답이 200 HTML이면 쓰기 결과 불명이 아니라 INVALID_RESPONSE로 거절한다', async () => {
  const { auth, client } = await modules();
  const calls = capture(() => new Response('<html>spa</html>', { status: 200 }));
  await assert.rejects(auth.login({ username: 'operator', password: 'pw' }), {
    code: 'INVALID_RESPONSE',
  });
  assert.equal(calls.length, 1);
  client.setAccessToken(null);
});

test('게이트웨이 오류 502·503·504는 결과 불명으로 보고 그 밖의 5xx는 아니다', async () => {
  const { recruitment, errors } = await modules();
  for (const [status, unknown] of [
    [502, true],
    [503, true],
    [504, true],
    [500, false],
  ] as const) {
    globalThis.fetch = async () => new Response('<html>gateway</html>', { status });
    await assert.rejects(recruitment.deleteAllSubscriptions(), (error: unknown) => {
      assert.equal(errors.isResultUnknownError(error), unknown);
      return true;
    });
  }
});
