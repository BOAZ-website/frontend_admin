/**
 * 개발용 임시 DB 저장본(devSnapshot.ts)의 열쇠 판정. 시드가 바뀌면 이전 저장본을 쓰지 않아야 한다.
 * IndexedDB 읽기·쓰기는 브라우저에서만 동작하므로 여기서는 순수 함수만 본다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import {
  bytesFor,
  exportSnapshot,
  restoreSnapshot,
  seedKeyOf,
  snapshotKeyOf,
  withTimeout,
} from '../src/shared/db/devSnapshot';

test('같은 시드는 같은 열쇠, 한 글자만 달라도 다른 열쇠', () => {
  assert.equal(seedKeyOf('CREATE TABLE a (id);'), seedKeyOf('CREATE TABLE a (id);'));
  assert.notEqual(seedKeyOf('CREATE TABLE a (id);'), seedKeyOf('CREATE TABLE b (id);'));
});

test('열쇠가 같은 저장본만 쓰고, 다르거나 모양이 틀리면 버린다', () => {
  const bytes = new Uint8Array([1, 2, 3]);
  assert.equal(bytesFor({ seedKey: 'k1', bytes }, 'k1'), bytes);
  assert.equal(bytesFor({ seedKey: 'k0', bytes }, 'k1'), null);
  assert.equal(bytesFor({ seedKey: 'k1', bytes: [1, 2, 3] }, 'k1'), null);
  assert.equal(bytesFor(undefined, 'k1'), null);
});

test('저장본 바이트로 연 DB는 저장 직전 상태를 그대로 가진다', async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE season (id INTEGER, status TEXT); INSERT INTO season VALUES (27, 'ARCHIVED');",
  );
  const restored = new SQL.Database(bytesFor({ seedKey: 'k', bytes: db.export() }, 'k')!);
  assert.deepEqual(restored.exec('SELECT status FROM season WHERE id = 27')[0].values, [
    ['ARCHIVED'],
  ]);
});

test('저장본으로 연 DB와 저장한 뒤의 DB 모두 외래 키 검사가 켜져 있다', async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`PRAGMA foreign_keys = ON;
    CREATE TABLE season (id INTEGER PRIMARY KEY);
    CREATE TABLE week (id INTEGER, season_id INTEGER REFERENCES season (id) ON DELETE CASCADE);
    INSERT INTO season VALUES (1); INSERT INTO week VALUES (10, 1);`);
  const restored = restoreSnapshot(SQL, db.export())!;
  restored.run('DELETE FROM season WHERE id = 1');
  assert.deepEqual(restored.exec('SELECT COUNT(*) FROM week')[0].values, [[0]]);
});

test('깨진 저장본은 null을 돌려줘 시드로 시작하게 한다', async () => {
  const SQL = await initSqlJs();
  const original = console.error;
  console.error = () => undefined;
  try {
    assert.equal(restoreSnapshot(SQL, new Uint8Array([1, 2, 3])), null);
  } finally {
    console.error = original;
  }
});

test('저장본 열쇠는 시나리오가 다르면 달라진다', () => {
  const sql = 'CREATE TABLE a (id);';
  assert.equal(snapshotKeyOf(sql, '26-2-ended'), snapshotKeyOf(sql, '26-2-ended'));
  assert.notEqual(snapshotKeyOf(sql, '26-2-ended'), snapshotKeyOf(sql, 'today'));
  assert.match(snapshotKeyOf(sql, 'today'), /^v\d+:today:/);
});

test('정해진 시간을 넘기면 실패로 본다', async () => {
  const never = new Promise<string>(() => undefined);
  await assert.rejects(withTimeout(never, 10), /10ms/);
  assert.equal(await withTimeout(Promise.resolve('ok'), 10), 'ok');
});

test('저장본으로 내보낸 뒤에도 원래 DB의 외래 키 검사가 켜져 있다', async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`PRAGMA foreign_keys = ON;
    CREATE TABLE season (id INTEGER PRIMARY KEY);
    CREATE TABLE week (id INTEGER, season_id INTEGER REFERENCES season (id) ON DELETE CASCADE);
    INSERT INTO season VALUES (1); INSERT INTO week VALUES (10, 1);`);
  exportSnapshot(db);
  db.run('DELETE FROM season WHERE id = 1');
  assert.deepEqual(db.exec('SELECT COUNT(*) FROM week')[0].values, [[0]]);
});
