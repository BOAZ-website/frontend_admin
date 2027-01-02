/**
 * 임시 API의 로그인 세션 흉내. DB마다 로그인한 계정 하나를 기억한다. 실제 서버는 토큰으로 요청자를 안다.
 * 운영진 계정과 HOST 계정이 모두 admin 표에 있어 세션은 계정 id(admin.id) 하나로 정해진다.
 * 세션이 없으면(로그인 전, 로그아웃 뒤) 요청자가 없다. 요청자가 필요한 API는 401 TOKEN_NOT_FOUND로 거절한다.
 * 새로고침하면 세션은 사라지고, 갱신 쿠키 흉내(아래)가 남아 POST /auth/admin/refresh가 세션을 다시 연다.
 */
import type { Database } from 'sql.js';

import { readStorage, removeStorage, writeStorage } from '@/shared/lib/storage';

export interface MockSession {
  adminId: number;
}

const sessions = new WeakMap<Database, MockSession>();

export const currentSession = (db: Database): MockSession | null => sessions.get(db) ?? null;

export const setSession = (db: Database, session: MockSession): void => {
  sessions.set(db, session);
};

export const clearSession = (db: Database): void => {
  sessions.delete(db);
};

/**
 * 실제 서버의 admin_refresh_token 쿠키를 흉내 낸 값(계정 id). 새로고침해도 남고 모든 탭이 함께 쓴다.
 * 오류 복구 새로고침에서 지워지지 않게 errorReload.ts의 KEPT_STORAGE_KEYS에 둔다.
 */
const REFRESH_COOKIE_KEY = 'boaz_mock_admin_refresh_token';

export const readRefreshCookie = (): string | null => readStorage(REFRESH_COOKIE_KEY);

export const setRefreshCookie = (adminId: number): void => {
  writeStorage(REFRESH_COOKIE_KEY, String(adminId));
};

export const expireRefreshCookie = (): void => {
  removeStorage(REFRESH_COOKIE_KEY);
};
