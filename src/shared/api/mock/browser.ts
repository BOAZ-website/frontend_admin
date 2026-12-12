import { http } from 'msw';
import { setupWorker } from 'msw/browser';

import { getDatabase } from '@/shared/db/database';

import { mockRequest } from './mockTransport';
import { handleMockRequest } from './requestHandler';

export const worker = setupWorker(
  http.all('/api/v1/*', ({ request }) => handleMockRequest(request, mockRequest)),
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
