import type { Database, SqlJsStatic } from 'sql.js';

import { DEV_TODAY_KEY, todayKst } from '@/shared/lib/clock';

import { createDatabase } from './createDatabase';
import { applyDevScenario, devScenarioOf, type DevScenario } from './devScenarios';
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
let devScenarioId = '';
let saveFailed = false;

/** 시드로 새로 만든 DB에만 넣는 개발용 데이터와 시나리오(저장본에는 이미 들어 있음). */
async function seedDevOnly(db: Database, scenario: DevScenario): Promise<void> {
  db.run(devSeedSql);
  const { seedStudySubmissions } = await import('../api/mock/studyStorage');
  seedStudySubmissions(db);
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
  const scenario = devScenarioOf(readStorage(DEV_SCENARIO_KEY));
  // 업무상 오늘을 시나리오 날짜에 맞춘다(예전 패널에서 따로 저장한 날짜가 남아 있어도 어긋나지 않게).
  if (scenario.date) writeStorage(DEV_TODAY_KEY, scenario.date);
  else removeStorage(DEV_TODAY_KEY);
  devScenarioId = scenario.id;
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
  // 저장본을 읽지 못했으면 바로 저장하지 않는다(있을지 모르는 저장본을 시드로 덮어쓰지 않게).
  if (!unreadable) await persistDevDatabase();
  return devDb;
}

/**
 * 지금 임시 DB를 저장본으로 남긴다. 임시 API가 쓰기 요청을 처리한 뒤 부른다.
 * 저장하지 못해도 화면 동작은 계속한다(새로고침하면 마지막 저장본이나 시드로 돌아감). 실패가 이어지는 동안에는 처음 한 번만 알린다.
 */
export async function persistDevDatabase(): Promise<void> {
  if (!devDb) return;
  try {
    await saveDevSnapshot(devScenarioId, devSeedKey, exportSnapshot(devDb));
    saveFailed = false;
  } catch (error) {
    if (saveFailed) return;
    saveFailed = true;
    console.error(
      '개발용 임시 DB를 저장하지 못했습니다. 새로고침하면 지금 상태가 사라집니다:',
      error instanceof Error ? error.message : String(error),
    );
  }
}
