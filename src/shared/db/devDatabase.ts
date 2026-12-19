import type { Database, SqlJsStatic } from 'sql.js';

import devSeedSql from '../../../db/seed-dev.sql?raw';

import { todayKst } from '@/shared/lib/clock';

import { createDatabase } from './createDatabase';
import { alignSeedDatesToToday } from './devSeedDates';
import { readStorage } from '@/shared/lib/storage';

import {
  DEV_SCENARIO_KEY,
  exportSnapshot,
  loadDevSnapshot,
  restoreSnapshot,
  saveDevSnapshot,
  snapshotKeyOf,
} from './devSnapshot';

/**
 * 개발 모드의 임시 DB. 저장본(devSnapshot.ts)이 있으면 그 상태로 열고, 없으면 시드로 만든다.
 * 임시 API에서만 쓴다. database.ts가 IS_DEV_ACCOUNTS_ENABLED일 때 openDevDatabase를 부르고,
 * mockTransport.ts가 쓰기 요청 뒤 persistDevDatabase를 부른다. 배포 빌드에서는 임시 API가 빠지므로 이 파일도 빠진다.
 */
let devDb: Database | null = null;
let devSeedKey = '';
let saveFailed = false;

/** 시드로 새로 만든 DB에만 넣는 개발용 데이터(저장본에는 이미 들어 있음). */
async function seedDevOnly(db: Database): Promise<void> {
  db.run(devSeedSql);
  const { seedStudySubmissions } = await import('../api/mock/studyStorage');
  seedStudySubmissions(db);
  const { seedArchivedSeasonScores } = await import('../api/mock/routes/seasonScoreRoutes');
  seedArchivedSeasonScores(db);
  // 실제 날짜로 잡힌 시드(지금 모집 중인 공고)를 개발용 기준 날짜로 옮긴다.
  alignSeedDatesToToday(db, todayKst());
}

export async function openDevDatabase(
  SQL: SqlJsStatic,
  schemaSql: string,
  seedSql: string,
): Promise<Database> {
  const scenarioId = readStorage(DEV_SCENARIO_KEY) ?? 'today';
  devSeedKey = snapshotKeyOf(`${schemaSql}\n${seedSql}\n${devSeedSql}`, scenarioId);
  const { bytes, unreadable } = await loadDevSnapshot(devSeedKey);
  const restored = bytes ? restoreSnapshot(SQL, bytes) : null;
  if (restored) {
    devDb = restored;
    return devDb;
  }
  devDb = createDatabase(SQL, schemaSql, seedSql);
  await seedDevOnly(devDb);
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
    await saveDevSnapshot(devSeedKey, exportSnapshot(devDb));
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
