import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

import { IS_DEV_ACCOUNTS_ENABLED } from '@/shared/config/devAccounts';

import eventSchemaSql from '../../../db/event-schema.sql?raw';
import eventSeedSql from '../../../db/event-seed.sql?raw';
import schemaSql from '../../../db/schema.sql?raw';
import seedSql from '../../../db/seed.sql?raw';

import { createDatabase } from './createDatabase';

let databasePromise: Promise<Database> | null = null;

/**
 * 앱 전체가 공유하는 임시 DB. 처음 호출될 때 만든다.
 * 유저 DB(schema.sql + seed.sql)와 행사 DB(event-schema.sql + event-seed.sql)를 따로 정의하고,
 * 임시 구현에서는 한 SQLite에 함께 올린다. 행사 DB 쪽은 유저 DB 테이블과 외래 키·조인 없이 동작한다.
 *
 * 개발 모드(IS_DEV_ACCOUNTS_ENABLED, src/shared/config/devAccounts.ts)에서는 devDatabase.ts가 연다.
 * - 브라우저에 저장본이 있으면 그 상태로 열어 새로고침해도 진행 상태가 남는다(devSnapshot.ts).
 * - 저장본이 없으면 시드에 db/seed-dev.sql(개발용 계정·반기 예시)을 더해 만든다.
 * - 배포 빌드에서는 개발용 시드와 저장본을 쓰지 않고, 새로고침하면 시드 상태로 다시 만든다.
 */
export function getDatabase(): Promise<Database> {
  if (!databasePromise) {
    databasePromise = initSqlJs({
      locateFile: () => sqlWasmUrl,
    })
      .then(async (SQL) => {
        const schema = `${schemaSql}\n${eventSchemaSql}`;
        const seed = `${seedSql}\n${eventSeedSql}`;
        if (IS_DEV_ACCOUNTS_ENABLED) {
          const { openDevDatabase } = await import('./devDatabase');
          return openDevDatabase(SQL, schema, seed);
        }
        const db = createDatabase(SQL, schema, seed);
        const { seedArchivedSeasonScores } = await import('../api/mock/routes/seasonScoreRoutes');
        seedArchivedSeasonScores(db);
        return db;
      })
      .catch((error: unknown) => {
        databasePromise = null;
        throw error;
      });
  }

  return databasePromise;
}
