import assert from 'node:assert/strict';
import test from 'node:test';

import {
  promotePartially,
  readMockScenario,
  throwScenarioError,
} from '../src/pages/recruiting-evaluation/model/mockScenario';
import { ApiError } from '../src/shared/api/apiError';

const rejectsWith = (fn: () => void, status: number, code: string) =>
  assert.throws(
    fn,
    (error) => error instanceof ApiError && error.status === status && error.code === code,
  );

test('주소의 mockScenario 값은 정해진 시나리오만 읽는다', () => {
  assert.equal(readMockScenario('?mockScenario=applicants-error'), 'applicants-error');
  assert.equal(readMockScenario('?mockScenario=final-decision-denied'), 'final-decision-denied');
  assert.equal(readMockScenario('?mockScenario=unknown'), null);
  assert.equal(readMockScenario(''), null);
});

test('조회와 저장 시나리오는 맞는 요청만 네트워크 실패, 권한 없음, 지원서 없음으로 거절한다', () => {
  for (const request of [
    'applicants',
    'answers',
    'my-evaluation',
    'save',
    'evaluations',
    'questions',
    'final-decision',
  ] as const) {
    rejectsWith(() => throwScenarioError(`${request}-error`, request), 0, 'NETWORK_ERROR');
    assert.doesNotThrow(() => throwScenarioError(`${request}-error`, 'promote'));
    assert.doesNotThrow(() => throwScenarioError(null, request));
  }
  for (const request of ['save', 'final-decision'] as const) {
    rejectsWith(() => throwScenarioError(`${request}-denied`, request), 403, 'ACCESS_DENIED');
  }
  for (const request of ['answers', 'save', 'final-decision'] as const) {
    rejectsWith(
      () => throwScenarioError(`${request}-not-found`, request),
      404,
      'APPLICATION_NOT_FOUND',
    );
  }
  // 빈 목록은 실패가 아니다.
  assert.doesNotThrow(() => throwScenarioError('applicants-empty', 'applicants'));
});

test('부원 등록 시나리오는 서버 오류와 부분 실패를 재현한다', async () => {
  rejectsWith(() => throwScenarioError('promote-error', 'promote'), 500, 'INTERNAL_SERVER_ERROR');

  const sent: number[][] = [];
  const send = async ({ user_ids }: { user_ids: number[] }) => {
    sent.push(user_ids);
    return { failed_user_ids: [] };
  };
  const failed = [{ user_id: 1, error_code: 'USER_NOT_FOUND' }];
  assert.deepEqual((await promotePartially({ user_ids: [1, 2] }, send)).failed_user_ids, failed);
  assert.deepEqual((await promotePartially({ user_ids: [1] }, send)).failed_user_ids, failed);
  // 첫 대상은 서버로 보내지 않고, 남은 사람이 없으면 요청도 보내지 않는다.
  assert.deepEqual(sent, [[2]]);
});
