import { readFileSync } from 'node:fs';

import { DEV_SEED_FILES, joinSqlFiles, SCHEMA_FILES, SEED_FILES } from '../src/shared/db/sqlFiles';

// 테스트는 vite의 ?raw를 쓰지 못해 파일을 직접 읽는다. 목록과 순서는 앱과 같은 sqlFiles.ts를 쓴다.
const read = (name: string) => readFileSync(new URL(`../db/${name}`, import.meta.url), 'utf8');

/** 임시 DB 스키마 전체(행사 DB 포함). */
export const schemaSql = joinSqlFiles(SCHEMA_FILES, read);
/** 기본 시드 전체(행사 DB 포함). */
export const seedSql = joinSqlFiles(SEED_FILES, read);
/** 개발용 시드. 기본 시드 다음에 실행한다. */
export const devSeedSql = joinSqlFiles(DEV_SEED_FILES, read);
