/**
 * 개발 서버에서 서류 평가 화면의 실패와 빈 목록을 재현한다. 데이터는 API가 주고, 이 파일은 요청을 가로채 실패만 만든다.
 */
import { ApiError } from '@/shared/api/apiError';

import type { PromoteUsersRequest, PromoteUsersResponse } from './types';

/**
 * 조회 실패, 빈 목록, 저장 실패를 재현하는 시나리오. 개발 서버 주소에 `?mockScenario=<값>`을 붙이면 적용된다.
 * 화면에 시험용 버튼을 두지 않으려고 주소로만 켠다.
 */
export type MockScenario =
  | 'applicants-error'
  | 'applicants-empty'
  | 'answers-error'
  | 'answers-not-found'
  | 'my-evaluation-error'
  | 'save-error'
  | 'save-denied'
  | 'save-not-found'
  | 'evaluations-error'
  | 'questions-error'
  | 'final-decision-error'
  | 'final-decision-denied'
  | 'final-decision-not-found'
  | 'promote-error'
  | 'promote-partial';

const MOCK_SCENARIOS: readonly MockScenario[] = [
  'applicants-error',
  'applicants-empty',
  'answers-error',
  'answers-not-found',
  'my-evaluation-error',
  'save-error',
  'save-denied',
  'save-not-found',
  'evaluations-error',
  'questions-error',
  'final-decision-error',
  'final-decision-denied',
  'final-decision-not-found',
  'promote-error',
  'promote-partial',
];

/** 주소의 쿼리 문자열에서 시나리오를 읽는다. 모르는 값이면 null. */
export function readMockScenario(search: string): MockScenario | null {
  const value = new URLSearchParams(search).get('mockScenario');
  return MOCK_SCENARIOS.find((scenario) => scenario === value) ?? null;
}

/** 시나리오 이름 앞부분. 화면이 보내는 요청 하나와 맞는다. */
type ScenarioRequest =
  | 'applicants'
  | 'answers'
  | 'my-evaluation'
  | 'save'
  | 'evaluations'
  | 'questions'
  | 'final-decision'
  | 'promote';

/** 이 요청을 실패시키는 시나리오면 그 오류를 던진다. 아니면 아무것도 하지 않는다. */
export function throwScenarioError(scenario: MockScenario | null, request: ScenarioRequest): void {
  if (scenario === 'promote-error' && request === 'promote') {
    // 부원 등록은 결과를 알 수 없는 서버 오류를 재현한다.
    throw new ApiError(500, 'INTERNAL_SERVER_ERROR', '서버 오류가 발생했습니다.');
  }
  if (scenario === `${request}-error`) {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    );
  }
  if (scenario === `${request}-denied`) {
    throw new ApiError(403, 'ACCESS_DENIED', '해당 리소스에 접근할 권한이 없습니다.');
  }
  if (scenario === `${request}-not-found`) {
    throw new ApiError(404, 'APPLICATION_NOT_FOUND', '지원서를 찾을 수 없습니다.');
  }
}

/** 'promote-partial': 첫 대상은 계정 없음으로 실패시키고 나머지만 실제로 등록한다. */
export async function promotePartially(
  { user_ids: [first, ...rest] }: PromoteUsersRequest,
  send: (request: PromoteUsersRequest) => Promise<PromoteUsersResponse>,
): Promise<PromoteUsersResponse> {
  const sent = rest.length > 0 ? await send({ user_ids: rest }) : { failed_user_ids: [] };
  return {
    failed_user_ids: [{ user_id: first, error_code: 'USER_NOT_FOUND' }, ...sent.failed_user_ids],
  };
}
