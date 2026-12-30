/**
 * 개발용 임시 DB(devDatabase.ts)의 탭 상태: 시나리오·날짜 고정, 읽기 실패 세션의 저장 차단, 저장 실패 전달.
 * import.meta.glob을 쓰므로 vite ssr로 로드하고, IndexedDB는 저장본에 필요한 만큼만 흉내 낸다.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test, { after, afterEach, before, beforeEach, mock } from 'node:test';

import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { createServer, type ViteDevServer } from 'vite';

import { schemaSql, seedSql } from './dbSql';

const names = ['localStorage', 'indexedDB'] as const;
const originals = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));

const storage = new Map<string, string>();
const records = new Map<string, unknown>();
const broken = { get: false, put: false };

/** 요청 객체를 돌려주고 다음 차례에 성공이나 실패를 알린다. */
function request(result: unknown, fail = false) {
  const req = { result, error: null, onsuccess: () => {}, onerror: () => {} };
  queueMicrotask(() => (fail ? req.onerror() : req.onsuccess()));
  return req;
}
const store = {
  get: (key: string) => request(records.get(key), broken.get),
  put: (value: unknown, key: string) => {
    if (!broken.put) records.set(key, value);
    return request(key, broken.put);
  },
  delete: (key: string) => request(records.delete(key)),
};

let server: ViteDevServer;
let SQL: SqlJsStatic;
let dev: typeof import('../src/shared/db/devDatabase');
let clock: typeof import('../src/shared/lib/clock');

before(async () => {
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { '@': join(import.meta.dirname, '..', 'src') } },
    server: { middlewareMode: true, hmr: false },
    define: { 'import.meta.env.DEV': 'true', 'import.meta.env.VITE_API_BASE_URL': '""' },
  });
  const fakes = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
    indexedDB: {
      open: () => request({ transaction: () => ({ objectStore: () => store }), close: () => {} }),
    },
  };
  for (const name of names) {
    Object.defineProperty(globalThis, name, { value: fakes[name], configurable: true });
  }
  dev = (await server.ssrLoadModule('/src/shared/db/devDatabase.ts')) as typeof dev;
  clock = (await server.ssrLoadModule('/src/shared/lib/clock.ts')) as typeof clock;
  SQL = await initSqlJs();
});

beforeEach(() => {
  storage.clear();
  records.clear();
  broken.get = false;
  broken.put = false;
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T23:50:00+09:00') });
  mock.method(console, 'error', () => {});
});

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

after(async () => {
  names.forEach((name, index) => {
    const original = originals[index];
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  });
  await server.close();
});

const open = () => dev.openDevDatabase(SQL, schemaSql, seedSql);

test('저장본이 없으면 실패 없이 시작해 저장한다', async () => {
  await open();
  assert.deepEqual(dev.getDevDbState(), {
    scenarioId: 'today',
    loadFailed: false,
    saveFailed: false,
  });
  assert.ok(records.has('db:today'));
});

test('다른 탭이 시나리오를 바꿔도 연 때의 시나리오와 날짜를 쓴다', async () => {
  storage.set('boaz_dev_scenario', '26-2-ended');
  await open();
  records.clear();
  storage.set('boaz_dev_scenario', '26-2-semester');
  storage.set('boaz_dev_today', '2026-11-02');
  await dev.persistDevDatabase();
  assert.equal(clock.todayKst(), '2026-12-14');
  assert.equal(dev.getDevDbState().scenarioId, '26-2-ended');
  assert.deepEqual([...records.keys()], ['db:26-2-ended']);
});

test('실제 오늘 시나리오도 자정이 지나면 연 날짜를 그대로 쓴다', async () => {
  await open();
  mock.timers.tick(20 * 60 * 1000);
  assert.equal(clock.nowKst(), '2026-12-01T00:10:00');
});

test('저장본을 읽지 못한 세션은 기존 저장본에 저장하지 않는다', async () => {
  const saved = { seedKey: '이전', bytes: new Uint8Array([1]) };
  records.set('db:today', saved);
  broken.get = true;
  await open();
  await dev.persistDevDatabase();
  assert.equal(dev.getDevDbState().loadFailed, true);
  assert.equal(records.get('db:today'), saved);
});

test('깨진 저장본도 덮어쓰지 않는다', async () => {
  await open();
  const { seedKey } = records.get('db:today') as { seedKey: string };
  const saved = { seedKey, bytes: new Uint8Array([1, 2, 3]) };
  records.set('db:today', saved);
  await open();
  assert.equal(dev.getDevDbState().loadFailed, true);
  assert.equal(records.get('db:today'), saved);
});

test('저장 실패를 구독자에게 알리고, 다시 저장되면 거둔다', async () => {
  await open();
  const seen: boolean[] = [];
  const unsubscribe = dev.subscribeDevDbState(() => seen.push(dev.getDevDbState().saveFailed));
  broken.put = true;
  await dev.persistDevDatabase();
  await dev.persistDevDatabase();
  broken.put = false;
  await dev.persistDevDatabase();
  unsubscribe();
  assert.deepEqual(seen, [true, false]);
});
