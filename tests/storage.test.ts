import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { readStorage, removeStorage, writeStorage } from '../src/shared/lib/storage';

const g = globalThis as unknown as Record<string, unknown>;
const throwing = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('blocked');
  },
  removeItem() {
    throw new Error('blocked');
  },
};

afterEach(() => {
  delete g.localStorage;
  delete g.sessionStorage;
});

describe('storage: 저장소를 쓸 수 없을 때', () => {
  it('메서드가 오류를 던져도 읽기는 null, 쓰기·삭제는 false이고 던지지 않는다', () => {
    g.localStorage = throwing;
    assert.equal(readStorage('k'), null);
    assert.equal(writeStorage('k', 'v'), false);
    assert.equal(removeStorage('k'), false);
  });

  it('localStorage 자체가 없어도 던지지 않는다', () => {
    assert.equal(readStorage('k'), null);
    assert.equal(writeStorage('k', 'v'), false);
    assert.equal(removeStorage('k'), false);
  });

  it('sessionStorage도 같다', () => {
    g.sessionStorage = throwing;
    assert.equal(readStorage('k', 'session'), null);
    assert.equal(writeStorage('k', 'v', 'session'), false);
    assert.equal(removeStorage('k', 'session'), false);
  });
});

describe('storage: 일부만 막힌 저장소', () => {
  const ok = { getItem: () => 'v', setItem: () => {}, removeItem: () => {} };

  it('getItem만 던지면 읽기만 null', () => {
    g.localStorage = { ...ok, getItem: throwing.getItem };
    assert.equal(readStorage('k'), null);
    assert.equal(writeStorage('k', 'v'), true);
    assert.equal(removeStorage('k'), true);
  });

  it('setItem만 던지면 쓰기만 false', () => {
    g.localStorage = { ...ok, setItem: throwing.setItem };
    assert.equal(readStorage('k'), 'v');
    assert.equal(writeStorage('k', 'v'), false);
    assert.equal(removeStorage('k'), true);
  });

  it('localStorage에 접근하는 것만으로 던져도(SecurityError) 던지지 않는다', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    assert.equal(readStorage('k'), null);
    assert.equal(writeStorage('k', 'v'), false);
    assert.equal(removeStorage('k'), false);
  });
});

describe('storage: 정상', () => {
  it('쓴 값을 읽고 지운다', () => {
    const m = new Map<string, string>();
    g.localStorage = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
    assert.equal(writeStorage('k', 'v'), true);
    assert.equal(readStorage('k'), 'v');
    assert.equal(removeStorage('k'), true);
    assert.equal(readStorage('k'), null);
  });
});
