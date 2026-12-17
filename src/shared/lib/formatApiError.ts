import { isApiError } from '@/shared/api/apiError';

const COMMON_MESSAGE = '요청을 처리하지 못했습니다.';

/**
 * 오류 코드와 HTTP 상태만 담은 한 줄. 예: `INTERNAL_SERVER_ERROR (500)`.
 * 상태 0은 실제 HTTP 상태가 아니라(연결 실패·시간 초과) 숫자를 붙이지 않는다.
 * API 오류가 아닌 Error는 이름만 쓰고(메시지에는 회원 정보가 섞일 수 있음), 그 밖의 값은 null.
 */
export function errorCodeLine(error: unknown): string | null {
  if (isApiError(error)) return error.status === 0 ? error.code : `${error.code} (${error.status})`;
  if (error instanceof Error) return error.name;
  return null;
}

/** 사용자에게 보여 줄 API 오류 문구를 만든다. 서버 문구 + 빈 줄 + `오류: <코드> (<HTTP 상태>)`. */
export function formatApiError(error: unknown): string {
  const line = errorCodeLine(error);
  if (line === null) return COMMON_MESSAGE;
  const message = isApiError(error) ? error.message : COMMON_MESSAGE;
  return `${message}\n\n오류: ${line}`;
}
