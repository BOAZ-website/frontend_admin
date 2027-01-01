import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import test from 'node:test';

import { resolveConfig, type ProxyOptions } from 'vite';

import { resolveDevApiProxyTarget } from '../scripts/dev-api-proxy';

test('값이 없으면 프록시를 켜지 않는다', () => {
  assert.equal(resolveDevApiProxyTarget(undefined), undefined);
  assert.equal(resolveDevApiProxyTarget(''), undefined);
  assert.equal(resolveDevApiProxyTarget('  '), undefined);
});

test('dev 서버와 로컬 서버는 허용하고 origin만 쓴다', () => {
  assert.equal(
    resolveDevApiProxyTarget('https://dev.bigdataboaz.com/'),
    'https://dev.bigdataboaz.com',
  );
  assert.equal(resolveDevApiProxyTarget('http://localhost:8080'), 'http://localhost:8080');
  assert.equal(resolveDevApiProxyTarget('http://127.0.0.1:8080/api'), 'http://127.0.0.1:8080');
});

test('운영 주소, 비슷한 호스트, http dev, 잘못된 URL은 거절한다', () => {
  for (const value of [
    'https://api.bigdataboaz.com',
    'https://dev.bigdataboaz.com.evil.com',
    'https://dev.bigdataboaz.com@api.bigdataboaz.com',
    'http://dev.bigdataboaz.com',
    'ftp://localhost',
    'dev.bigdataboaz.com',
    'localhost:8080',
  ]) {
    assert.throws(() => resolveDevApiProxyTarget(value), /DEV_API_PROXY_TARGET/, value);
  }
});

// 셸 환경 변수가 .env 파일보다 우선하므로 개발자의 .env.local 값과 무관하다.
function loadConfig(target: string, command: 'serve' | 'build' = 'serve') {
  process.env.DEV_API_PROXY_TARGET = target;
  const configFile = path.resolve(import.meta.dirname, '../vite.config.ts');
  return resolveConfig({ configFile, logLevel: 'silent' }, command);
}

test('프록시는 개발 서버에서만 켜고, 값을 비우면 원래 서버 주소로 되돌린다', async () => {
  process.env.VITE_API_BASE_URL = 'https://original.invalid';

  const on = await loadConfig('http://localhost:8080');
  assert.equal(on.env.VITE_API_BASE_URL, '/');
  const proxy = on.server.proxy?.['/api'] as ProxyOptions;
  assert.equal(proxy.target, 'http://localhost:8080');

  const removed: string[] = [];
  const server = new EventEmitter();
  proxy.configure?.(server as never, proxy);
  server.emit('proxyReq', { removeHeader: (name: string) => removed.push(name) });
  assert.deepEqual(removed, ['origin']);

  const off = await loadConfig('');
  assert.equal(off.env.VITE_API_BASE_URL, 'https://original.invalid');
  assert.equal(off.server.proxy, undefined);

  const build = await loadConfig('http://localhost:8080', 'build');
  assert.equal(build.env.VITE_API_BASE_URL, 'https://original.invalid');
  assert.equal(build.server.proxy, undefined);
});
