/**
 * 개발 세션(비밀번호 없이 되살리는 경로)을 새로고침 때 되살릴지 정한다.
 *
 * 로그아웃은 localStorage에 표식을 'false'로 쓰고 아이디를 지우며, 같은 탭의 sessionStorage에도
 * 로그아웃 표식을 남긴다. 저장은 실패할 수 있으므로 "로그아웃을 못 적었다"가 "로그인 상태"로 읽히지 않게,
 * 되살리는 쪽을 기본 거부로 둔다. 아래를 모두 만족할 때만 되살린다.
 *  - 이번 탭에서 로그아웃하지 않았다(탭 표식이 없다)
 *  - 로그인 표식이 'true'로 남아 있다(읽기 실패·표식 없음은 로그아웃으로 본다)
 *  - 저장된 아이디가 있다(쓰기만 실패해 표식은 남고 아이디만 지워진 경우는 기본 운영진 세션을 열지 않는다)
 * 쓰기·삭제가 둘 다 실패해도 탭 표식이 막는다. 용량 초과는 removeItem이 되므로 문제없다.
 * 한계: 읽기는 되는데 쓰기·삭제가 셋 다 실패하는 저장소(읽기 전용·일부만 막힌 경우)에서는 로그아웃 뒤에도 되살릴 수 있다.
 */
import { isApiError } from '@/shared/api/apiError';

/** 인증 거절일 때만 로그인 기록을 버린다. 일시 장애는 재시도한다. */
export function shouldClearSessionOnRestoreError(error: unknown): boolean {
  return isApiError(error, { status: 401 }) || isApiError(error, { status: 403 });
}

/**
 * 복구를 포기할 때 지울 공용 로그인 기록(localStorage)이 이 탭이 복구하려던 계정의 것인지.
 * 그 사이 다른 탭에서 다른 계정으로 로그인했으면 그 계정의 기록이므로 지우지 않는다.
 * shortcut: 같은 계정으로 다시 로그인한 경우는 구분하지 못해 지운다. 그 계정은 다음 새로고침에서 다시 로그인한다. 로그인마다 고유 표식을 둘 때 바꾼다.
 */
export function ownsSavedLogin(attemptUsername: string, savedUsername: string | null): boolean {
  return savedUsername === attemptUsername;
}

export const LOGIN_MARKER_KEY = 'boaz_is_logged_in';
export const USERNAME_KEY = 'boaz_username';
export const TAB_LOGGED_OUT_KEY = 'boaz_tab_logged_out';

export function shouldRestoreSession(saved: {
  loginMarker: string | null;
  username: string | null;
  tabLoggedOut: string | null;
}): boolean {
  return saved.tabLoggedOut === null && saved.loginMarker === 'true' && !!saved.username;
}

/** 복구 오류가 로그인 화면에 알릴 사유가 있으면 그 문구. 없으면 null. */
export function restoreNoticeOf(error: unknown): string | null {
  return isApiError(error, { code: 'SESSION_ACCOUNT_CHANGED' })
    ? '다른 탭에서 다른 계정으로 로그인되어 다시 로그인이 필요합니다.'
    : null;
}
