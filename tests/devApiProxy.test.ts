import assert from 'node:assert/strict';
import test from 'node:test';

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
