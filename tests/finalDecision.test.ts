import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FINAL_DECISION_OPTIONS,
  finalDecisionFailureNoticeOf,
} from '../src/pages/recruiting-evaluation/model/finalDecision';
import { ApiError } from '../src/shared/api/apiError';

test('최종 판정 선택지는 PASS·HOLD·FAIL·PENDING 네 가지다', () => {
  assert.deepEqual([...FINAL_DECISION_OPTIONS].sort(), ['FAIL', 'HOLD', 'PASS', 'PENDING']);
});

test('최종 판정 저장 실패는 오류 코드와 지원서 상태로 안내 문구를 고른다', () => {
  const notice = (error: unknown, status: 'SUBMITTED' | 'DRAFT' = 'SUBMITTED') =>
    finalDecisionFailureNoticeOf(error, status);
  assert.deepEqual(notice(new ApiError(403, 'ACCESS_DENIED', 'x')), {
    message: '최종 판정을 저장할 권한이 없습니다.\n\n오류: ACCESS_DENIED (403)',
  });
  assert.deepEqual(notice(new ApiError(404, 'APPLICATION_NOT_FOUND', 'x')), {
    message:
      '지원서를 찾을 수 없습니다. 목록에서 다시 확인해 주세요.\n\n오류: APPLICATION_NOT_FOUND (404)',
  });
  assert.deepEqual(notice(new ApiError(400, 'INVALID_INPUT_VALUE', 'x'), 'DRAFT'), {
    message:
      '제출을 마친 지원서만 최종 판정을 저장할 수 있습니다.\n\n오류: INVALID_INPUT_VALUE (400)',
  });
  assert.equal(
    notice(new ApiError(400, 'INVALID_INPUT_VALUE', 'x')).message,
    '고른 판정이 올바르지 않습니다. 다시 골라 주세요.\n\n오류: INVALID_INPUT_VALUE (400)',
  );
  assert.deepEqual(notice(new ApiError(0, 'NETWORK_ERROR', 'x')), {
    message: 'x\n\n오류: NETWORK_ERROR',
  });
  assert.deepEqual(notice(new ApiError(500, 'INTERNAL_SERVER_ERROR', 'x')), {
    message:
      '최종 판정을 저장하지 못했습니다. 다시 시도해 주세요.\n\n오류: INTERNAL_SERVER_ERROR (500)',
  });
});
