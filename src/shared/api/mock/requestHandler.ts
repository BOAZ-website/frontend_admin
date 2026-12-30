import { HttpResponse } from 'msw';

import { ApiError, type HttpMethod } from '../apiError';

const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const satisfies readonly HttpMethod[];

function isHttpMethod(method: string): method is (typeof methods)[number] {
  return (methods as readonly string[]).includes(method);
}

/**
 * MSW가 받은 요청 본문을 임시 API(mockRequest)에 넘길 값으로 읽는다.
 * multipart는 FormData 그대로 넘긴다(파트 변환은 mockTransport가 함). 그 밖의 본문은 JSON으로 읽는다.
 */
export async function readRequestBody(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
    return request.formData();
  }
  const text = await request.text();
  try {
    return text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    throw new ApiError(400, 'INVALID_REQUEST', '요청 형식이 올바르지 않습니다.');
  }
}

/**
 * 서비스 워커가 이 탭을 맡았는지(controller). 첫 방문은 워커가 켜진 직후 맡으므로 잠시 기다린다.
 * false면 요청이 임시 API를 거치지 않고 개발 서버로 간다(강력 새로고침 등).
 */
export function waitForController(
  container: Pick<ServiceWorkerContainer, 'controller' | 'addEventListener'>,
  timeoutMs: number,
): Promise<boolean> {
  if (container.controller) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve(Boolean(container.controller));
    };
    const timer = setTimeout(done, timeoutMs);
    container.addEventListener('controllerchange', done, { once: true });
  });
}

type RunMockRequest = (method: HttpMethod, path: string, body: unknown) => Promise<unknown>;

/** MSW 핸들러 본문. `run`은 mockRequest(browser.ts가 넘김). 임시 DB(WASM)를 Node 테스트에서 불러오지 않으려고 직접 가져오지 않는다. 임시 API 결과를 JSON(없으면 204)으로, 오류를 `{ status, data, error_code, message }`로 돌려준다(백엔드 공통 오류 형식). */
export async function handleMockRequest(request: Request, run: RunMockRequest): Promise<Response> {
  try {
    if (!isHttpMethod(request.method)) {
      throw new ApiError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청 방식입니다.');
    }
    const url = new URL(request.url);
    const body = await readRequestBody(request);
    const data = await run(request.method, url.pathname + url.search, body);
    if (data === undefined) return new HttpResponse(null, { status: 204 });
    return HttpResponse.json(data);
  } catch (error) {
    if (error instanceof ApiError) {
      return HttpResponse.json(
        { status: error.status, data: error.data, error_code: error.code, message: error.message },
        { status: error.status },
      );
    }
    console.error(
      '임시 API 요청 처리 실패:',
      error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    );
    return HttpResponse.json(
      {
        status: 500,
        data: null,
        error_code: 'INTERNAL_SERVER_ERROR',
        message: '임시 API 요청을 처리하지 못했습니다.',
      },
      { status: 500 },
    );
  }
}
