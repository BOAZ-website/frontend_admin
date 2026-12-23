/**
 * 화면이 백엔드 API를 호출할 때 쓰는 클라이언트. 화면은 이 파일의 api·ApiError만 가져다 쓴다.
 *   · VITE_API_BASE_URL이 있으면 그 서버로 fetch 요청을 보낸다.
 *   · 개발 모드이고 주소가 없으면 MSW가 같은 출처의 요청을 임시 API로 넘긴다.
 * 운영 빌드에는 임시 API를 포함하지 않는다.
 */
import { ApiError, type HttpMethod } from './apiError';
import { invalidApiResponse } from './responseData';

export { ApiError };

/** 실제 관리자 인증의 Access Token. 브라우저 저장소에는 남기지 않는다. */
let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

const REQUEST_TIMEOUT_MS = 10_000;
/** 파일을 올리는 요청(FormData)의 제한 시간. 5MB 이미지는 느린 망에서 10초를 넘기므로 길게 둔다. */
const UPLOAD_TIMEOUT_MS = 120_000;

interface ApiRequest {
  method: HttpMethod;
  path: string;
  /** JSON으로 보낼 값. FormData면 multipart/form-data로 그대로 보낸다. */
  body?: unknown;
}

function apiBaseUrl(): string | undefined {
  const value = import.meta.env?.VITE_API_BASE_URL;
  return value ? value.replace(/\/+$/, '') : undefined;
}

/** 개발 모드이고 서버 주소가 없으면 MSW가 요청을 받아 임시 API로 넘긴다. 운영 빌드에서는 항상 false. */
export function shouldUseMockApi(): boolean {
  return import.meta.env?.DEV === true && apiBaseUrl() === undefined;
}

/** 서버 오류 응답 본문에서 오류 코드와 문구를 읽는다. 형식이 다르면 상태 코드로 기본 문구를 만든다. */
async function toApiError(response: Response): Promise<ApiError> {
  const fallback =
    '요청을 처리하지 못했습니다. 잠시 후 다시 시도하고, 계속되면 서비스운영팀에 문의해 주세요.';
  try {
    // 백엔드 공통 오류 응답은 error_code를 쓴다. 옛 임시 API 모양(code)도 읽는다.
    const data = (await response.json()) as {
      error_code?: unknown;
      code?: unknown;
      message?: unknown;
      data?: unknown;
    };
    const code = data.error_code ?? data.code;
    return new ApiError(
      response.status,
      typeof code === 'string' ? code : 'HTTP_ERROR',
      typeof data.message === 'string' ? data.message : fallback,
      data.data ?? null,
    );
  } catch {
    return new ApiError(response.status, 'HTTP_ERROR', fallback);
  }
}

async function sendRequest(baseUrl: string, { method, path, body }: ApiRequest): Promise<Response> {
  // FormData(multipart)는 브라우저가 경계(boundary)를 넣은 Content-Type을 직접 붙이므로 헤더를 적지 않는다.
  const isJson = body !== undefined && !(body instanceof FormData);
  const headers: Record<string, string> = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  if (!shouldUseMockApi() && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: isJson ? JSON.stringify(body) : (body as FormData | undefined),
      credentials: 'include',
      signal: AbortSignal.timeout(
        body instanceof FormData ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
      ),
    });
  } catch (error) {
    // 시간이 지나 끊은 쓰기 요청은 서버가 이미 저장했을 수 있다. 다시 누르면 같은 항목이 두 번 생길 수 있어 따로 알린다.
    if (error instanceof DOMException && error.name === 'TimeoutError' && method !== 'GET') {
      throw new ApiError(
        0,
        'TIMEOUT',
        '응답이 늦어 처리됐는지 확인하지 못했습니다. 다시 누르기 전에 화면에서 반영됐는지 확인해 주세요.',
      );
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      '연결하지 못했습니다. 잠시 후 다시 시도하고, 계속되면 서비스운영팀에 문의해 주세요. 저장·삭제였다면 다시 하기 전에 반영됐는지 확인해 주세요.',
    );
  }
  return response;
}

async function readResponse<T>(response: Response, method: HttpMethod): Promise<T> {
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  try {
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  } catch {
    // 조회는 반영된 것이 없으니 읽기 실패로 알린다.
    if (method === 'GET') throw invalidApiResponse('read');
    // 2xx 뒤 본문만 못 읽은 경우라 서버는 이미 처리했을 수 있다. 다시 시도하라고 하지 않는다.
    throw new ApiError(
      response.status,
      'HTTP_ERROR',
      '처리 결과를 확인하지 못했습니다. 다시 누르기 전에 화면에서 반영됐는지 확인해 주세요. 계속되면 서비스운영팀에 문의해 주세요.',
    );
  }
}

/** 임시 API를 다시 켜는 동안 요청을 붙잡아 두는 약속. 켜지기 전 요청이 개발 서버로 새어 404가 나지 않게 한다. */
let mockApiReady: Promise<unknown> = Promise.resolve();

/** 임시 API가 다시 켜질 때까지(실패해도) 새 요청을 기다리게 한다. 임시 API 쪽(`mock/browser.ts`)만 부른다. */
export function holdMockRequests(ready: Promise<unknown>): void {
  mockApiReady = ready.catch(() => undefined);
}

/** 서비스 워커가 이 탭을 잊었을 때 다시 켜는 함수. 임시 API 쪽(`mock/browser.ts`)이 넣는다. */
let restartMockApi: (() => Promise<void>) | undefined;

export function setMockApiRestart(restart: () => Promise<void>): void {
  restartMockApi = restart;
}

/** 임시 API는 늘 JSON이나 본문 없는 204로 답한다. 그 밖의 응답(화면 HTML 200, 404)은 요청이 개발 서버로 샌 것이다. */
function isMockResponse(response: Response): boolean {
  return (
    response.status === 204 ||
    (response.headers.get('content-type') ?? '').includes('application/json')
  );
}

/** 임시 API로 보낸다. 개발 서버로 샜으면 임시 API를 다시 켜고 한 번 더 보낸다(개발 서버는 아무것도 저장하지 않으므로 쓰기 요청도 안전하다). */
async function sendMockRequest(request: ApiRequest): Promise<Response> {
  await mockApiReady;
  const response = await sendRequest('', request);
  if (isMockResponse(response) || !restartMockApi) return response;
  // 다시 연결하지 못한 원인은 임시 API 쪽(restartIfForgotten)이 콘솔에 남긴다.
  holdMockRequests(restartMockApi());
  await mockApiReady;
  const retried = await sendRequest('', request);
  if (isMockResponse(retried)) return retried;
  throw new ApiError(
    0,
    'MOCK_API_DISCONNECTED',
    '임시 API에 연결되지 않았습니다. 페이지를 새로고침해 주세요.',
  );
}

async function apiRequest<T = unknown>(request: ApiRequest): Promise<T> {
  const baseUrl = apiBaseUrl();
  if (baseUrl === undefined && !shouldUseMockApi()) {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      '서버 주소가 설정되지 않아 요청을 보낼 수 없습니다. 서비스운영팀에 문의해 주세요.',
    );
  }
  const response =
    baseUrl === undefined ? await sendMockRequest(request) : await sendRequest(baseUrl, request);
  return readResponse<T>(response, request.method);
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
  delete: <T>(path: string, body?: unknown) => apiRequest<T>({ method: 'DELETE', path, body }),
};
