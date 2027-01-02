import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';
import type { Database } from 'sql.js';

import { createDatabase } from '../src/shared/db/createDatabase';
import { DEV_SEED_FILES, SCHEMA_FILES, SEED_FILES } from '../src/shared/db/sqlFiles';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

// 영역별 SQL 파일(db/)을 sqlFiles.ts의 순서로 읽어 만든 DB가 쓸 수 있는 상태인지 본다.
// 행 수는 고정하지 않는다. 파일 순서가 틀리거나 시드가 빠지면 아래 관계가 깨진다.

const count = (db: Database, sql: string) =>
  Number(db.exec(`SELECT COUNT(*) ${sql}`)[0].values[0][0]);

const tablesOf = (db: Database) =>
  db
    .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")[0]
    .values.map(([name]) => String(name));

const rowsOf = (db: Database) =>
  new Map(tablesOf(db).map((table) => [table, count(db, `FROM ${table}`)]));

const emptyTablesOf = (db: Database) =>
  [...rowsOf(db)].flatMap(([table, rows]) => (rows === 0 ? [table] : [])).sort();

/** 화면에서 저장할 때만 채워져 시드에는 없는 표. */
const FILLED_AT_RUNTIME = ['score_snapshot'];
/** 제출과 정정 이력은 개발용 시드에만 있다. */
const DEV_ONLY = [
  'attendance_record_history',
  'attendance_submission',
  'submission_evidence',
  'submission_item',
];

/** 있으면 안 되는 행. 뒤 파일이 앞 파일의 행을 읽어 만드는 값이라, 순서가 틀리면 여기에 걸린다. */
const BROKEN_ROWS = {
  '주차가 없는 반기': `FROM activity_season s
    WHERE NOT EXISTS (SELECT 1 FROM season_week w WHERE w.activity_season_id = s.id)`,
  '점수 규칙이 없는 반기': 'FROM activity_season WHERE score_rule_set_id IS NULL',
  '현재 그룹장이 없는 스터디': `FROM activity_group g WHERE g.group_type = 'STUDY' AND g.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM admin_group_leader l WHERE l.current_group_id = g.id)`,
  '구성원이 없는 스터디': `FROM activity_group g WHERE g.group_type = 'STUDY' AND g.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM group_membership m WHERE m.group_id = g.id)`,
  '출석부가 없는 스터디 회차': `FROM study_round r
    WHERE NOT EXISTS (SELECT 1 FROM attendance_session s WHERE s.study_round_id = r.id)`,
  '출결 칸이 없는 제출': `FROM attendance_submission s
    WHERE NOT EXISTS (SELECT 1 FROM submission_item i WHERE i.submission_id = s.id)`,
};

function assertUsable(db: Database) {
  assert.deepEqual(db.exec('PRAGMA foreign_key_check'), []);
  for (const [name, sql] of Object.entries(BROKEN_ROWS)) assert.equal(count(db, sql), 0, name);
}

test('db/의 모든 SQL 파일이 읽는 목록(sqlFiles.ts)에 한 번씩 들어 있다', () => {
  const listed = [...SCHEMA_FILES, ...SEED_FILES, ...DEV_SEED_FILES];
  const onDisk = readdirSync(new URL('../db/', import.meta.url)).filter((name) =>
    name.endsWith('.sql'),
  );
  assert.deepEqual([...listed].sort(), onDisk.sort());
});

test('기본 시드만으로 표가 채워지고 서로 맞는다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  assertUsable(db);
  assert.deepEqual(emptyTablesOf(db), [...FILLED_AT_RUNTIME, ...DEV_ONLY].sort());
});

test('개발용 시드는 기본 시드에 더하기만 하고 관계를 깨지 않는다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const before = rowsOf(db);
  db.run(devSeedSql);

  assertUsable(db);
  assert.deepEqual(emptyTablesOf(db), FILLED_AT_RUNTIME);
  for (const [table, rows] of rowsOf(db)) {
    assert.ok(rows >= (before.get(table) ?? 0), `${table}의 행이 줄었다`);
  }
});
