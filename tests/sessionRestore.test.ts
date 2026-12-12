import assert from 'node:assert/strict';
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

  it('쓰기·삭제·탭 표식이 모두 실패하는 저장소는 읽기도 막혀 되살리지 않는다', () => {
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
