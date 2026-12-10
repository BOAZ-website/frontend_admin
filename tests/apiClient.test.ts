import assert from 'node:assert/strict';
import test from 'node:test';

import { createServer } from 'vite';

test('fetch 클라이언트는 JSON·204·오류를 처리하고 운영 모드의 주소 누락을 거절한다', async () => {
  const originalFetch = globalThis.fetch;
  for (const dev of [true, false]) {
    const server = await createServer({
      configFile: false,
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false },
      define: {
        'import.meta.env.DEV': JSON.stringify(dev),
        'import.meta.env.VITE_API_BASE_URL': '""',
      },
    });
    try {
      const { api } = await server.ssrLoadModule('/src/shared/api/client.ts');
      if (!dev) {
        globalThis.fetch = () => {
          throw new Error('fetch를 호출하면 안 됨');
        };
        await assert.rejects(api.get('/api/v1/test'), { code: 'NO_API_BASE_URL' });
        continue;
      }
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
      for (const value of [null, 'ok', [1, 2]]) {
        globalThis.fetch = async () => Response.json(value);
        assert.deepEqual(await api.get('/api/v1/test'), value);
      }
      globalThis.fetch = async () => new Response(null, { status: 204 });
      assert.equal(await api.delete('/api/v1/test'), undefined);
      globalThis.fetch = async () =>
        Response.json({ error_code: 'FORBIDDEN', message: '거절' }, { status: 403 });
      await assert.rejects(api.get('/api/v1/test'), {
        code: 'FORBIDDEN',
        status: 403,
        message: '거절',
      });
      globalThis.fetch = async () => new Response('<html>fallback</html>');
      await assert.rejects(api.get('/api/v1/test'), { code: 'INVALID_RESPONSE' });
      globalThis.fetch = async () => {
        throw new Error('연결 실패');
      };
      await assert.rejects(api.get('/api/v1/test'), { code: 'NETWORK_ERROR' });
    } finally {
      globalThis.fetch = originalFetch;
      await server.close();
    }
  }
});
