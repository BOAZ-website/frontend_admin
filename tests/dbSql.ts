import { readFileSync } from 'node:fs';

import type { Database } from 'sql.js';

import { execute } from '../src/shared/db/createDatabase';
import { DEV_SEED_FILES, joinSqlFiles, SCHEMA_FILES, SEED_FILES } from '../src/shared/db/sqlFiles';

// 테스트는 vite의 ?raw를 쓰지 못해 파일을 직접 읽는다. 목록과 순서는 앱과 같은 sqlFiles.ts를 쓴다.
const read = (name: string) => readFileSync(new URL(`../db/${name}`, import.meta.url), 'utf8');

/** 임시 DB 스키마 전체(행사 DB 포함). */
export const schemaSql = joinSqlFiles(SCHEMA_FILES, read);
/** 기본 시드 전체(행사 DB 포함). */
export const seedSql = joinSqlFiles(SEED_FILES, read);
/** 개발용 시드. 기본 시드 다음에 실행한다. */
export const devSeedSql = joinSqlFiles(DEV_SEED_FILES, read);

/**
 * 26-2 ADV 팀장 입력 주차(4주차부터)의 승인된 제출과 기록을 지운다. 4주차의 승인 대기 제출 둘은 남는다.
 * 아직 내지 않은 주차에서 시작하는 테스트가 쓴다.
 */
export function clearAdvLeaderWeeks(db: Database): void {
  const weeks = 'SELECT id FROM season_week WHERE activity_season_id = 27 AND week_no >= 4';
  const sessions = `SELECT id FROM attendance_session WHERE activity_type = 'ADV' AND week_id IN (${weeks})`;
  const submissions = `SELECT id FROM attendance_submission
    WHERE round_no IS NULL AND status = 'CONFIRMED' AND week_id IN (${weeks})`;
  for (const table of ['attendance_record_history', 'attendance_record'])
    execute(db, `DELETE FROM ${table} WHERE session_id IN (${sessions})`);
  execute(db, `DELETE FROM attendance_session WHERE id IN (${sessions})`);
  for (const table of ['submission_item', 'submission_evidence'])
    execute(db, `DELETE FROM ${table} WHERE submission_id IN (${submissions})`);
  execute(db, `DELETE FROM attendance_submission WHERE id IN (${submissions})`);
}
