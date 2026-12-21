/**
 * 지원자별 최종 판정 변경(GROUP-08, REC-ADMIN-18). 서류 평가 목록의 행에서 고르고 저장한다.
 * 기수 전체 확정·확정 후 잠금은 백엔드 API가 없어 다루지 않는다.
 */
import { isApiError } from '@/shared/api/apiError';
import { errorCodeLine, formatApiError } from '@/shared/lib/formatApiError';

import type { ApplicationStatus, EvaluationDecision } from './types';

/** 최종 평가 필터 순서(미정 / 합격 / 보류 / 불합격). 행에서 고르는 선택지는 SELECTABLE_DECISIONS다. */
export const FINAL_DECISION_OPTIONS: readonly EvaluationDecision[] = [
  'PENDING',
  'PASS',
  'HOLD',
  'FAIL',
];

export const FINAL_DECISION_SAVED_MESSAGE = '최종 판정을 저장했습니다.';

/** 저장 실패 안내(명세 §5.7·§8). 어느 경우에도 선택값은 서버 값으로 되돌리고 목록을 다시 읽는다. */
export interface FinalDecisionFailureNotice {
  message: string;
}

export function finalDecisionFailureNoticeOf(
  error: unknown,
  applicantStatus: ApplicationStatus,
): FinalDecisionFailureNotice {
  const code = isApiError(error) ? error.code : null;
  // 화면이 고른 문구에도 오류 코드·상태 줄을 붙인다(R10-11).
  const withCode = (message: string): string => {
    const line = errorCodeLine(error);
    return line ? `${message}\n\n오류: ${line}` : message;
  };
  if (code === 'ACCESS_DENIED') {
    return { message: withCode('최종 판정을 저장할 권한이 없습니다.') };
  }
  if (code === 'APPLICATION_NOT_FOUND') {
    return { message: withCode('지원서를 찾을 수 없습니다. 목록에서 다시 확인해 주세요.') };
  }
  if (code === 'INVALID_INPUT_VALUE') {
    // 서버는 DRAFT 거절과 값 오류를 같은 코드로 준다. 화면이 아는 지원서 상태로 문구를 고른다.
    return applicantStatus === 'DRAFT'
      ? { message: withCode('제출을 마친 지원서만 최종 판정을 저장할 수 있습니다.') }
      : { message: withCode('고른 판정이 올바르지 않습니다. 다시 골라 주세요.') };
  }
  // 시간 초과·연결 실패는 이미 저장됐을 수 있어 공통 문구(반영 여부 확인 안내)를 그대로 쓴다(R10-3).
  return {
    message:
      isApiError(error) && error.status > 0
        ? withCode('최종 판정을 저장하지 못했습니다. 다시 시도해 주세요.')
        : formatApiError(error),
  };
}
