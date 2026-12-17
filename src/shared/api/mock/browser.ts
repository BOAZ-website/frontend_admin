import { http, HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';

import { holdMockRequests } from '@/shared/api/client';
import { getDatabase } from '@/shared/db/database';

import { mockRequest } from './mockTransport';
import { handleMockRequest } from './requestHandler';

/** 임시 API가 이 탭의 요청을 받고 있는지 묻는 주소. 임시 API만 204로 답한다. */
const PING_PATH = '/api/v1/__mock-ping';
const PING_TIMEOUT_MS = 2000;

export const worker = setupWorker(
  http.get(PING_PATH, () => new HttpResponse(null, { status: 204 })),
  http.all('/api/v1/*', ({ request }) => handleMockRequest(request, mockRequest)),
);

const START_OPTIONS = {
  serviceWorker: { url: '/mockServiceWorker.js' },
  onUnhandledRequest(request: Request, print: { error: () => void }) {
    if (new URL(request.url).pathname.startsWith('/api/v1/')) print.error();
  },
};

/** 서비스 워커가 아직 이 탭을 알아 임시 API로 답하는지. 잊었으면 요청이 개발 서버로 가 204가 아니다. */
async function isMockApiAlive(): Promise<boolean> {
  try {
    const response = await fetch(PING_PATH, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
    return response.status === 204;
  } catch {
    return false;
  }
}

/** 서비스 워커가 이 탭을 잊었을 때만 다시 등록한다. */
async function restartIfForgotten(): Promise<void> {
  if (await isMockApiAlive()) return;
  // start()만 부르면 "이미 켜짐"으로 무시되므로 stop()을 먼저 부른다.
  worker.stop();
  await worker.start({ ...START_OPTIONS, quiet: true });
}

export async function startMockApi() {
  // 첫 API 요청의 10초 제한에 WASM 다운로드·초기 데이터 생성 시간을 포함하지 않는다.
  await getDatabase();
  await worker.start(START_OPTIONS);
  // 탭이 뒤에 있는 동안 브라우저가 서비스 워커를 껐다 켜면 워커가 이 탭을 잊어 요청을 개발 서버로 넘긴다(404).
  // 탭이 다시 보일 때 확인하고, 잊었을 때만 다시 등록한다. 늘 껐다 켜면 그 사이 요청에 답이 없어 10초 뒤 실패한다.
  // 확인하고 다시 켜는 동안 앱의 새 요청은 기다리게 한다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const restart = restartIfForgotten();
    holdMockRequests(restart);
    void restart.catch((error: unknown) => {
      console.error(
        '임시 API를 다시 시작하지 못했습니다:',
        error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      );
    });
  });
}
