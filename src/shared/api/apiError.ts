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
