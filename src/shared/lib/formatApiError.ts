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

/** 읽기 실패 요약. `toLoadFailure(error)`로 만들고 `shared/ui/status/LoadFailureNotice`가 받는다. */
export interface LoadFailure {
  /** 403이면 true. 권한 안내만 보이고 다시 시도 버튼을 숨긴다. */
  isForbidden: boolean;
  /** 오류 코드와 HTTP 상태 한 줄. 없으면 null. */
  codeLine: string | null;
}

/** 읽기에 실패한 값을 LoadFailureNotice에 넘길 요약으로 바꾼다. 오류가 없으면(null·undefined 등 거짓 값) null. */
export function toLoadFailure(error: unknown): LoadFailure | null {
  if (!error) return null;
  return { isForbidden: isApiError(error, { status: 403 }), codeLine: errorCodeLine(error) };
}

/** 사용자에게 보여 줄 API 오류 문구를 만든다. 서버 문구 + 빈 줄 + `오류: <코드> (<HTTP 상태>)`. */
export function formatApiError(error: unknown): string {
  const line = errorCodeLine(error);
  if (line === null) return COMMON_MESSAGE;
  const message = isApiError(error) ? error.message : COMMON_MESSAGE;
  return `${message}\n\n오류: ${line}`;
}
