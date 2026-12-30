/**
 * 개발 세션(비밀번호 없이 되살리는 경로)을 새로고침 때 되살릴지 정한다.
 *
 * 로그아웃은 localStorage의 로그인 기록(아이디와 로그인 고유 값을 담은 한 값)을 지우고(실패하면 로그아웃 값을 쓰고),
 * 같은 탭의 sessionStorage에도 로그아웃 표식을 남긴다. 저장은 실패할 수 있으므로 "로그아웃을 못 적었다"가
 * "로그인 상태"로 읽히지 않게, 되살리는 쪽을 기본 거부로 둔다. 아래를 모두 만족할 때만 되살린다.
 *  - 이번 탭에서 로그아웃하지 않았다(탭 표식이 없다)
 *  - 형식에 맞는 로그인 기록이 있다(읽기 실패·기록 없음·로그아웃 값은 로그아웃으로 본다)
 * 지우기·쓰기가 둘 다 실패해도 탭 표식이 막는다. 용량 초과는 removeItem이 되므로 문제없다.
 * 한계: 읽기는 되는데 지우기·쓰기와 탭 표식이 모두 실패하는 저장소(읽기 전용·일부만 막힌 경우)에서는 로그아웃 뒤에도 되살릴 수 있다.
 */
import { roleTitleOf } from '@/entities/admin-account/model/roleTitle';
import type { AuthSession } from '@/entities/auth/model/types';
import { isApiError } from '@/shared/api/apiError';

/** 인증 거절일 때만 로그인 기록을 버린다. 일시 장애는 재시도한다. */
export function shouldClearSessionOnRestoreError(error: unknown): boolean {
  return isApiError(error, { status: 401 }) || isApiError(error, { status: 403 });
}

/**
 * 공용 로그인 기록(localStorage 한 값). loginId는 로그인마다 새로 만든 고유 값이다.
 * 아이디와 고유 값을 한 값에 담아, 쓰기·지우기가 각각 한 번으로 끝나게 한다.
 * 여러 키로 나눠 두면 다른 탭이 그 사이 다시 로그인했을 때 새 기록의 일부(고유 값만)가 지워질 수 있다.
 */
export interface LoginRecord {
  username: string;
  loginId: string;
}

export const LOGIN_RECORD_KEY = 'boaz_login';
/** 지우기에 실패했을 때 대신 쓰는 값. 읽으면 기록 없음(null)으로 본다. */
export const LOGGED_OUT_RECORD = 'logged-out';

export function serializeLoginRecord(record: LoginRecord): string {
  return JSON.stringify(record);
}

/** 저장된 값을 읽는다. 없거나 로그아웃 값이거나 형식이 다르면 null. */
export function parseLoginRecord(raw: string | null): LoginRecord | null {
  if (!raw || raw === LOGGED_OUT_RECORD) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { username, loginId } = parsed as Record<string, unknown>;
    return typeof username === 'string' && username && typeof loginId === 'string' && loginId
      ? { username, loginId }
      : null;
  } catch {
    return null;
  }
}

/**
 * 로그인 고유 값. crypto.randomUUID는 보안 컨텍스트(HTTPS·localhost)에서만 있으므로,
 * 없거나 실패하면 시각과 난수로 만든다. 고유 값은 탭 사이의 로그인을 구분하는 데만 쓰고 보안 토큰이 아니다.
 */
export function newLoginId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  } catch {
    // 아래 값으로 대신한다.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/**
 * 복구를 포기할 때 지울 공용 로그인 기록이 이 탭이 복구하려던 로그인의 것인지.
 * 그 사이 다른 탭에서 다시 로그인했으면(다른 계정이든 같은 계정이든) 그 로그인의 기록이므로 지우지 않는다.
 */
export function ownsSavedLogin(attempt: LoginRecord | null, saved: LoginRecord | null): boolean {
  return (
    attempt !== null &&
    saved !== null &&
    attempt.username === saved.username &&
    attempt.loginId === saved.loginId
  );
}

/** 저장소 접근. App은 shared/lib/storage를 넘기고 테스트는 가짜를 넘긴다. */
export interface LoginRecordStorage {
  read: () => string | null;
  remove: () => boolean;
  write: (value: string) => boolean;
}

/**
 * 공용 로그인 기록을 지운다. restoring을 주면(복구 포기) 그 로그인의 기록일 때만 지운다.
 * 확인과 지우기 사이에 기다림이 없고 지우기는 한 번이라, 다른 탭의 새 기록이 일부만 지워지는 일은 없다.
 * 한계: localStorage에는 비교 후 교체(CAS)가 없어 확인과 지우기 사이에 다른 탭이 쓰면 그 기록이 통째로 지워질 수 있다.
 * 지우기에 실패해 로그아웃 값을 쓰는 경우도 같아서, 그 사이 쓴 새 기록을 로그아웃 값으로 덮을 수 있다.
 * 어느 쪽이든 그 탭은 다음 새로고침에서 다시 로그인할 뿐 다른 계정으로 열리지는 않는다. 막으려면 탭 사이 잠금(Web Locks)이 필요한데 이득에 비해 커서 두지 않는다.
 * 지우기에 실패하면 로그아웃 값을 쓴다. 둘 다 실패해도 탭 표식이 복구를 막는다.
 */
export function clearSavedLogin(storage: LoginRecordStorage, restoring?: LoginRecord | null) {
  if (restoring !== undefined && !ownsSavedLogin(restoring, parseLoginRecord(storage.read())))
    return;
  if (!storage.remove()) storage.write(LOGGED_OUT_RECORD);
}

/** 이전 버전이 쓰던 로그인 기록 키(로그인 표식 'true'·'false'와 아이디). 새 버전은 boaz_login 한 값만 쓴다. */
export const LEGACY_LOGIN_MARKER_KEY = 'boaz_is_logged_in';
export const LEGACY_USERNAME_KEY = 'boaz_username';

/** 키를 고를 수 있는 저장소 접근. App은 shared/lib/storage를 넘기고 테스트는 가짜를 넘긴다. */
export interface KeyedStorage {
  read: (key: string) => string | null;
  remove: (key: string) => boolean;
  write: (key: string, value: string) => boolean;
}

/**
 * 배포 전 로그인(이전 키)을 새 기록(boaz_login)으로 한 번 옮기고 이전 키를 지운다. 시작할 때마다 부른다.
 *  - 새 기록 자리가 비어 있고 이전 표식이 'true'이며 아이디가 있을 때만 옮긴다(로그아웃은 새 기록과 이전 키를 함께 지운다)
 *  - 새 기록 자리에 값이 있으면(로그인 기록이든 로그아웃 값이든) 새 버전의 상태가 기준이므로 이전 키는 지우기만 한다
 * 이전 키 때문에 새 기록을 지우거나 덮지 않는다. 그래서 두 탭이 동시에 옮기다 한쪽이 중간 상태(표식만 지워짐)를 읽거나,
 * 이전 키를 지우다 하나만 실패해도 이미 옮겼거나 새로 로그인한 기록은 그대로 남는다.
 * 탭 로그아웃 표식(sessionStorage)은 건드리지 않으므로, 이 탭에서 로그아웃했으면 옮긴 뒤에도 복구하지 않는다.
 * 새 기록을 쓰지 못하면 이전 키를 남겨 다음 시작 때 다시 옮긴다.
 * 한계: 빈 자리를 확인하고 쓰는 사이에 다른 탭이 로그인하면 그 기록을 이전 계정으로 덮을 수 있다(clearSavedLogin과 같은 CAS 한계).
 * 이전 키가 남아 있는 동안의 시작에서만 생길 수 있다.
 * 새 기록이 남아 있으면 롤백한 이전 버전에서 한 로그인·로그아웃은 재배포 뒤 반영하지 않는다. 새 기록이 없으면 이전 로그인을 옮긴다.
 * 실제 서버는 복구에 Refresh Token 쿠키와 계정 일치가 필요하므로 로그아웃한 계정이 열리지는 않고, 임시 API에서만 다시 열릴 수 있다.
 */
export function migrateLegacyLogin(storage: KeyedStorage) {
  const marker = storage.read(LEGACY_LOGIN_MARKER_KEY);
  const username = storage.read(LEGACY_USERNAME_KEY);
  if (marker === null && username === null) return;
  if (storage.read(LOGIN_RECORD_KEY) === null && marker === 'true' && username) {
    const written = storage.write(
      LOGIN_RECORD_KEY,
      serializeLoginRecord({ username, loginId: newLoginId() }),
    );
    if (!written) return;
  }
  removeLegacyLogin(storage);
}

/** 이전 키를 지운다. 로그아웃 때도 불러, 롤백한 이전 버전이 이 로그인을 되살리지 않게 한다. */
export function removeLegacyLogin(storage: Pick<KeyedStorage, 'remove'>) {
  storage.remove(LEGACY_LOGIN_MARKER_KEY);
  storage.remove(LEGACY_USERNAME_KEY);
}

export const TAB_LOGGED_OUT_KEY = 'boaz_tab_logged_out';

export function shouldRestoreSession(saved: {
  record: LoginRecord | null;
  tabLoggedOut: string | null;
}): boolean {
  return saved.tabLoggedOut === null && saved.record !== null;
}

/** 이 탭에서 마지막으로 연 계정의 id(sessionStorage). LOGIN_RECORD_KEY는 모든 탭이 함께 써서 탭의 계정이 바뀐 것을 알 수 없다. */
export const TAB_ACCOUNT_KEY = 'boaz_tab_account';

/** 새로고침으로 되살린 계정이 이 탭에서 쓰던 계정과 다른지. 기록이 없으면(새 탭, 저장소를 못 씀) 바뀌지 않은 것으로 본다. */
export function isTabAccountChanged(savedAccountId: string | null, accountId: number): boolean {
  return savedAccountId !== null && savedAccountId !== String(accountId);
}

/** 다른 탭에서 로그인한 계정으로 이 탭이 열렸을 때의 안내. */
export function accountChangedNotice(
  session: Pick<AuthSession, 'name' | 'role' | 'teamName'>,
): string {
  const title = roleTitleOf(session);
  return `다른 탭에서 로그인한 ${session.name}${title ? `(${title})` : ''} 계정으로 열렸습니다.`;
}

/** 복구 오류가 로그인 화면에 알릴 사유가 있으면 그 문구. 없으면 null. */
export function restoreNoticeOf(error: unknown): string | null {
  return isApiError(error, { code: 'SESSION_ACCOUNT_CHANGED' })
    ? '다른 탭에서 다른 계정으로 로그인되어 다시 로그인이 필요합니다.'
    : null;
}
