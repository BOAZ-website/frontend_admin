import type { Database, SqlJsStatic } from 'sql.js';

import { isMixedMode } from '@/shared/api/mixedMode';
import { DEV_TODAY_KEY, pinDevToday, todayKst } from '@/shared/lib/clock';

import { createDatabase } from './createDatabase';
import {
  applyDevScenario,
  DEFAULT_DEV_SCENARIO,
  devScenarioOf,
  type DevScenario,
} from './devScenarios';
import { readStorage, removeStorage, writeStorage } from '@/shared/lib/storage';

import {
  DEV_SCENARIO_KEY,
  exportSnapshot,
  loadDevSnapshot,
  removeLegacySnapshot,
  restoreSnapshot,
  saveDevSnapshot,
  snapshotKeyOf,
} from './devSnapshot';
import { DEV_SEED_FILES, joinSqlFiles } from './sqlFiles';

const devSeedFiles = import.meta.glob<string>('../../../db/*-seed-dev.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const devSeedSql = joinSqlFiles(DEV_SEED_FILES, (name) => devSeedFiles[`../../../db/${name}`]);

/**
 * 개발 모드의 임시 DB. 저장본(devSnapshot.ts)이 있으면 그 상태로 열고, 없으면 시드로 만든다.
 * 임시 API에서만 쓴다. database.ts가 IS_DEV_ACCOUNTS_ENABLED일 때 openDevDatabase를 부르고,
 * mockTransport.ts가 쓰기 요청 뒤 persistDevDatabase를 부른다. 배포 빌드에서는 임시 API가 빠지므로 이 파일도 빠진다.
 */
let devDb: Database | null = null;
let devSeedKey = '';

/** 이 탭의 임시 DB 상태. 개발용 패널이 읽는다. */
export interface DevDbState {
  /** DB를 연 때의 시나리오. 다른 탭이 시나리오를 바꿔도 저장과 초기화는 이 값을 쓴다. */
  scenarioId: string;
  /** 저장본을 읽지 못해 시드로 시작했다. 읽지 못한 저장본을 덮어쓰지 않게 이 세션은 저장하지 않는다. */
  loadFailed: boolean;
  /** 마지막 저장이 실패했다. */
  saveFailed: boolean;
}

let state: DevDbState = {
  scenarioId: DEFAULT_DEV_SCENARIO.id,
  loadFailed: false,
  saveFailed: false,
};
const listeners = new Set<() => void>();

export const getDevDbState = (): DevDbState => state;

export function subscribeDevDbState(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function setState(patch: Partial<DevDbState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/** 시드로 새로 만든 DB에만 넣는 개발용 데이터와 시나리오(저장본에는 이미 들어 있음). */
async function seedDevOnly(db: Database, scenario: DevScenario): Promise<void> {
  db.run(devSeedSql);
  const { seedArchivedSeasonScores } = await import('../api/mock/routes/seasonScoreRoutes');
  seedArchivedSeasonScores(db);
  // 실제 날짜로 잡힌 시드(지금 모집 중인 공고)를 시나리오 날짜로 옮기고, 반기 종료·활성화 같은 처리를 임시 API로 한다.
  const [{ createRouter }, { MOCK_ROUTES }] = await Promise.all([
    import('../api/mock/router'),
    import('../api/mock/mockRoutes'),
  ]);
  const router = createRouter(MOCK_ROUTES);
  applyDevScenario(db, scenario, todayKst(), router.dispatch);
}

export async function openDevDatabase(
  SQL: SqlJsStatic,
  schemaSql: string,
  seedSql: string,
): Promise<Database> {
  // 섞는 모드의 화면은 실제 오늘을 쓰므로(clock.ts) 날짜를 옮기는 시나리오를 열지 않는다.
  const scenario = isMixedMode()
    ? DEFAULT_DEV_SCENARIO
    : devScenarioOf(readStorage(DEV_SCENARIO_KEY));
  // 업무상 오늘을 시나리오 날짜에 맞춘다(예전 패널에서 따로 저장한 날짜가 남아 있어도 어긋나지 않게).
  if (scenario.date) writeStorage(DEV_TODAY_KEY, scenario.date);
  else removeStorage(DEV_TODAY_KEY);
  pinDevToday(scenario.date);
  setState({ scenarioId: scenario.id, loadFailed: false, saveFailed: false });
  void removeLegacySnapshot();
  // 날짜 없는 시나리오는 실제 오늘이 바뀌면 다시 만든다("모집 마감일"이 다음 날 마감된 공고로 남지 않게).
  // 시나리오 정의(날짜, 처리)를 고쳐도 다시 만든다.
  const scenarioKey = scenario.date ? scenario.id : `${scenario.id}@${todayKst()}`;
  devSeedKey = snapshotKeyOf(
    `${schemaSql}\n${seedSql}\n${devSeedSql}\n${JSON.stringify(scenario)}`,
    scenarioKey,
  );
  const { bytes, unreadable } = await loadDevSnapshot(scenario.id, devSeedKey);
  const restored = bytes ? restoreSnapshot(SQL, bytes) : null;
  // 저장본이 없는 것(bytes null)은 실패가 아니다. 저장소가 실패했거나 저장본이 깨진 것만 실패다.
  setState({ loadFailed: unreadable || (bytes !== null && !restored) });
  if (restored) {
    devDb = restored;
    return devDb;
  }
  devDb = createDatabase(SQL, schemaSql, seedSql);
  try {
    await seedDevOnly(devDb, scenario);
  } catch (error) {
    // 시드가 바뀌어 시나리오 처리가 실패하면, 다음 시작은 실제 오늘로 해 시작 실패 화면에 갇히지 않게 한다.
    removeStorage(DEV_SCENARIO_KEY);
    throw error;
  }
  await persistDevDatabase();
  return devDb;
}

/**
 * 지금 임시 DB를 저장본으로 남긴다. 임시 API가 쓰기 요청을 처리한 뒤 부른다.
 * 저장본을 읽지 못한 세션은 저장하지 않는다.
 * 저장하지 못해도 화면 동작은 계속한다(새로고침하면 마지막 저장본이나 시드로 돌아감). 실패는 개발용 패널에 보이고, 콘솔에는 이어지는 동안 한 번만 남긴다.
 */
export async function persistDevDatabase(): Promise<void> {
  if (!devDb || state.loadFailed) return;
  try {
    await saveDevSnapshot(state.scenarioId, devSeedKey, exportSnapshot(devDb));
    if (state.saveFailed) setState({ saveFailed: false });
  } catch (error) {
    if (state.saveFailed) return;
    setState({ saveFailed: true });
    console.error(
      '개발용 임시 DB를 저장하지 못했습니다. 새로고침하면 지금 상태가 사라집니다:',
      error instanceof Error ? error.message : String(error),
    );
  }
}
