export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** API 오류 응답. HTTP 상태 코드, 오류 코드, 사용자에게 보여줄 문구를 담는다. 실제 서버와 임시 API가 같은 형식을 쓴다. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** 실패 응답의 data. 대부분 null이고, 일부 오류만 값을 담는다(ATT-05 진행 반기, ATT-19 member_ids). */
  readonly data: unknown;

  constructor(status: number, code: string, message: string, data: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

/** 받은 값이 `ApiError`인지 판별한다. `status`·`code`를 주면 그 값과도 같은지 확인한다. */
export function isApiError(
  error: unknown,
  opts?: { status?: number; code?: string },
): error is ApiError {
  if (!(error instanceof ApiError)) return false;
  if (opts?.status !== undefined && error.status !== opts.status) return false;
  if (opts?.code !== undefined && error.code !== opts.code) return false;
  return true;
}

/**
 * 요청을 보낸 뒤 서버 처리 결과를 알 수 없는 오류인지. 시간 초과, 연결 실패, 2xx 응답 본문을 읽지 못한 경우, 게이트웨이 오류(502·503·504)다.
 * 이때는 서버가 이미 처리했을 수 있으므로 화면 목록을 다시 불러와 반영 여부를 보여 준다.
 */
export function isResultUnknownError(error: unknown): error is ApiError {
  return (
    isApiError(error, { code: 'TIMEOUT' }) ||
    isApiError(error, { code: 'NETWORK_ERROR' }) ||
    (isApiError(error, { code: 'HTTP_ERROR' }) && error.status >= 200 && error.status < 300) ||
    // 게이트웨이가 본문에 error_code를 담아 보내도 서버 처리 여부는 알 수 없다.
    (isApiError(error) && [502, 503, 504].includes(error.status))
  );
}
