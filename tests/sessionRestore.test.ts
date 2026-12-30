import assert from 'node:assert/strict';
import { ApiError } from '../src/shared/api/apiError';
import { describe, it } from 'node:test';
import {
  LOGGED_OUT_RECORD,
  type LoginRecord,
  LEGACY_LOGIN_MARKER_KEY,
  LEGACY_USERNAME_KEY,
  LOGIN_RECORD_KEY,
  accountChangedNotice,
  clearSavedLogin,
  isTabAccountChanged,
  migrateLegacyLogin,
  newLoginId,
  ownsSavedLogin,
  parseLoginRecord,
  restoreNoticeOf,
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

  it('탭 표식이 없어도 지우기 실패 때 쓴 로그아웃 값만으로 막는다', () => {
    const { box, storage } = fakeStorage(serializeLoginRecord(ADMIN), { remove: true });
    clearSavedLogin(storage);
    assert.equal(box.value, LOGGED_OUT_RECORD);
    assert.equal(parseLoginRecord(box.value), null);
    assert.equal(reloadAfterLogout({ remove: true, tab: true }), false);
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

describe('배포 전 로그인 기록 옮기기', () => {
  /** 여러 키를 담는 가짜 저장소. 실패시킬 쓰기와 지우기 키를 고른다. */
  function keyed(
    initial: Record<string, string>,
    fail: { write?: boolean; removeKeys?: string[] } = {},
  ) {
    const map = new Map(Object.entries(initial));
    return {
      map,
      storage: {
        read: (key: string) => map.get(key) ?? null,
        remove: (key: string) => {
          if (fail.removeKeys?.includes(key)) return false;
          map.delete(key);
          return true;
        },
        write: (key: string, value: string) => {
          if (fail.write) return false;
          map.set(key, value);
          return true;
        },
      },
    };
  }
  const LEGACY = { [LEGACY_LOGIN_MARKER_KEY]: 'true', [LEGACY_USERNAME_KEY]: 'admin' };
  const recordOf = (map: Map<string, string>) =>
    parseLoginRecord(map.get(LOGIN_RECORD_KEY) ?? null);

  it('배포 전 로그인(표식 true와 아이디)을 새 기록으로 옮기고 이전 키를 지운다', () => {
    const { map, storage } = keyed(LEGACY);
    migrateLegacyLogin(storage);
    assert.equal(recordOf(map)?.username, 'admin');
    assert.equal(map.has(LEGACY_LOGIN_MARKER_KEY), false);
    assert.equal(map.has(LEGACY_USERNAME_KEY), false);
  });

  it('옮긴 뒤에도 이 탭에서 로그아웃했으면 복구하지 않는다', () => {
    const { map, storage } = keyed(LEGACY);
    migrateLegacyLogin(storage);
    assert.equal(shouldRestoreSession({ record: recordOf(map), tabLoggedOut: 'true' }), false);
  });

  it('배포 전 로그아웃(표식 false)은 기록을 만들지 않고 이전 키만 지운다', () => {
    const { map, storage } = keyed({ [LEGACY_LOGIN_MARKER_KEY]: 'false' });
    migrateLegacyLogin(storage);
    assert.equal(map.has(LOGIN_RECORD_KEY), false);
    assert.equal(map.has(LEGACY_LOGIN_MARKER_KEY), false);
  });

  it('다른 탭이 옮기는 중간 상태(표식만 지워짐)를 읽어도 옮긴 기록을 지우지 않는다', () => {
    const { map, storage } = keyed(LEGACY);
    // 탭 A: 새 기록을 쓰고 표식만 지운 상태
    map.set(LOGIN_RECORD_KEY, serializeLoginRecord(ADMIN));
    map.delete(LEGACY_LOGIN_MARKER_KEY);
    // 탭 B 시작
    migrateLegacyLogin(storage);
    assert.deepEqual(recordOf(map), ADMIN);
    assert.equal(map.has(LEGACY_USERNAME_KEY), false);
  });

  it('이전 아이디 지우기만 실패해도 다음 시작에서 옮긴 기록을 지우지 않는다', () => {
    const first = keyed(LEGACY, { removeKeys: [LEGACY_USERNAME_KEY] });
    migrateLegacyLogin(first.storage);
    assert.equal(first.map.get(LEGACY_USERNAME_KEY), 'admin');
    const migrated = recordOf(first.map);
    assert.ok(migrated);
    const next = keyed(Object.fromEntries(first.map));
    migrateLegacyLogin(next.storage);
    assert.deepEqual(recordOf(next.map), migrated);
    assert.equal(next.map.has(LEGACY_USERNAME_KEY), false);
  });

  it('새 버전 기록(로그인·로그아웃 값)이 있으면 이전 키로 덮지 않는다', () => {
    for (const saved of [
      serializeLoginRecord({ username: 'b-operator', loginId: 'id-9' }),
      LOGGED_OUT_RECORD,
    ]) {
      const { map, storage } = keyed({ ...LEGACY, [LOGIN_RECORD_KEY]: saved });
      migrateLegacyLogin(storage);
      assert.equal(map.get(LOGIN_RECORD_KEY), saved);
      assert.equal(map.has(LEGACY_USERNAME_KEY), false);
    }
  });

  it('이전 키가 없으면 아무것도 하지 않는다', () => {
    const saved = serializeLoginRecord(ADMIN);
    const { map, storage } = keyed({ [LOGIN_RECORD_KEY]: saved });
    migrateLegacyLogin(storage);
    assert.equal(map.get(LOGIN_RECORD_KEY), saved);
  });

  it('새 기록을 쓰지 못하면 이전 키를 남겨 다음에 다시 옮긴다', () => {
    const { map, storage } = keyed(LEGACY, { write: true });
    migrateLegacyLogin(storage);
    assert.equal(map.get(LEGACY_USERNAME_KEY), 'admin');
    assert.equal(map.has(LOGIN_RECORD_KEY), false);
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

describe('새로고침한 탭의 계정 변경', () => {
  it('이 탭에서 쓰던 계정과 다를 때만 바뀐 것으로 본다', () => {
    assert.equal(isTabAccountChanged('1', 2), true);
    assert.equal(isTabAccountChanged('1', 1), false);
  });

  it('기록이 없으면(새 탭, 저장소를 못 씀) 알리지 않는다', () => {
    assert.equal(isTabAccountChanged(null, 1), false);
  });

  it('안내에 이름과 소속을 넣고, 소속이 없으면 이름만 쓴다', () => {
    assert.equal(
      accountChangedNotice({ name: '홍길동', role: 'TEAM', teamName: '기획팀' }),
      '다른 탭에서 로그인한 홍길동(기획팀) 계정으로 열렸습니다.',
    );
    assert.match(
      accountChangedNotice({ name: '홍길동', role: 'HOST', teamName: null }),
      /홍길동\(그룹 리더\) 계정/,
    );
    assert.match(
      accountChangedNotice({ name: '홍길동', role: 'TEAM', teamName: null }),
      /홍길동 계정/,
    );
  });
});
