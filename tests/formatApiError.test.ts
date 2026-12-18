import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '../src/shared/api/apiError';
import { errorCodeLine, formatApiError, toLoadFailure } from '../src/shared/lib/formatApiError';

const COMMON = '요청을 처리하지 못했습니다.';

test('ApiError는 서버 문구 + 빈 줄 + 오류 코드와 HTTP 상태를 보인다', () => {
  const error = new ApiError(409, 'SEMESTER_LOCKED', '이미 확정된 반기는 바꿀 수 없습니다.');
  assert.equal(
    formatApiError(error),
    '이미 확정된 반기는 바꿀 수 없습니다.\n\n오류: SEMESTER_LOCKED (409)',
  );
});

test('HTTP_ERROR는 상태 숫자를 함께 보인다', () => {
  const error = new ApiError(500, 'HTTP_ERROR', '서버 응답 형식이 올바르지 않습니다.');
  assert.equal(
    formatApiError(error),
    '서버 응답 형식이 올바르지 않습니다.\n\n오류: HTTP_ERROR (500)',
  );
});

test('NETWORK_ERROR는 상태 0을 적지 않는다', () => {
  const error = new ApiError(0, 'NETWORK_ERROR', '서버에 연결하지 못했습니다.');
  assert.equal(formatApiError(error), '서버에 연결하지 못했습니다.\n\n오류: NETWORK_ERROR');
});

test('TIMEOUT은 상태 0을 적지 않고 저장 여부 확인 안내를 유지한다', () => {
  const message =
    '서버 응답이 늦어 저장 결과를 확인하지 못했습니다. 목록에서 저장됐는지 먼저 확인해 주세요.';
  assert.equal(formatApiError(new ApiError(0, 'TIMEOUT', message)), `${message}\n\n오류: TIMEOUT`);
});

test('ApiError가 아닌 Error는 공통 문구 + 오류 이름만 보이고 메시지는 숨긴다', () => {
  assert.equal(formatApiError(new TypeError('회원 홍길동 정보')), `${COMMON}\n\n오류: TypeError`);
});

test('Error가 아닌 값은 공통 문구만 보인다', () => {
  assert.equal(formatApiError('문자열'), COMMON);
  assert.equal(formatApiError(undefined), COMMON);
  assert.equal(formatApiError({ message: '객체' }), COMMON);
});

test('errorCodeLine은 서버 문구와 "오류:" 없이 코드와 HTTP 상태만 보인다', () => {
  assert.equal(
    errorCodeLine(new ApiError(500, 'INTERNAL_SERVER_ERROR', '서버 오류가 발생했습니다.')),
    'INTERNAL_SERVER_ERROR (500)',
  );
});

test('errorCodeLine은 상태 0(연결 실패)에 숫자와 구분자를 붙이지 않는다', () => {
  assert.equal(
    errorCodeLine(new ApiError(0, 'NETWORK_ERROR', '서버에 연결하지 못했습니다.')),
    'NETWORK_ERROR',
  );
});

test('errorCodeLine은 Error면 이름만, Error가 아니면 null', () => {
  assert.equal(errorCodeLine(new TypeError('회원 홍길동 정보')), 'TypeError');
  assert.equal(errorCodeLine('문자열 오류'), null);
});

test('toLoadFailure는 403 ApiError를 권한 없음으로 요약한다', () => {
  assert.deepEqual(toLoadFailure(new ApiError(403, 'FORBIDDEN', '권한이 없습니다.')), {
    isForbidden: true,
    codeLine: 'FORBIDDEN (403)',
  });
});

test('toLoadFailure는 403이 아닌 ApiError는 권한 없음으로 보지 않는다', () => {
  assert.deepEqual(toLoadFailure(new ApiError(500, 'INTERNAL_SERVER_ERROR', '서버 오류')), {
    isForbidden: false,
    codeLine: 'INTERNAL_SERVER_ERROR (500)',
  });
});

test('toLoadFailure는 API 오류가 아닌 Error는 이름만 코드 줄로 쓴다', () => {
  assert.deepEqual(toLoadFailure(new TypeError('x')), {
    isForbidden: false,
    codeLine: 'TypeError',
  });
});

test('toLoadFailure는 오류가 없으면 null, 문자열 같은 거짓이 아닌 값은 코드 줄 없는 요약', () => {
  assert.equal(toLoadFailure(null), null);
  assert.equal(toLoadFailure(undefined), null);
  assert.equal(toLoadFailure(''), null);
  assert.deepEqual(toLoadFailure('x'), { isForbidden: false, codeLine: null });
});
