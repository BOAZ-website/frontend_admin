import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, afterEach, describe, mock, test } from 'node:test';

import { createServer, type ViteDevServer } from 'vite';

type ClockModule = typeof import('../src/shared/lib/clock');

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const servers = new Map<string, ViteDevServer>();

/** vite 서버는 무거우므로 (dev, 서버 주소) 조합마다 한 번만 만들어 재사용한다. 시계를 고정하기 전에 만든다. */
async function loadClock(dev: boolean, baseUrl = ''): Promise<ClockModule> {
  const key = `${dev}|${baseUrl}`;
  let server = servers.get(key);
  if (!server) {
    server = await createServer({
      configFile: false,
      resolve: { alias: { '@': join(import.meta.dirname, '..', 'src') } },
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false },
      define: {
        'import.meta.env.DEV': JSON.stringify(dev),
        'import.meta.env.VITE_API_BASE_URL': JSON.stringify(baseUrl),
      },
    });
    servers.set(key, server);
  }
  return (await server.ssrLoadModule('/src/shared/lib/clock.ts')) as ClockModule;
}

function stubStorage(getItem: (key: string) => string | null) {
  const storage: Storage = {
    length: 0,
    clear: () => undefined,
    key: () => null,
    getItem,
    setItem: () => undefined,
    removeItem: () => undefined,
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
}

function fakeStorage(value: string | null) {
  stubStorage(() => value);
}

function freeze(iso: string) {
  mock.timers.enable({ apis: ['Date'], now: new Date(iso) });
}

afterEach(() => {
  mock.timers.reset();
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

after(async () => {
  await Promise.all([...servers.values()].map((server) => server.close()));
});

describe('clock: 개발 모드 + 임시 API', () => {
  test('저장값이 없으면 실제 한국 날짜', async () => {
    const clock = await loadClock(true);
    fakeStorage(null);
    freeze('2026-12-01T12:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-12-01');
    assert.equal(clock.devTodayOverride(), null);
  });

  test('저장값이 있으면 그 날짜', async () => {
    const clock = await loadClock(true);
    fakeStorage('2026-12-25');
    freeze('2026-12-01T12:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-12-25');
    assert.equal(clock.devTodayOverride(), '2026-12-25');
  });

  test('시각은 실제대로 흐르고, 자정을 넘겨도 날짜는 저장값에 고정된다', async () => {
    const clock = await loadClock(true);
    fakeStorage('2026-12-25');
    freeze('2026-12-01T23:30:00+09:00');
    assert.equal(clock.nowKst(), '2026-12-25T23:30:00');
    mock.timers.tick(31 * 60 * 1000);
    assert.equal(clock.nowKst(), '2026-12-25T00:01:00');
  });

  test('한국 시각 0~9시(UTC로는 전날)에도 한국 날짜', async () => {
    const clock = await loadClock(true);
    fakeStorage(null);
    freeze('2026-12-01T03:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-12-01');
    fakeStorage('2026-12-10');
    assert.equal(clock.todayKst(), '2026-12-10');
  });

  test('과거 날짜도 그대로', async () => {
    const clock = await loadClock(true);
    fakeStorage('2026-11-20');
    freeze('2026-12-01T12:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-11-20');
  });

  for (const broken of ['abc', '2026-02-30', '']) {
    test(`깨진 저장값(${JSON.stringify(broken)})은 무시하고 실제 날짜`, async () => {
      const clock = await loadClock(true);
      fakeStorage(broken);
      freeze('2026-12-01T12:00:00+09:00');
      assert.equal(clock.todayKst(), '2026-12-01');
      assert.equal(clock.devTodayOverride(), null);
    });
  }

  test('저장소를 읽을 수 없으면 실제 날짜', async () => {
    const clock = await loadClock(true);
    stubStorage(() => {
      throw new Error('blocked');
    });
    freeze('2026-12-01T12:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-12-01');
  });
});

describe('clock: 기준 날짜를 무시하는 조건', () => {
  test('운영 조건(DEV=false)에서는 저장값을 무시한다', async () => {
    const clock = await loadClock(false);
    fakeStorage('2026-12-25');
    freeze('2026-12-01T12:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-12-01');
    assert.equal(clock.devTodayOverride(), null);
  });

  test('서버 주소가 있는 개발 모드에서는 저장값을 무시한다', async () => {
    const clock = await loadClock(true, 'https://api.example.test');
    fakeStorage('2026-12-25');
    freeze('2026-12-01T12:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-12-01');
    assert.equal(clock.devTodayOverride(), null);
  });

  test('서버 주소가 `/`처럼 정규화하면 빈 문자열이어도 실서버 모드라 저장값을 무시한다', async () => {
    const clock = await loadClock(true, '/');
    fakeStorage('2026-12-25');
    freeze('2026-12-01T12:00:00+09:00');
    assert.equal(clock.todayKst(), '2026-12-01');
    assert.equal(clock.devTodayOverride(), null);
  });
});
