import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { findTeam, listMembers, loadSessions } from '../src/shared/api/mock/queries';
import { createDatabase } from '../src/shared/db/createDatabase';
import { schemaSql as schema, seedSql as seed } from './dbSql';

const TRACK_IDS = [27, 26].flatMap((cohort) =>
  ['analysis', 'vis', 'eng'].map((track) => `base_${cohort}_${track}`),
);

async function setup() {
  const db = createDatabase(await initSqlJs(), schema, seed);
  const sessionsOf = (id: string) => loadSessions(db, findTeam(db, id, 'BASE'));
  return { db, sessionsOf };
}

test('BASE 시드: 27기(현재)와 26기(지난 기수)의 트랙·트랙원·1~8주차 출결이 DB에 있다', async () => {
  const { db, sessionsOf } = await setup();
  for (const id of TRACK_IDS) assert.ok(listMembers(db, findTeam(db, id, 'BASE')).length > 0, id);

  // 27기: 1·2주차(종료)는 제출 완료, 3주차(진행 중)는 미제출·전원 미정, 그 뒤는 예정
  const [week1, , week3] = sessionsOf('base_27_analysis');
  assert.equal(week1.submitted, true);
  assert.ok(week1.records.some((record) => record.status !== 'unmarked'));
  assert.equal(week3.submitted, false);
  assert.ok(week3.records.every((record) => record.status === 'unmarked'));
  assert.deepEqual(
    sessionsOf('base_27_analysis').map((session) => session.weekNum),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );

  // 26기(지난 기수)는 8주차까지 모두 제출 완료
  assert.deepEqual(
    sessionsOf('base_26_analysis').map((session) => session.submitted),
    Array(8).fill(true),
  );
});

test('BASE에는 비대면 상태가 없다', async () => {
  const { sessionsOf } = await setup();
  for (const id of TRACK_IDS)
    assert.ok(
      sessionsOf(id).every((session) => session.records.every((r) => r.status !== 'remote')),
      id,
    );
});
