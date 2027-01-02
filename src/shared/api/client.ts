/**
 * 화면이 백엔드 API를 호출할 때 쓰는 클라이언트. 화면은 이 파일의 api·ApiError만 가져다 쓴다.
 *   · VITE_API_BASE_URL이 있으면 그 서버로 fetch 요청을 보낸다.
 *   · 개발 모드이고 주소가 없으면 MSW가 같은 출처의 요청을 임시 API로 넘긴다.
 *   · 섞는 모드(mixedMode.ts)면 조회는 지금 화면, 쓰기는 경로를 보고 요청마다 둘 중 한 곳으로 보낸다.
 * 운영 빌드에는 임시 API를 포함하지 않는다.
 */
import { ApiError, isApiError, type HttpMethod } from './apiError';
import { getCurrentPage, isMixedMode, isMockTarget } from './mixedMode';
import { invalidApiResponse, responseData } from './responseData';
import { readTokenClaims } from './tokenClaims';

export { ApiError };

/** 실제 관리자 인증의 Access Token. 브라우저 저장소에는 남기지 않는다. */
let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** 열린 탭에서 로그인이 끝났을 때(갱신 거절, 다른 계정으로 바뀜) 부르는 함수. App이 넣는다. */
let onSessionEnded: ((error: ApiError) => void) | null = null;

export function setSessionEndedHandler(handler: ((error: ApiError) => void) | null): void {
  onSessionEnded = handler;
}

/** 관리자 Access Token을 다시 받는 경로. Refresh Token 쿠키로 확인한다. */
export const ADMIN_REFRESH_PATH = '/api/v1/auth/admin/refresh';

const REQUEST_TIMEOUT_MS = 10_000;
/** 파일을 올리는 요청(FormData)의 제한 시간. 5MB 이미지는 느린 망에서 10초를 넘기므로 길게 둔다. */
const UPLOAD_TIMEOUT_MS = 120_000;

interface ApiRequest {
  method: HttpMethod;
  path: string;
  /** JSON으로 보낼 값. FormData면 multipart/form-data로 그대로 보낸다. */
  body?: unknown;
  /** Access Token을 붙이지 않는다. 갱신 요청에 만료된 토큰을 붙이면 서버가 쿠키를 보기 전에 거절한다. */
  isAnonymous?: boolean;
}

function apiBaseUrl(): string | undefined {
  const value = import.meta.env?.VITE_API_BASE_URL;
  return value ? value.replace(/\/+$/, '') : undefined;
}

/** 개발 모드이고 서버 주소가 없으면 MSW가 요청을 받아 임시 API로 넘긴다. 운영 빌드에서는 항상 false. */
export function shouldUseMockApi(): boolean {
  return import.meta.env?.DEV === true && apiBaseUrl() === undefined;
}

/**
 * 임시 API 요청 경로 앞에 붙이는 값. 섞는 모드는 `/api`가 실제 서버로 프록시되므로, 서비스 워커가 이 탭을 잊어도
 * 임시 API의 쓰기 요청이 실제 서버로 새지 않게 프록시하지 않는 경로를 쓴다.
 */
export function mockBaseUrl(): string {
  return isMixedMode() ? '/__mock' : '';
}

/** 임시 API가 받은 경로에서 mockBaseUrl()을 떼어 라우트가 아는 `/api/v1/...`로 되돌린다. */
export function withoutMockBase(path: string): string {
  return path.slice(mockBaseUrl().length);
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

async function sendRequest(
  baseUrl: string,
  { method, path, body, isAnonymous = false }: ApiRequest,
): Promise<Response> {
  // FormData(multipart)는 브라우저가 경계(boundary)를 넣은 Content-Type을 직접 붙이므로 헤더를 적지 않는다.
  const isJson = body !== undefined && !(body instanceof FormData);
  const headers: Record<string, string> = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  if (!shouldUseMockApi() && accessToken && !isAnonymous)
    headers.Authorization = `Bearer ${accessToken}`;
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
async function sendMockRequest(apiRequest: ApiRequest): Promise<Response> {
  const request = { ...apiRequest, isAnonymous: true };
  await mockApiReady;
  const response = await sendRequest(mockBaseUrl(), request);
  if (isMockResponse(response) || !restartMockApi) return response;
  // 다시 연결하지 못한 원인은 임시 API 쪽(restartIfForgotten)이 콘솔에 남긴다.
  holdMockRequests(restartMockApi());
  await mockApiReady;
  const retried = await sendRequest(mockBaseUrl(), request);
  if (isMockResponse(retried)) return retried;
  throw new ApiError(
    0,
    'MOCK_API_DISCONNECTED',
    '임시 API에 연결되지 않았습니다. 페이지를 새로고침해 주세요.',
  );
}

/** 갱신을 서버가 거절한 오류인지. 404는 토큰 주인 계정이 삭제된 경우다. 그 밖의 오류는 일시 장애로 본다. */
function isRefreshRejected(error: unknown): boolean {
  return (
    isApiError(error, { status: 401 }) ||
    isApiError(error, { status: 403 }) ||
    isApiError(error, { code: 'ADMIN_NOT_FOUND' })
  );
}

function isSameAccount(tokenA: string, tokenB: string): boolean {
  const accountId = readTokenClaims(tokenA)?.sub;
  return accountId !== undefined && accountId === readTokenClaims(tokenB)?.sub;
}

/** 화면이 요청 오류를 먼저 알린 뒤에 부른다. 그 사이 로그아웃했거나 다시 로그인했으면 부르지 않는다. */
function notifySessionEnded(expiredToken: string, error: ApiError): void {
  setTimeout(() => {
    if (accessToken === expiredToken) onSessionEnded?.(error);
  });
}

async function requestNewToken(baseUrl: string, expiredToken: string): Promise<void> {
  let newToken: unknown;
  try {
    const response = await sendRequest(baseUrl, {
      method: 'POST',
      path: ADMIN_REFRESH_PATH,
      isAnonymous: true,
    });
    newToken = responseData<{ access_token?: unknown } | null>(
      await readResponse(response, 'POST'),
    )?.access_token;
    if (typeof newToken !== 'string' || !readTokenClaims(newToken)) throw invalidApiResponse();
  } catch (error) {
    if (isRefreshRejected(error)) {
      const ended = new ApiError(
        401,
        'SESSION_EXPIRED',
        '로그인이 만료되어 요청을 처리하지 못했습니다. 다시 로그인해 주세요.',
      );
      notifySessionEnded(expiredToken, ended);
      throw ended;
    }
    // 원래 요청은 401로 거절돼 반영되지 않았다. 갱신의 시간 초과를 그대로 던지면 저장 결과를 모르는 오류로 읽히므로 바꿔 던진다.
    throw new ApiError(
      0,
      'TOKEN_REFRESH_FAILED',
      '로그인 상태를 확인하지 못해 요청을 처리하지 않았습니다. 잠시 후 다시 시도해 주세요.',
    );
  }
  // 기다리는 사이 로그아웃했거나 다시 로그인했으면 늦게 온 토큰을 버린다.
  if (accessToken !== expiredToken) return;
  // 쿠키는 모든 탭이 함께 쓴다. 다른 탭에서 다른 계정으로 로그인했으면 그 계정의 토큰이 오므로 쓰지 않는다.
  if (!isSameAccount(expiredToken, newToken)) {
    const changed = new ApiError(
      401,
      'SESSION_ACCOUNT_CHANGED',
      '다른 탭에서 다른 계정으로 로그인되어 요청을 처리하지 않았습니다. 다시 로그인해 주세요.',
    );
    notifySessionEnded(expiredToken, changed);
    throw changed;
  }
  accessToken = newToken;
}

/** 진행 중인 갱신. 같은 토큰으로 거절된 요청들은 갱신 하나를 함께 기다린다. */
let refreshing: { token: string; done: Promise<void> } | null = null;

function refreshAccessToken(baseUrl: string, expiredToken: string): Promise<void> {
  if (refreshing?.token === expiredToken) return refreshing.done;
  const current = {
    token: expiredToken,
    done: requestNewToken(baseUrl, expiredToken).finally(() => {
      if (refreshing === current) refreshing = null;
    }),
  };
  refreshing = current;
  return current.done;
}

async function isTokenRejected(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  const { code } = await toApiError(response.clone());
  return code === 'EXPIRED_TOKEN' || code === 'INVALID_TOKEN';
}

/**
 * 실제 서버로 보낸다. 토큰이 거절되면(401) 한 번 갱신하고 한 번만 다시 보낸다.
 * 토큰 거절은 서버가 처리하기 전이라 쓰기 요청도 두 번 반영되지 않는다. 시간 초과와 5xx는 다시 보내지 않는다.
 */
async function sendServerRequest(baseUrl: string, request: ApiRequest): Promise<Response> {
  const sentToken = accessToken;
  const response = await sendRequest(baseUrl, request);
  if (sentToken === null || !(await isTokenRejected(response))) return response;
  if (accessToken === sentToken) await refreshAccessToken(baseUrl, sentToken);
  // 그 사이 로그아웃했거나 다른 계정으로 로그인했으면 이전 계정의 요청을 보내지 않는다.
  if (accessToken === null || !isSameAccount(sentToken, accessToken)) return response;
  return sendRequest(baseUrl, request);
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
  // shortcut: 조회는 보내는 순간의 화면으로 나눠, 저장한 뒤 다시 불러오기 전에 화면을 옮기면 그 조회가 다른 곳으로 간다. 모든 화면을 연동하면 섞는 모드와 함께 지운다.
  const response =
    baseUrl === undefined ||
    (isMixedMode() && isMockTarget(getCurrentPage(), request.method, request.path))
      ? await sendMockRequest(request)
      : await sendServerRequest(baseUrl, request);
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
