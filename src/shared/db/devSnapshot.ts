/**
 * 개발 모드(임시 API)의 임시 DB 저장본. 새로고침해도 반기 전환·출결 입력 같은 진행 상태가 남게 한다.
 * 배포 빌드에서는 불러오지 않는다(database.ts의 IS_DEV_ACCOUNTS_ENABLED 분기 안에서만 가져옴).
 *
 * 저장본은 브라우저 IndexedDB에 한 개만 둔다. 열쇠(snapshotKeyOf)는 저장 형식 버전, 시작 상태(시나리오) ID,
 * 스키마·시드 SQL로 만든다. 셋 중 하나라도 바뀌면 이전 저장본을 버리고 새 시드로 시작한다.
 *
 * ponytail: 탭 여러 개가 같은 저장본에 쓰면 마지막에 쓴 탭이 이긴다. 개발 편의 기능이라 탭 간 잠금은 두지 않음.
 */
import type { Database, SqlJsStatic } from 'sql.js';

const DB_NAME = 'boaz_dev';
/** 저장 형식이 바뀌면 올린다. 이전 형식의 저장본은 열쇠가 달라 쓰지 않는다. */
const SNAPSHOT_FORMAT_VERSION = 1;
/** 저장본을 읽는 데 이만큼 넘게 걸리면 포기하고 시드로 시작한다. */
const LOAD_TIMEOUT_MS = 3000;
/** 고른 시작 상태(시나리오) ID. 개발용 패널이 쓰고 devDatabase.ts가 읽는다. */
export const DEV_SCENARIO_KEY = 'boaz_dev_scenario';
const STORE = 'snapshot';
const KEY = 'db';

interface Snapshot {
  seedKey: string;
  bytes: Uint8Array;
}

/** SQL 문자열의 짧은 열쇠(FNV-1a 32비트). 같은 문자열이면 같은 값이다. */
export function seedKeyOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}-${(hash >>> 0).toString(16)}`;
}

/** 저장본 열쇠. 형식 버전·시나리오·스키마와 시드가 모두 같아야 같은 값이다. */
export function snapshotKeyOf(sqlText: string, scenarioId: string): string {
  return `v${SNAPSHOT_FORMAT_VERSION}:${scenarioId}:${seedKeyOf(sqlText)}`;
}

/** 저장본이 지금 시드로 만든 것일 때만 그 바이트를 돌려준다. */
export function bytesFor(snapshot: unknown, seedKey: string): Uint8Array | null {
  if (typeof snapshot !== 'object' || snapshot === null) return null;
  const { seedKey: savedKey, bytes } = snapshot as Partial<Snapshot>;
  return savedKey === seedKey && bytes instanceof Uint8Array ? bytes : null;
}

/**
 * 저장본 바이트로 DB를 연다. 깨진 저장본이면 null(시드로 시작).
 * sql.js는 export()와 바이트로 연 DB에서 외래 키 검사를 끄므로 다시 켠다(ON DELETE CASCADE가 동작하게).
 */
export function restoreSnapshot(SQL: SqlJsStatic, bytes: Uint8Array): Database | null {
  try {
    const db = new SQL.Database(bytes);
    // 깨진 파일은 여는 순간이 아니라 첫 쿼리에서 실패하므로 바로 확인한다.
    db.exec('PRAGMA integrity_check');
    db.run('PRAGMA foreign_keys = ON');
    return db;
  } catch (error) {
    console.error(
      '개발용 임시 DB 저장본이 깨져 시드로 시작합니다:',
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB를 열지 못했습니다.'));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB 요청이 실패했습니다.'));
    });
  } finally {
    db.close();
  }
}

/** 정해진 시간 안에 끝나지 않으면 실패로 본다. */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${ms}ms 안에 끝나지 않았습니다.`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** 지금 시드에 맞는 저장본. 없거나, 열쇠가 다르거나, 시간이 넘거나, 저장소를 쓸 수 없으면 null. */
export async function loadDevSnapshot(seedKey: string): Promise<Uint8Array | null> {
  try {
    const snapshot = await withTimeout(
      run('readonly', (store) => store.get(KEY)),
      LOAD_TIMEOUT_MS,
    );
    return bytesFor(snapshot, seedKey);
  } catch (error) {
    console.error(
      '개발용 임시 DB 저장본을 읽지 못해 시드로 시작합니다:',
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

/** 초기화를 시작하면 true. 그 뒤로 들어오는 저장은 버린다(새로고침 전에 지운 저장본이 되살아나지 않게). */
let clearing = false;
let pendingSave: Promise<unknown> = Promise.resolve();

export async function saveDevSnapshot(seedKey: string, bytes: Uint8Array): Promise<void> {
  if (clearing) return;
  const snapshot: Snapshot = { seedKey, bytes };
  const save = run('readwrite', (store) => store.put(snapshot, KEY));
  pendingSave = save.catch(() => undefined);
  await save;
}

/** 저장본을 지운다. 진행 중인 저장은 끝나기를 기다린 뒤 지우고, 이후 저장은 받지 않는다. 호출한 쪽이 곧 새로고침한다. */
export async function clearDevSnapshot(): Promise<void> {
  clearing = true;
  await pendingSave;
  await run('readwrite', (store) => store.delete(KEY));
}
