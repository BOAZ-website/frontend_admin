/**
 * 섞는 모드(개발 모드에서 DEV_API_PROXY_TARGET과 DEV_API_MIXED=true). 조회는 화면으로, 쓰기는 경로로 임시 API와 실제 서버를 나눈다.
 * 요청을 나누는 곳은 client.ts 한 곳이고, 이 파일은 지금 화면과 판단 함수만 둔다.
 */
import type { ActivePage } from '@/shared/config/activePage';

import type { HttpMethod } from './apiError';

/** 아직 백엔드에 없어 임시 API로 보낼 화면. 백엔드가 만들면 여기서 지운다. */
export const MOCK_PAGES: readonly ActivePage[] = [
  'att-events',
  'att-rules',
  'att-scores',
  'system-audit',
];

/** 위 화면이 보내는 쓰기 경로(행사와 참석자, 점수 규칙). 백엔드가 만들면 화면과 함께 지운다. */
const MOCK_WRITE_PATHS = ['/api/v1/events', '/api/v1/score-rules'];

/** 화면과 무관하게 앱이 부르는 조회(내 계정, HOST의 담당 그룹 등). 항상 실제 서버로 보낸다. */
const SERVER_ONLY_PATHS = [
  '/api/v1/auth/',
  '/api/v1/admin/accounts/',
  '/api/v1/admin/attendance/leader/groups',
];

/**
 * 섞는 모드에서 이 요청을 임시 API로 보내는지. 쓰기는 화면을 보지 않는다.
 * 여러 쓰기를 잇는 중에 화면을 옮겨도 남은 쓰기가 다른 곳에 저장되지 않게 한다.
 */
export function isMockTarget(page: ActivePage | null, method: HttpMethod, path: string): boolean {
  if (method !== 'GET') return MOCK_WRITE_PATHS.some((prefix) => path.startsWith(prefix));
  return (
    page !== null &&
    MOCK_PAGES.includes(page) &&
    !SERVER_ONLY_PATHS.some((prefix) => path.startsWith(prefix))
  );
}

/** 섞는 모드인지. DEV_API_MIXED는 vite.config.ts가 개발 서버에서만 넣는다. 운영 빌드에서는 항상 false. */
export function isMixedMode(): boolean {
  return import.meta.env?.DEV === true && import.meta.env?.DEV_API_MIXED === 'true';
}

/** 섞는 모드이고 이 화면의 데이터가 임시 API에서 오는지. */
export function isMockPage(page: ActivePage | null): boolean {
  return isMixedMode() && page !== null && MOCK_PAGES.includes(page);
}

let currentPage: ActivePage | null = null;
const listeners = new Set<() => void>();

export const getCurrentPage = (): ActivePage | null => currentPage;

/** 지금 열린 화면을 알린다. App만 부른다. */
export function setCurrentPage(page: ActivePage): void {
  currentPage = page;
  listeners.forEach((listener) => listener());
}

export function subscribeCurrentPage(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
