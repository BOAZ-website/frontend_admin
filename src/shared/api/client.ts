/**
 * 화면이 백엔드 API를 호출할 때 쓰는 클라이언트. 화면은 이 파일의 api·ApiError만 가져다 쓴다.
 *   · VITE_API_BASE_URL이 있으면 그 서버로 fetch 요청을 보낸다.
 *   · 개발 모드이고 주소가 없으면 MSW가 같은 출처의 요청을 임시 API로 넘긴다.
 * 운영 빌드에는 임시 API를 포함하지 않는다.
 */
import { ApiError, type HttpMethod } from './apiError';

export { ApiError, type HttpMethod };

const REQUEST_TIMEOUT_MS = 10_000;

interface ApiRequest {
  method: HttpMethod;
  path: string;
  body?: unknown;
}

function apiBaseUrl(): string | undefined {
  const value = import.meta.env?.VITE_API_BASE_URL as string | undefined;
  return value ? value.replace(/\/+$/, '') : undefined;
}

/** 서버 오류 응답 본문에서 오류 코드와 문구를 읽는다. 형식이 다르면 상태 코드로 기본 문구를 만든다. */
async function toApiError(response: Response): Promise<ApiError> {
  const fallback = `요청을 처리하지 못했습니다. (${response.status})`;
  try {
    // 백엔드 공통 오류 응답은 error_code를 쓴다. 옛 임시 API 모양(code)도 읽는다.
    const data = (await response.json()) as {
      error_code?: unknown;
      code?: unknown;
      message?: unknown;
    };
    const code = data.error_code ?? data.code;
    return new ApiError(
      response.status,
      typeof code === 'string' ? code : 'HTTP_ERROR',
      typeof data.message === 'string' ? data.message : fallback,
    );
  } catch {
    return new ApiError(response.status, 'HTTP_ERROR', fallback);
  }
}

async function requestServer<T>(baseUrl: string, { method, path, body }: ApiRequest): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    );
  }
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  try {
    const result: unknown = text ? JSON.parse(text) : undefined;
    // MSW 어댑터의 포장만 벗긴다. 기존 라우트의 응답 포장은 각 API 함수가 처리한다.
    if (import.meta.env.DEV && !baseUrl) {
      if (typeof result !== 'object' || result === null || !('data' in result)) {
        throw new Error('임시 API 응답에 data가 없음');
      }
      return result.data as T;
    }
    return result as T;
  } catch {
    throw new ApiError(response.status, 'INVALID_RESPONSE', '서버 응답 형식이 올바르지 않습니다.');
  }
}

export async function apiRequest<T = unknown>(request: ApiRequest): Promise<T> {
  const baseUrl = apiBaseUrl();
  if (!baseUrl && !import.meta.env.DEV) {
    throw new ApiError(0, 'NO_API_BASE_URL', '서버 주소가 없습니다.');
  }
  return requestServer<T>(baseUrl ?? '', request);
}

/** 경로에 쿼리 문자열을 붙인다. undefined·null·빈 문자열 값은 뺀다. */
export function withQuery(
  path: string,
  params: Readonly<Record<string, string | number | boolean | null | undefined>> = {},
): string {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export const api = {
  get: <T>(path: string) => apiRequest<T>({ method: 'GET', path }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>({ method: 'POST', path, body }),
  put: <T>(path: string, body?: unknown) => apiRequest<T>({ method: 'PUT', path, body }),
  patch: <T>(path: string, body?: unknown) => apiRequest<T>({ method: 'PATCH', path, body }),
  delete: <T>(path: string) => apiRequest<T>({ method: 'DELETE', path }),
};
