/**
 * 개발 모드 시드의 날짜 옮기기(#259): 실제 날짜 기준으로 잡힌 29기 공고가 기준 날짜를 따라 "모집 중"으로 보인다.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { alignSeedDatesToToday } from '../src/shared/db/devSeedDates';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');

async function seededDb() {
  return createDatabase(
    await initSqlJs(),
    `${read('schema.sql')}\n${read('event-schema.sql')}`,
    `${read('seed.sql')}\n${read('event-seed.sql')}`,
  );
}

const recruitment = (db: Awaited<ReturnType<typeof seededDb>>, id: number) =>
  queryAll<{ start_date: string; end_date: string; schedule: string }>(
    db,
    'SELECT start_date, end_date, schedule FROM recruitment WHERE id = ?',
    [id],
  )[0];

test('29기 공고는 기준 날짜 10일 전에 접수를 시작해 기준 날짜를 포함하는 기간으로 옮겨진다', async () => {
  const db = await seededDb();
  const before = recruitment(db, 3);
  alignSeedDatesToToday(db, '2027-01-04');
  const after = recruitment(db, 3);

  assert.equal(after.start_date, '2026-12-25T00:00:00');
  assert.equal(after.end_date, '2027-01-24T23:59:59');
  // 일정 단계 사이 간격은 그대로이고, 첫 단계는 접수 기간과 같다.
  const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
  const oldSteps = JSON.parse(before.schedule) as { start: string; end: string }[];
  const newSteps = JSON.parse(after.schedule) as { start: string; end: string; step: string }[];
  assert.equal(newSteps.length, oldSteps.length);
  assert.deepEqual(
    [newSteps[0].start, newSteps[0].end],
    [after.start_date.slice(0, 10), after.end_date.slice(0, 10)],
  );
  newSteps.forEach((step, i) => {
    assert.equal(days(newSteps[0].start, step.start), days(oldSteps[0].start, oldSteps[i].start));
    assert.equal(days(step.start, step.end), days(oldSteps[i].start, oldSteps[i].end));
  });
});

test('다른 공고(28기·27기)의 날짜는 옮기지 않고, 같은 날짜로 두 번 불러도 결과가 같다', async () => {
  const db = await seededDb();
  const others = [recruitment(db, 1), recruitment(db, 2)];
  alignSeedDatesToToday(db, '2026-11-02');
  const once = recruitment(db, 3);
  alignSeedDatesToToday(db, '2026-11-02');
  assert.deepEqual(recruitment(db, 3), once);
  assert.deepEqual([recruitment(db, 1), recruitment(db, 2)], others);
});
