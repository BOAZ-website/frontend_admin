import { isApiError } from '@/shared/api/apiError';

const COMMON_MESSAGE = '요청을 처리하지 못했습니다.';

/** 사용자에게 보여 줄 API 오류 문구를 만든다. 서버 문구 + 빈 줄 + `오류: <코드> (<HTTP 상태>)`. */
export function formatApiError(error: unknown): string {
  if (isApiError(error)) {
    // 상태 0은 실제 HTTP 상태가 아니라(연결 실패·시간 초과) 숫자를 붙이지 않는다.
    const status = error.status === 0 ? '' : ` (${error.status})`;
    return `${error.message}\n\n오류: ${error.code}${status}`;
  }
  if (error instanceof Error) return `${COMMON_MESSAGE}\n\n오류: ${error.name}`;
  return COMMON_MESSAGE;
}
