import { http, HttpResponse } from 'msw';
import { setupWorker, type StartOptions } from 'msw/browser';

import {
  holdMockRequests,
  mockBaseUrl,
  setMockApiRestart,
  withoutMockBase,
} from '@/shared/api/client';
import { isMixedMode } from '@/shared/api/mixedMode';
import { queryAll } from '@/shared/db/createDatabase';
import { getDatabase } from '@/shared/db/database';

import { FULL_ACCESS_USER_ID } from './fullAccessAccount';
import { mockRequest } from './mockTransport';
import { handleMockRequest, waitForController } from './requestHandler';
import { setSession } from './session';

/** 임시 API가 받는 경로의 앞부분. 섞는 모드에서는 실제 서버로 가는 `/api/v1/`과 다르다. */
const MOCK_PREFIX = `${mockBaseUrl()}/api/v1/`;

/** 임시 API가 이 탭의 요청을 받고 있는지 묻는 주소. 임시 API만 204로 답한다. */
const PING_PATH = `${MOCK_PREFIX}__mock-ping`;
const PING_TIMEOUT_MS = 2000;
/** 시작한 서비스 워커가 이 탭을 맡기를 기다리는 시간. */
const CONTROL_TIMEOUT_MS = 1000;

const worker = setupWorker(
  http.get(PING_PATH, () => new HttpResponse(null, { status: 204 })),
  http.all(`${MOCK_PREFIX}*`, ({ request }) =>
    handleMockRequest(request, (method, path, body) =>
      mockRequest(method, withoutMockBase(path), body),
    ),
  ),
);

const START_OPTIONS = {
  serviceWorker: { url: '/mockServiceWorker.js' },
  onUnhandledFrame({ frame, defaults }) {
    if (frame.protocol !== 'http') return;
    // frame.data는 타입이 unknown이다. protocol이 http면 request가 들어 있다.
    const { request } = frame.data as { request: Request };
    if (new URL(request.url).pathname.startsWith(MOCK_PREFIX)) defaults.error();
  },
} satisfies StartOptions;

/** 서비스 워커가 아직 이 탭을 알아 임시 API로 답하는지. 잊었으면 요청이 개발 서버로 가 204가 아니다. */
async function isMockApiAlive(): Promise<boolean> {
  try {
    const response = await fetch(PING_PATH, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
    return response.status === 204;
  } catch {
    return false;
  }
}

/**
 * MSW가 start() 때 잡은 서비스 워커. MSW는 이 워커가 보낸 메시지만 받으므로,
 * 워커가 새 버전으로 바뀌면 그 워커에 이 탭을 맡겨도 요청에 답이 없다(새로고침해야 한다).
 */
let mswWorker: ServiceWorker | null = null;

/** 서비스 워커에 이 탭을 다시 맡기고 답(MOCKING_ENABLED)을 기다린다. 이 탭을 맡은 워커가 MSW의 워커가 아니면 새로고침해야 한다. */
function activateThisTab(): Promise<void> {
  const controller = navigator.serviceWorker.controller;
  if (!controller || controller !== mswWorker) {
    return Promise.reject(new Error('이 탭을 맡은 서비스 워커가 바뀌었거나 없습니다.'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
      reject(new Error('서비스 워커가 답하지 않습니다.'));
    }, PING_TIMEOUT_MS);
    function onMessage(event: MessageEvent<{ type?: unknown }>) {
      if (event.source !== controller || event.data?.type !== 'MOCKING_ENABLED') return;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('message', onMessage);
      resolve();
    }
    navigator.serviceWorker.addEventListener('message', onMessage);
    controller.postMessage('MOCK_ACTIVATE');
  });
}

let restarting: Promise<void> | undefined;

/**
 * 서비스 워커가 이 탭을 잊었을 때만 다시 맡긴다. 여러 요청이 함께 불러도 한 번만 한다.
 * worker.stop()·start()는 쓰지 않는다. stop()이 보내는 CLIENT_CLOSE를 받으면 탭이 하나뿐일 때 워커가 스스로 등록을 지운다.
 */
function restartIfForgotten(): Promise<void> {
  restarting ??= (async () => {
    if (!(await isMockApiAlive())) await activateThisTab();
  })()
    .catch((error: unknown) => {
      console.error(
        '임시 API를 다시 연결하지 못했습니다:',
        error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      );
      throw error;
    })
    .finally(() => {
      restarting = undefined;
    });
  return restarting;
}

export async function startMockApi() {
  // 첫 API 요청의 10초 제한에 WASM 다운로드·초기 데이터 생성 시간을 포함하지 않는다.
  const db = await getDatabase();
  // 섞는 모드의 로그인은 실제 서버가 맡아 임시 API는 모른다. 임시 화면이 401이 되지 않게 개발 계정으로 로그인해 둔다.
  if (isMixedMode()) {
    const [admin] = queryAll<{ id: number }>(db, 'SELECT id FROM admin WHERE member_id = ?', [
      FULL_ACCESS_USER_ID,
    ]);
    if (!admin) throw new Error('임시 DB에 개발 계정이 없습니다.');
    setSession(db, { adminId: admin.id });
  }
  const registration = await worker.start(START_OPTIONS);
  mswWorker = registration?.active ?? null;
  // 워커에 연결되지 않은 탭은 요청이 모두 개발 서버로 가므로, 화면을 그리기 전에 안내하고 시작을 멈춘다.
  if (!(await waitForController(navigator.serviceWorker, CONTROL_TIMEOUT_MS))) {
    const message = '이 탭이 임시 API에 연결되지 않았습니다. 페이지를 새로고침해 주세요.';
    window.alert(`${message}\n(강력 새로고침이 아닌 일반 새로고침)`);
    throw new Error(message);
  }
  // 탭이 뒤에 있는 동안 브라우저가 서비스 워커를 껐다 켜면 워커가 이 탭을 잊어 요청을 개발 서버로 넘긴다.
  // 탭이 다시 보일 때 확인하고, 잊었을 때만 다시 맡긴다. 확인하는 동안 앱의 새 요청은 기다리게 한다.
  // 그래도 샌 요청은 client.ts가 이 함수로 다시 맡긴 뒤 한 번 더 보낸다.
  setMockApiRestart(restartIfForgotten);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') holdMockRequests(restartIfForgotten());
  });
  // 서비스 워커가 새 버전으로 바뀌면 이 탭에서는 다시 연결할 수 없다.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (navigator.serviceWorker.controller === mswWorker) return;
    window.alert('임시 API가 새 버전으로 바뀌었습니다. 페이지를 새로고침해 주세요.');
  });
}
