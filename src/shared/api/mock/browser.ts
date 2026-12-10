import { http, HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';

import { getDatabase } from '@/shared/db/database';

import { ApiError, type HttpMethod } from '../apiError';
import { mockRequest } from './mockTransport';

const methods: readonly string[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export const worker = setupWorker(
  http.all('/api/v1/*', async ({ request }) => {
    try {
      if (!methods.includes(request.method)) {
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청 방식입니다.');
      }
      const url = new URL(request.url);
      const text = await request.text();
      let body: unknown;
      try {
        body = text ? JSON.parse(text) : undefined;
      } catch {
        throw new ApiError(400, 'INVALID_REQUEST', '요청 형식이 올바르지 않습니다.');
      }
      const data = await mockRequest(request.method as HttpMethod, url.pathname + url.search, body);
      if (data === undefined) return new HttpResponse(null, { status: 204 });
      return HttpResponse.json({ status: 200, data });
    } catch (error) {
      if (error instanceof ApiError) {
        return HttpResponse.json(
          { error_code: error.code, message: error.message },
          { status: error.status },
        );
      }
      console.error('임시 API 요청 처리 실패:', error);
      return HttpResponse.json(
        { error_code: 'INTERNAL_ERROR', message: '임시 API 요청을 처리하지 못했습니다.' },
        { status: 500 },
      );
    }
  }),
);

export async function startMockApi() {
  // 첫 API 요청의 10초 제한에 WASM 다운로드·초기 데이터 생성 시간을 포함하지 않는다.
  await getDatabase();
  await worker.start({
    serviceWorker: { url: '/mockServiceWorker.js' },
    onUnhandledRequest(request, print) {
      if (new URL(request.url).pathname.startsWith('/api/v1/')) print.error();
    },
  });
}
