import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError, isApiError, isResultUnknownError } from '../src/shared/api/apiError';

const error = new ApiError(403, 'ACCESS_DENIED', '권한 없음');

test('조건 없이 ApiError면 참이다', () => {
  assert.equal(isApiError(error), true);
});

test('상태만 확인한다', () => {
  assert.equal(isApiError(error, { status: 403 }), true);
  assert.equal(isApiError(error, { status: 401 }), false);
});

test('오류 코드만 확인한다', () => {
  assert.equal(isApiError(error, { code: 'ACCESS_DENIED' }), true);
  assert.equal(isApiError(error, { code: 'TOKEN_NOT_FOUND' }), false);
});

test('상태와 코드를 둘 다 주면 둘 다 맞아야 한다', () => {
  assert.equal(isApiError(error, { status: 403, code: 'ACCESS_DENIED' }), true);
  assert.equal(isApiError(error, { status: 403, code: 'TOKEN_NOT_FOUND' }), false);
  assert.equal(isApiError(error, { status: 401, code: 'ACCESS_DENIED' }), false);
});

test('상태 0(연결 실패)도 status로 확인할 수 있다', () => {
  assert.equal(isApiError(new ApiError(0, 'NETWORK_ERROR', ''), { status: 0 }), true);
});

test('ApiError가 아닌 값은 거짓이다', () => {
  for (const value of [
    new Error('x'),
    { status: 403, code: 'ACCESS_DENIED' },
    'x',
    null,
    undefined,
  ]) {
    assert.equal(isApiError(value), false);
    assert.equal(isApiError(value, { status: 403 }), false);
  }
});

test('결과를 알 수 없는 오류: 시간 초과, 연결 실패, 2xx 본문 해석 실패', () => {
  assert.equal(isResultUnknownError(new ApiError(0, 'TIMEOUT', '')), true);
  assert.equal(isResultUnknownError(new ApiError(0, 'NETWORK_ERROR', '')), true);
  assert.equal(isResultUnknownError(new ApiError(201, 'HTTP_ERROR', '')), true);
  assert.equal(isResultUnknownError(new ApiError(200, 'HTTP_ERROR', '')), true);
  assert.equal(isResultUnknownError(new ApiError(500, 'HTTP_ERROR', '')), false);
  assert.equal(isResultUnknownError(new ApiError(502, 'SERVER_ERROR', '')), true);
  assert.equal(isResultUnknownError(new ApiError(503, 'HTTP_ERROR', '')), true);
  assert.equal(isResultUnknownError(new ApiError(504, 'HTTP_ERROR', '')), true);
  assert.equal(isResultUnknownError(new ApiError(501, 'HTTP_ERROR', '')), false);
  assert.equal(isResultUnknownError(new ApiError(500, 'SERVER_ERROR', '')), false);
  assert.equal(isResultUnknownError(new ApiError(400, 'INVALID_INPUT_VALUE', '')), false);
  assert.equal(isResultUnknownError(new Error('x')), false);
});
