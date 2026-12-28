/**
 * 개발 모드(임시 API)의 임시 DB 저장본. 새로고침해도 반기 전환·출결 입력 같은 진행 상태가 남게 한다.
 * 배포 빌드에는 들어가지 않는다. main.tsx가 shouldUseMockApi()일 때만 임시 API(mock/browser)와 개발용 패널(DevClockPanel)을
 * 동적으로 불러오고, 이 파일은 그 둘을 통해서만 불러온다.
 *
 * 저장본은 브라우저 IndexedDB에 시나리오(devScenarios.ts)마다 하나씩 둔다. 시나리오를 오가도 각자 바꾼 데이터가 남는다.
 * 열쇠(snapshotKeyOf)는 저장 형식 버전, 시나리오 ID, 스키마·시드 SQL로 만든다. 하나라도 바뀌면 그 저장본을 버리고 새 시드로 시작한다.
 *
 * ponytail: 탭 여러 개가 같은 저장본에 쓰면 마지막에 쓴 탭이 이긴다. 개발 편의 기능이라 탭 간 잠금은 두지 않음.
 */
import type { Database, SqlJsStatic } from 'sql.js';

const DB_NAME = 'boaz_dev';
/** 저장 형식이 바뀌면 올린다. 이전 형식의 저장본은 열쇠가 달라 쓰지 않는다. */
const SNAPSHOT_FORMAT_VERSION = 6;
/** IndexedDB 작업(읽기·저장·지우기)이 이만큼 넘게 걸리면 실패로 본다. 저장소가 응답하지 않아도 화면이 멈추지 않게. */
const STORAGE_TIMEOUT_MS = 3000;
/** 고른 시나리오 ID. 개발용 패널이 쓰고 devDatabase.ts가 읽는다. */
export const DEV_SCENARIO_KEY = 'boaz_dev_scenario';
const STORE = 'snapshot';
/** 시나리오별 저장본의 IndexedDB 열쇠. */
const recordKeyOf = (scenarioId: string) => `db:${scenarioId}`;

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

/** DB를 저장본 바이트로 내보낸다. sql.js의 export()가 외래 키 검사를 끄므로 바로 다시 켠다. */
export function exportSnapshot(db: Database): Uint8Array {
  const bytes = db.export();
  db.run('PRAGMA foreign_keys = ON');
  return bytes;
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

/**
 * 저장본 읽기 결과. unreadable은 저장소가 실패했거나 시간이 넘은 경우로, 저장본이 있을 수도 있다.
 * 이때는 시드로 시작하되 바로 저장하지 않는다(읽지 못한 저장본을 시드로 덮어쓰지 않게).
 */
export type LoadedSnapshot = { bytes: Uint8Array | null; unreadable: boolean };

/** 그 시나리오의 지금 시드에 맞는 저장본. 없거나 열쇠가 다르면 bytes가 null이다. */
export async function loadDevSnapshot(
  scenarioId: string,
  seedKey: string,
): Promise<LoadedSnapshot> {
  try {
    const snapshot = await withTimeout(
      run('readonly', (store) => store.get(recordKeyOf(scenarioId))),
      STORAGE_TIMEOUT_MS,
    );
    const bytes = bytesFor(snapshot, seedKey);
    if (snapshot !== undefined && !bytes) {
      console.warn(
        '스키마나 시드가 바뀌어 개발용 임시 DB 저장본을 버리고 처음 상태로 시작합니다.',
      );
    }
    return { bytes, unreadable: false };
  } catch (error) {
    console.error(
      '개발용 임시 DB 저장본을 읽지 못해 시드로 시작합니다. 이번에 쓰기를 하면 이전 저장본을 덮어씁니다:',
      error instanceof Error ? error.message : String(error),
    );
    return { bytes: null, unreadable: true };
  }
}

/**
 * 저장·지우기를 한 줄로 세운다. 저장마다 연결을 따로 열므로, 줄을 세우지 않으면 먼저 시작한 저장이
 * 나중 저장이나 지우기 뒤에 기록될 수 있다.
 */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

/** 지우는 중이면 true. 그 사이 들어온 저장은 버린다(지운 저장본이 새로고침 전에 되살아나지 않게). 지우기에 실패하면 되돌린다. */
let clearing = false;

export function saveDevSnapshot(
  scenarioId: string,
  seedKey: string,
  bytes: Uint8Array,
): Promise<void> {
  const snapshot: Snapshot = { seedKey, bytes };
  return enqueue(async () => {
    if (clearing) return;
    await withTimeout(
      run('readwrite', (store) => store.put(snapshot, recordKeyOf(scenarioId))),
      STORAGE_TIMEOUT_MS,
    );
  });
}

/** 그 시나리오의 저장본을 지운다. 먼저 줄에 선 저장이 모두 끝난 뒤 지운다. 성공하면 호출한 쪽이 새로고침한다. */
export async function clearDevSnapshot(scenarioId: string): Promise<void> {
  clearing = true;
  try {
    await enqueue(() =>
      withTimeout(
        run('readwrite', (store) => store.delete(recordKeyOf(scenarioId))),
        STORAGE_TIMEOUT_MS,
      ),
    );
  } catch (error) {
    clearing = false;
    throw error;
  }
}

/** 시나리오별로 나누기 전(한 개만 두던 때)의 저장본 열쇠. */
const LEGACY_KEY = 'db';

/** 예전 저장본을 지운다. 실패해도 동작에는 영향이 없어 오류를 삼킨다. */
export function removeLegacySnapshot(): Promise<void> {
  return enqueue(() =>
    withTimeout(
      run('readwrite', (store) => store.delete(LEGACY_KEY)),
      STORAGE_TIMEOUT_MS,
    ),
  ).then(
    () => undefined,
    () => undefined,
  );
}
