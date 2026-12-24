import assert from 'node:assert/strict';
import { ApiError } from '../src/shared/api/apiError';
import { describe, it } from 'node:test';
import {
  LOGGED_OUT_RECORD,
  type LoginRecord,
  clearSavedLogin,
  newLoginId,
  ownsSavedLogin,
  parseLoginRecord,
  serializeLoginRecord,
  shouldClearSessionOnRestoreError,
  shouldRestoreSession,
} from '../src/app/sessionRestore';

const ADMIN: LoginRecord = { username: 'admin', loginId: 'id-1' };

/** 공용 로그인 기록 한 값을 흉내 낸다. 실패시킬 지우기·쓰기를 고른다. */
function fakeStorage(initial: string | null, fail: { remove?: boolean; write?: boolean } = {}) {
  const box = { value: initial };
  return {
    box,
    storage: {
      read: () => box.value,
      remove: () => {
        if (fail.remove) return false;
        box.value = null;
        return true;
      },
      write: (value: string) => {
        if (fail.write) return false;
        box.value = value;
        return true;
      },
    },
  };
}

/** App의 로그아웃(clearLoginState)과 같은 순서로 지우되, 실패시킬 저장을 고른다. */
function reloadAfterLogout(fail: { write?: boolean; remove?: boolean; tab?: boolean }) {
  const { box, storage } = fakeStorage(serializeLoginRecord(ADMIN), fail);
  const tabLoggedOut = fail.tab ? null : 'true';
  clearSavedLogin(storage);
  return shouldRestoreSession({ record: parseLoginRecord(box.value), tabLoggedOut });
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
  it('정상: 로그인 기록이 있으면 되살린다', () => {
    assert.equal(shouldRestoreSession({ record: ADMIN, tabLoggedOut: null }), true);
  });

  it('정상 로그아웃 뒤에는 되살리지 않는다', () => {
    assert.equal(reloadAfterLogout({}), false);
  });

  it('지우기만 실패해도 로그아웃 값을 써서 되살리지 않는다', () => {
    assert.equal(reloadAfterLogout({ remove: true }), false);
  });

  it('지우기·쓰기가 둘 다 실패해도 탭 표식이 막는다', () => {
    assert.equal(reloadAfterLogout({ remove: true, write: true }), false);
  });

  it('읽기까지 막힌 저장소(기록 null)는 되살리지 않는다', () => {
    assert.equal(shouldRestoreSession({ record: null, tabLoggedOut: null }), false);
  });
});

describe('로그인 기록 읽기·만들기', () => {
  it('저장한 기록을 그대로 읽는다', () => {
    assert.deepEqual(parseLoginRecord(serializeLoginRecord(ADMIN)), ADMIN);
  });
  it('없거나 로그아웃 값이거나 형식이 다르면 기록 없음으로 본다', () => {
    for (const raw of [
      null,
      '',
      LOGGED_OUT_RECORD,
      'admin',
      '{"username":"admin"}',
      '{"username":"","loginId":"id-1"}',
      '{"username":"admin","loginId":1}',
      'null',
    ]) {
      assert.equal(parseLoginRecord(raw), null, String(raw));
    }
  });
  it('crypto.randomUUID가 없는 환경(비보안 HTTP)에서도 고유 값을 만든다', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    try {
      Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
      const a = newLoginId();
      const b = newLoginId();
      assert.ok(a.length > 0);
      assert.notEqual(a, b);
      Object.defineProperty(globalThis, 'crypto', {
        value: {
          randomUUID: () => {
            throw new Error('막힘');
          },
        },
        configurable: true,
      });
      assert.ok(newLoginId().length > 0);
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
    }
  });
});

describe('복구 포기 때 지울 공용 로그인 기록', () => {
  it('복구하려던 로그인의 기록만 지운다', () => {
    assert.equal(ownsSavedLogin(ADMIN, { username: 'admin', loginId: 'id-1' }), true);
  });
  it('같은 계정이어도 로그인 고유 값이 다르면 지우지 않는다', () => {
    assert.equal(ownsSavedLogin(ADMIN, { username: 'admin', loginId: 'id-2' }), false);
  });
  it('다른 계정으로 로그인했거나 기록이 없으면 지우지 않는다', () => {
    assert.equal(ownsSavedLogin(ADMIN, { username: 'b-operator', loginId: 'id-1' }), false);
    assert.equal(ownsSavedLogin(ADMIN, null), false);
    assert.equal(ownsSavedLogin(null, ADMIN), false);
  });
  it('다른 탭이 먼저 같은 계정으로 다시 로그인했으면 새 기록을 그대로 둔다', () => {
    const renewed = serializeLoginRecord({ username: 'admin', loginId: 'id-2' });
    const { box, storage } = fakeStorage(renewed);
    clearSavedLogin(storage, ADMIN);
    assert.equal(box.value, renewed);
  });
  it('복구하려던 로그인의 기록은 한 번에 지운다(고유 값만 남거나 빠지는 중간 상태가 없다)', () => {
    const { box, storage } = fakeStorage(serializeLoginRecord(ADMIN));
    clearSavedLogin(storage, ADMIN);
    assert.equal(box.value, null);
  });
  it('복구할 기록이 없던 탭(null)은 공용 기록을 지우지 않는다', () => {
    const saved = serializeLoginRecord(ADMIN);
    const { box, storage } = fakeStorage(saved);
    clearSavedLogin(storage, null);
    assert.equal(box.value, saved);
  });
});
