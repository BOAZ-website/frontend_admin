/**
 * 처리하지 못한 화면 오류 뒤의 자동 새로고침 규칙(main.tsx의 GlobalErrorBoundary가 쓴다).
 *
 * 오류가 날 때마다 시각을 세션 저장소에 남기고, ERROR_RELOAD_WINDOW_MS 안에 ERROR_RELOAD_LIMIT번까지만 새로고침한다.
 * 그보다 많이 나면 저절로 새로고침하지 않고, 알림창을 띄운 뒤 안내 화면의 새로고침 버튼을 누를 때만 새로고침하게 한다. 늦게(새로고침 몇 초 뒤) 나는 오류도 같은 상한에 걸린다.
 * 새로고침할 때는 화면을 되살리는 저장값(boaz_*)을 지운다. 저장값 때문에 난 오류가 새로고침 뒤 다시 나지 않게 하기 위해서다.
 */

/** 최근 오류 새로고침 시각 목록(JSON 배열, 밀리초)을 담는 세션 저장소 키. */
const ERROR_RELOAD_KEY = 'boaz_error_reloads';
export const ERROR_RELOAD_WINDOW_MS = 60_000;
export const ERROR_RELOAD_LIMIT = 2;

/**
 * 새로고침해도 지우지 않는 저장값. 로그인 기록(sessionRestore의 LOGIN_RECORD_KEY, 지우면 다시 로그인해야 한다),
 * 아직 옮기지 않은 배포 전 로그인 기록(boaz_is_logged_in·boaz_username, 시작할 때 옮긴 뒤 지운다)과
 * 제거된 사전 알림 UI가 과거에 저장한 문구(기존 사용자 값을 임의 삭제하지 않음), 임시 API의 갱신 쿠키 흉내(session.ts, 쿠키처럼 남아야 한다)이다.
 */
const KEPT_STORAGE_KEYS: ReadonlySet<string> = new Set([
  'boaz_login',
  'boaz_is_logged_in',
  'boaz_username',
  'boaz_custom_notify_template',
  'boaz_mock_admin_refresh_token',
]);

/** 지울 저장값: boaz_로 시작하고 KEPT_STORAGE_KEYS에 없는 키. */
export const isScreenRestoreKey = (key: string): boolean =>
  key.startsWith('boaz_') && !KEPT_STORAGE_KEYS.has(key);

/** 시각 목록에 지금을 더하고, 시간 창 밖의 시각은 뺀다. */
export const nextReloadTimes = (times: readonly number[], now: number): number[] => [
  ...times.filter((time) => now - time < ERROR_RELOAD_WINDOW_MS),
  now,
];

const readTimes = (storage: Storage): number[] => {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(ERROR_RELOAD_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((time) => typeof time === 'number') : [];
  } catch {
    return [];
  }
};

/**
 * 오류 한 번을 기록하고 새로고침해도 되는지 돌려준다. 되면 화면 복원용 저장값을 지운다.
 * 저장소를 쓸 수 없으면 횟수를 셀 수 없으므로 새로고침하지 않는다(무한 새로고침을 막는다).
 */
export function recordErrorReload(now = Date.now()): boolean {
  try {
    const times = nextReloadTimes(readTimes(sessionStorage), now);
    sessionStorage.setItem(ERROR_RELOAD_KEY, JSON.stringify(times));
    if (times.length > ERROR_RELOAD_LIMIT) return false;
    Object.keys(localStorage)
      .filter(isScreenRestoreKey)
      .forEach((key) => localStorage.removeItem(key));
    return true;
  } catch {
    return false;
  }
}
