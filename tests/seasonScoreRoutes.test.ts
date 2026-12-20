import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { adminAccountRoutes } from '../src/shared/api/mock/routes/adminAccountRoutes';
import {
  seedArchivedSeasonScores,
  seasonScoreRoutes,
} from '../src/shared/api/mock/routes/seasonScoreRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');

test('ATT-72 reads LIVE and frozen SNAPSHOT scores, with filters preserving ranks', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(
    SQL,
    [read('schema.sql'), read('event-schema.sql')].join('\n'),
    [read('seed.sql'), read('event-seed.sql'), read('seed-dev.sql')].join('\n'),
  );
  seedArchivedSeasonScores(db);
  const router = createRouter([...seasonScoreRoutes, ...adminAccountRoutes]);
  const call = (id: number, query = '') =>
    router.dispatch(
      db,
      'GET',
      `/api/v1/admin/attendance/seasons/${id}/scores${query}`,
      undefined,
    ) as {
      status: number;
      data: SeasonScores;
    };
  assert.throws(
    () => call(27),
    (error) => error instanceof ApiError && error.status === 401,
  );
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const live = call(27).data;
  assert.equal(live.source, 'LIVE');
  assert.equal(live.unit, 'SEASON');
  assert.ok(live.rows.some((row) => row.study_groups.length > 0));
  assert.deepEqual(
    live.rows[0]?.scores.map((score) => score.kind),
    ['SESSION', 'EVENT', 'STUDY'],
  );
  assert.ok(
    live.rows.every(
      (row) => row.total_score === row.scores.reduce((sum, score) => sum + score.subtotal, 0),
    ),
  );
  const vacation = call(27, '?unit=VACATION&season_role=BASE').data;
  assert.ok(vacation.rows.length > 0);
  assert.ok(
    vacation.rows.every(
      (row) =>
        row.season_role === 'BASE' &&
        row.study_groups.every((study) => study.period_type === 'VACATION'),
    ),
  );
  const archived = call(26).data;
  assert.equal(archived.source, 'SNAPSHOT');
  assert.ok(archived.rows.length > 0);
  const { term, track } = archived.rows[0]!;
  const filtered = call(26, `?term=${term},999&track=${track}`).data.rows;
  assert.deepEqual(
    filtered,
    archived.rows.filter((row) => row.term === term && row.track === track),
  );
  assert.throws(
    () => call(27, '?unit=UNKNOWN'),
    (error) => error instanceof ApiError && error.code === 'INVALID_PARAMETER_TYPE',
  );
  // 필드 추가 전에 확정된 저장본도 같은 study_none_penalty를 돌려준다(저장된 감점 상세 기준, 재계산 없음).
  assert.ok(archived.rows.every((row) => row.study_none_penalty.is_final));
  db.run("UPDATE score_snapshot SET payload = json_remove(payload, '$.row.study_none_penalty')");
  assert.deepEqual(call(26).data, archived);
  db.run("UPDATE activity_group SET planned_sessions = 100 WHERE group_type = 'STUDY'");
  assert.deepEqual(call(26).data, archived);
});

test('ATT-72 counts a DIRECT round only after every current member is recorded', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(
    SQL,
    [read('schema.sql'), read('event-schema.sql')].join('\n'),
    [read('seed.sql'), read('event-seed.sql')].join('\n'),
  );
  const router = createRouter([...seasonScoreRoutes, ...adminAccountRoutes]);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const firstTwo = db.exec(
    "SELECT id FROM member_enrollment WHERE activity_season_id = 27 AND season_role = 'BASE' ORDER BY id LIMIT 2",
  )[0]?.values;
  assert.equal(firstTwo?.length, 2);
  const firstId = Number(firstTwo![0][0]);
  const secondId = Number(firstTwo![1][0]);
  db.run(`
    INSERT INTO activity_group (id, activity_season_id, season_period_id, group_type, study_kind, name, planned_sessions)
    VALUES (10001, 27, 11, 'STUDY', 'GENERAL', 'ATT-72 회차 검증', 7);
    INSERT INTO group_membership(group_id, enrollment_id) VALUES (10001, ${firstId}), (10001, ${secondId});
    INSERT INTO study_round(id, group_id, round_no, held_on) VALUES (10001, 10001, 1, '2026-07-06');
    INSERT INTO attendance_session(id, activity_season_id, activity_type, study_round_id, study_row)
    VALUES (10001, 27, 'STUDY', 10001, 'GENERAL');
    INSERT INTO attendance_record(session_id, enrollment_id, status, source)
    VALUES (10001, ${firstId}, 'PRESENT', 'DIRECT');
  `);
  const score = () =>
    (
      router.dispatch(db, 'GET', '/api/v1/admin/attendance/seasons/27/scores', undefined) as {
        data: SeasonScores;
      }
    ).data.rows
      .find((row) => row.enrollment_id === firstId)
      ?.study_groups.find((group) => group.group_id === 10001);
  assert.equal(score()?.confirmed_round_count, 0);
  assert.equal(score()?.present_count, 0);
  db.run(
    "INSERT INTO attendance_record(session_id, enrollment_id, status, source) VALUES (10001, ?, 'ABSENT_STUDY', 'DIRECT')",
    [secondId],
  );
  assert.equal(score()?.evaluation_count, 7);
  assert.equal(score()?.confirmed_round_count, 1);
  assert.equal(score()?.present_count, 1);
});

test('#266 팀장 가점은 스터디마다 주고, 회원 합계와 스터디별 가점의 합이 같다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(
    SQL,
    [read('schema.sql'), read('event-schema.sql')].join('\n'),
    [read('seed.sql'), read('event-seed.sql'), read('seed-dev.sql')].join('\n'),
  );
  seedArchivedSeasonScores(db);
  const router = createRouter([...seasonScoreRoutes, ...adminAccountRoutes]);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const rows = [26, 27].flatMap(
    (id) =>
      (
        router.dispatch(db, 'GET', `/api/v1/admin/attendance/seasons/${id}/scores`, undefined) as {
          data: SeasonScores;
        }
      ).data.rows,
  );
  const groups = rows.flatMap((row) => row.study_groups);
  // 시드에 팀장을 맡은 스터디가 있어야 이 테스트가 의미가 있다.
  assert.ok(groups.some((group) => group.is_leader && group.leader_bonus_points === 1));
  for (const row of rows) {
    const leader =
      row.scores
        .find((score) => score.kind === 'STUDY')
        ?.details.find((detail) => detail.rule_key === 'STUDY_LEADER')?.subtotal ?? 0;
    const perGroup = row.study_groups.reduce((sum, group) => sum + group.leader_bonus_points, 0);
    assert.equal(leader, perGroup, `${row.name} 팀장 가점`);
  }
});
