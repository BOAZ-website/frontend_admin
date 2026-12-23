import assert from 'node:assert/strict';
import { ApiError } from '../src/shared/api/apiError';
import {
  ownsSavedLogin,
  restoreNoticeOf,
  shouldClearSessionOnRestoreError,
} from '../src/app/sessionRestore';
import { describe, it } from 'node:test';
import {
  LOGIN_MARKER_KEY,
  TAB_LOGGED_OUT_KEY,
  USERNAME_KEY,
  shouldRestoreSession,
} from '../src/app/sessionRestore';

/** App의 로그아웃(clearLoginState)과 같은 순서로 쓰되, 실패시킬 쓰기를 고른다. */
function reloadAfterLogout(fail: { write?: boolean; remove?: boolean; tab?: boolean }) {
  const local = new Map([
    [LOGIN_MARKER_KEY, 'true'],
    [USERNAME_KEY, 'admin'],
  ]);
  const session = new Map<string, string>();
  if (!fail.tab) session.set(TAB_LOGGED_OUT_KEY, 'true');
  if (!fail.write) local.set(LOGIN_MARKER_KEY, 'false');
  if (!fail.remove) local.delete(USERNAME_KEY);
  return shouldRestoreSession({
    loginMarker: local.get(LOGIN_MARKER_KEY) ?? null,
    username: local.get(USERNAME_KEY) ?? null,
    tabLoggedOut: session.get(TAB_LOGGED_OUT_KEY) ?? null,
  });
}

describe('shouldRestoreSession', () => {
  it('복구 실패는 401·403만 로그인 기록을 버리고 일시 장애는 남긴다', () => {
    for (const status of [401, 403]) {
      assert.equal(
        shouldClearSessionOnRestoreError(new ApiError(status, 'AUTH_ERROR', '거절')),
        true,
      );
    }
    for (const [status, code] of [
      [0, 'NETWORK_ERROR'],
      [0, 'TIMEOUT'],
      [502, 'SERVER_ERROR'],
      [503, 'SERVER_ERROR'],
      [200, 'INVALID_RESPONSE'],
    ] as const) {
      assert.equal(shouldClearSessionOnRestoreError(new ApiError(status, code, '실패')), false);
    }
    assert.equal(shouldClearSessionOnRestoreError(new Error('일시 오류')), false);
  });
  it('정상: 로그인 표식과 아이디가 있으면 되살린다', () => {
    assert.equal(
      shouldRestoreSession({ loginMarker: 'true', username: 'admin', tabLoggedOut: null }),
      true,
    );
  });

  it('정상 로그아웃 뒤에는 되살리지 않는다', () => {
    assert.equal(reloadAfterLogout({}), false);
  });

  it('쓰기만 실패(표식은 true로 남음, 아이디는 지워짐)해도 되살리지 않는다', () => {
    assert.equal(reloadAfterLogout({ write: true }), false);
  });

  it('삭제만 실패(표식 false, 아이디 남음)해도 되살리지 않는다', () => {
    assert.equal(reloadAfterLogout({ remove: true }), false);
  });

  it('쓰기·삭제가 둘 다 실패해도 탭 표식이 막는다', () => {
    assert.equal(reloadAfterLogout({ write: true, remove: true }), false);
  });

  it('읽기까지 막힌 저장소(모두 null)는 되살리지 않는다', () => {
    assert.equal(
      shouldRestoreSession({ loginMarker: null, username: null, tabLoggedOut: null }),
      false,
    );
  });

  it('표식이 없거나 아이디가 비어 있으면 되살리지 않는다', () => {
    assert.equal(
      shouldRestoreSession({ loginMarker: null, username: 'admin', tabLoggedOut: null }),
      false,
    );
    assert.equal(
      shouldRestoreSession({ loginMarker: 'true', username: '', tabLoggedOut: null }),
      false,
    );
  });
});

describe('복구 포기 때 지울 공용 로그인 기록', () => {
  it('복구하려던 계정의 기록만 지운다', () => {
    assert.equal(ownsSavedLogin('a-operator', 'a-operator'), true);
  });
  it('다른 탭에서 다른 계정으로 로그인했거나 기록이 없으면 지우지 않는다', () => {
    assert.equal(ownsSavedLogin('a-operator', 'b-operator'), false);
    assert.equal(ownsSavedLogin('a-operator', null), false);
  });
});

describe('restoreNoticeOf', () => {
  it('다른 계정 복구 거절은 로그인 화면 안내가 되고, 다른 오류는 안내가 없다', () => {
    const changed = new ApiError(401, 'SESSION_ACCOUNT_CHANGED', 'x');
    assert.equal(shouldClearSessionOnRestoreError(changed), true);
    assert.match(restoreNoticeOf(changed) ?? '', /다른 탭에서 다른 계정/);
    assert.equal(restoreNoticeOf(new ApiError(401, 'UNAUTHORIZED', 'x')), null);
    assert.equal(restoreNoticeOf(new Error('x')), null);
  });
});
