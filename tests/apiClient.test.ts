import assert from 'node:assert/strict';
import { after, afterEach, describe, test } from 'node:test';

import { createServer, type ViteDevServer } from 'vite';

type ClientModule = typeof import('../src/shared/api/client');

const servers = new Map<string, ViteDevServer>();

/** vite 서버는 무거우므로 (dev, 서버 주소) 조합마다 한 번만 만들어 재사용한다. */
async function loadClient(dev: boolean, baseUrl = ''): Promise<ClientModule> {
  const key = `${dev}|${baseUrl}`;
  let server = servers.get(key);
  if (!server) {
    server = await createServer({
      configFile: false,
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false },
      define: {
        'import.meta.env.DEV': JSON.stringify(dev),
        'import.meta.env.VITE_API_BASE_URL': JSON.stringify(baseUrl),
      },
    });
    servers.set(key, server);
  }
  return (await server.ssrLoadModule('/src/shared/api/client.ts')) as ClientModule;
}

async function loadApi(dev: boolean, baseUrl = ''): Promise<ClientModule['api']> {
  return (await loadClient(dev, baseUrl)).api;
}

const originalFetch = globalThis.fetch;
const originalTimeout = AbortSignal.timeout;

afterEach(async () => {
  globalThis.fetch = originalFetch;
  AbortSignal.timeout = originalTimeout;
  // 서버를 재사용하므로 시험이 넣은 다시 켜기 함수가 다음 시험에 남지 않게 되돌린다.
  (await loadClient(true)).setMockApiRestart(async () => undefined);
});

after(async () => {
  await Promise.all([...servers.values()].map((server) => server.close()));
});

describe('fetch 클라이언트', () => {
  test('운영 모드에서 서버 주소가 없으면 fetch를 호출하지 않고 NETWORK_ERROR로 거절한다', async () => {
    const api = await loadApi(false);
    let calls = 0;
    globalThis.fetch = () => {
      calls += 1;
      throw new Error('fetch를 호출하면 안 됨');
    };
    await assert.rejects(api.get('/api/v1/test'), { code: 'NETWORK_ERROR' });
    assert.equal(calls, 0);
  });

  test('개발 모드에서 서버 주소가 없으면 같은 출처 경로로 JSON 본문을 POST한다', async () => {
    const api = await loadApi(true);
    globalThis.fetch = async (input, init) => {
      assert.equal(input, '/api/v1/test');
      assert.equal(init?.method, 'POST');
      assert.equal(init?.body, '{"name":"test"}');
      assert.equal(init?.credentials, 'include');
      assert.ok(init?.signal);
      return Response.json({ status: 200, data: [1] });
    };
    assert.deepEqual(await api.post('/api/v1/test', { name: 'test' }), {
      status: 200,
      data: [1],
    });
  });

  for (const dev of [true, false]) {
    test(`서버 주소가 있으면 그 주소로 요청을 보낸다 (${dev ? '개발' : '운영'} 모드, 끝의 슬래시는 뗀다)`, async () => {
      const api = await loadApi(dev, 'https://api.example.test/');
      let requested: unknown;
      globalThis.fetch = async (input) => {
        requested = input;
        return Response.json({ ok: true });
      };
      assert.deepEqual(await api.get('/api/v1/test'), { ok: true });
      assert.equal(requested, 'https://api.example.test/api/v1/test');
    });
  }

  test('서버 주소가 /인 같은 도메인 설정에서도 Bearer 토큰을 전달한다', async () => {
    const { api, setAccessToken } = await loadClient(true, '/');
    setAccessToken('test-access-token');
    try {
      globalThis.fetch = async (input, init) => {
        assert.equal(input, '/api/v1/test');
        assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-access-token');
        assert.equal(init?.credentials, 'include');
        return Response.json({ status: 200, data: [] });
      };
      assert.deepEqual(await api.get('/api/v1/test'), { status: 200, data: [] });
    } finally {
      setAccessToken(null);
    }
  });

  for (const value of [null, 'ok', [1, 2]]) {
    test(`JSON 값 ${JSON.stringify(value)}을 그대로 돌려준다`, async () => {
      const api = await loadApi(true);
      globalThis.fetch = async () => Response.json(value);
      assert.deepEqual(await api.get('/api/v1/test'), value);
    });
  }

  test('204 응답은 undefined를 돌려주고 임시 API를 다시 켜지 않는다', async () => {
    const { api, setMockApiRestart } = await loadClient(true);
    let restarts = 0;
    setMockApiRestart(async () => {
      restarts += 1;
    });
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await api.delete('/api/v1/test'), undefined);
    assert.equal(restarts, 0);
  });

  test('서버 오류 응답은 코드·상태·문구를 담은 오류로 거절한다', async () => {
    const api = await loadApi(true);
    globalThis.fetch = async () =>
      Response.json({ error_code: 'ACCESS_DENIED', message: '거절' }, { status: 403 });
    await assert.rejects(api.get('/api/v1/test'), {
      code: 'ACCESS_DENIED',
      status: 403,
      message: '거절',
    });
  });

  test('조회(GET)의 200 HTML 응답은 INVALID_RESPONSE로 거절한다', async () => {
    const api = await loadApi(true, 'https://api.example.test');
    globalThis.fetch = async () => new Response('<html>fallback</html>');
    await assert.rejects(api.get('/api/v1/test'), { code: 'INVALID_RESPONSE' });
  });

  test('쓰기(DELETE)의 200 HTML 응답과 본문 읽기 실패는 결과 불명 HTTP_ERROR로 거절한다', async () => {
    const api = await loadApi(true, 'https://api.example.test');
    // vite가 따로 읽은 모듈이라 클래스 판별(instanceof) 대신 코드·상태로 확인한다.
    const isUnknown = (error: unknown) =>
      (error as { code?: string; status?: number }).code === 'HTTP_ERROR' &&
      (error as { status: number }).status === 200;
    globalThis.fetch = async () => new Response('<html>fallback</html>');
    await assert.rejects(api.delete('/api/v1/test'), isUnknown);
    const broken = () => {
      const response = new Response('x');
      response.text = () => Promise.reject(new Error('읽기 실패'));
      return response;
    };
    globalThis.fetch = async () => broken();
    await assert.rejects(api.delete('/api/v1/test'), isUnknown);
    await assert.rejects(api.get('/api/v1/test'), { code: 'INVALID_RESPONSE' });
  });

  test('임시 API 요청이 개발 서버로 새면(HTML 200, 404) 임시 API를 다시 켜고 한 번 더 보낸다', async () => {
    const { api, setMockApiRestart } = await loadClient(true);
    for (const leaked of [
      () => new Response('<html>fallback</html>', { headers: { 'content-type': 'text/html' } }),
      () => new Response(null, { status: 404 }),
    ]) {
      let restarts = 0;
      let calls = 0;
      setMockApiRestart(async () => {
        restarts += 1;
      });
      globalThis.fetch = async () => {
        calls += 1;
        return calls === 1 ? leaked() : Response.json({ ok: true });
      };
      assert.deepEqual(await api.post('/api/v1/test', { name: 'test' }), { ok: true });
      assert.equal(restarts, 1);
      assert.equal(calls, 2);
    }
  });

  test('다시 켜도 임시 API가 답하지 않으면 MOCK_API_DISCONNECTED로 거절한다', async () => {
    const { api, setMockApiRestart } = await loadClient(true);
    setMockApiRestart(async () => undefined);
    globalThis.fetch = async () => new Response('<html>fallback</html>');
    await assert.rejects(api.get('/api/v1/test'), { code: 'MOCK_API_DISCONNECTED' });
  });

  test('다시 켜기가 실패해도 한 번 더 보내 보고 MOCK_API_DISCONNECTED로 거절한다', async () => {
    const { api, setMockApiRestart } = await loadClient(true);
    let calls = 0;
    setMockApiRestart(() => Promise.reject(new Error('워커가 바뀜')));
    globalThis.fetch = async () => {
      calls += 1;
      return new Response(null, { status: 404 });
    };
    await assert.rejects(api.post('/api/v1/test', {}), { code: 'MOCK_API_DISCONNECTED' });
    assert.equal(calls, 2);
  });

  test('임시 API의 오류 응답(JSON)은 다시 보내지 않고 그대로 거절한다', async () => {
    const { api, setMockApiRestart } = await loadClient(true);
    let calls = 0;
    let restarts = 0;
    setMockApiRestart(async () => {
      restarts += 1;
    });
    globalThis.fetch = async () => {
      calls += 1;
      return Response.json({ error_code: 'NOT_FOUND', message: '없음' }, { status: 404 });
    };
    await assert.rejects(api.get('/api/v1/test'), { code: 'NOT_FOUND' });
    assert.equal(calls, 1);
    assert.equal(restarts, 0);
  });

  test('fetch가 예외를 던지면 NETWORK_ERROR로 거절한다', async () => {
    const api = await loadApi(true);
    globalThis.fetch = async () => {
      throw new Error('연결 실패');
    };
    await assert.rejects(api.get('/api/v1/test'), { code: 'NETWORK_ERROR' });
  });

  test('FormData 본문은 그대로 보내고 Content-Type 헤더를 직접 넣지 않는다', async () => {
    const api = await loadApi(true);
    const form = new FormData();
    form.append('file', new Blob(['x']), 'a.png');
    let sent: RequestInit | undefined;
    globalThis.fetch = async (_input, init) => {
      sent = init;
      return Response.json({ ok: true });
    };
    await api.post('/api/v1/test', form);
    assert.equal(sent?.body, form);
    assert.equal(sent?.headers, undefined);
  });

  test('JSON 본문은 Content-Type을 application/json으로 보낸다', async () => {
    const api = await loadApi(true);
    let sent: RequestInit | undefined;
    globalThis.fetch = async (_input, init) => {
      sent = init;
      return Response.json({ ok: true });
    };
    await api.post('/api/v1/test', { name: 'test' });
    assert.deepEqual(sent?.headers, { 'Content-Type': 'application/json' });
  });

  test('쓰기 요청이 제한 시간을 넘기면 TIMEOUT으로 거절한다 (JSON 10초, FormData 120초)', async () => {
    const api = await loadApi(true);
    const limits: number[] = [];
    // 실제로 기다리지 않도록 제한 시간만 1ms로 줄이고, 요청한 값은 기록한다.
    AbortSignal.timeout = (ms) => {
      limits.push(ms);
      return originalTimeout.call(AbortSignal, 1);
    };
    globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    await assert.rejects(api.post('/api/v1/test', { name: 'test' }), { code: 'TIMEOUT' });
    await assert.rejects(api.post('/api/v1/test', new FormData()), { code: 'TIMEOUT' });
    assert.deepEqual(limits, [10_000, 120_000]);
  });

  test('읽기 요청이 제한 시간을 넘기면 TIMEOUT이 아니라 NETWORK_ERROR로 거절한다', async () => {
    const api = await loadApi(true);
    AbortSignal.timeout = () => originalTimeout.call(AbortSignal, 1);
    globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    await assert.rejects(api.get('/api/v1/test'), { code: 'NETWORK_ERROR' });
  });
});

test("서버 주소가 '/'(개발 프록시)면 임시 API를 쓰지 않는다", async () => {
  assert.equal((await loadClient(true, '/')).shouldUseMockApi(), false);
});
