/**
 * 반기 표(activity_season)와 옛 화면용 호환 뷰(cohorts, semester_member_terms), 반기 확정 자동 명단(ATT-82) seed 검사.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');

async function openDb() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(read('schema.sql'));
  db.exec(read('seed.sql'));
  return db;
}

const rows = (db: Awaited<ReturnType<typeof openDb>>, sql: string) => db.exec(sql)[0]?.values ?? [];

test('cohorts view maps activity_season status to the old current and preparing flags', async () => {
  const db = await openDb();
  assert.deepEqual(
    rows(
      db,
      'SELECT cohort, semester_label, is_current, is_preparing FROM cohorts ORDER BY cohort',
    ),
    [
      [26, '26-1', 0, 0],
      [27, '26-2', 1, 0],
    ],
  );
  assert.deepEqual(
    rows(db, 'SELECT term FROM semester_member_terms WHERE cohort = 27 ORDER BY term'),
    [[26], [27]],
  );
});

test('old API update through the cohorts view changes activity_season status', async () => {
  const db = await openDb();
  db.run('UPDATE cohorts SET is_current = 0 WHERE cohort = 27');
  db.run('UPDATE cohorts SET is_current = 1 WHERE cohort = 26');
  assert.deepEqual(rows(db, 'SELECT id, status FROM activity_season ORDER BY id'), [
    [26, 'ACTIVE'],
    [27, 'ARCHIVED'],
  ]);
});

test('active season roster holds every active member of its BASE and ADV terms', async () => {
  const db = await openDb();
  const missing = rows(
    db,
    `SELECT u.id FROM activity_season s JOIN users u ON u.term IN (s.base_term, s.adv_term)
      WHERE s.status = 'ACTIVE' AND u.club_status = 'ACTIVE' AND u.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM member_enrollment e
                         WHERE e.activity_season_id = s.id AND e.member_id = u.id AND e.deleted_at IS NULL)`,
  );
  assert.deepEqual(missing, []);
});
