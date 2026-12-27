import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type {
  SeasonScores,
  SeasonStudyGroup,
} from '../src/entities/attendance/model/seasonScoreDto';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { adminAccountRoutes } from '../src/shared/api/mock/routes/adminAccountRoutes';
import {
  seedArchivedSeasonScores,
  seasonScoreRoutes,
} from '../src/shared/api/mock/routes/seasonScoreRoutes';
import { scoreRoutes } from '../src/shared/api/mock/routes/scoreRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

test('ATT-72 reads LIVE and frozen SNAPSHOT scores, sorted by role, term desc, name', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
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
  // 순위와 병행 수료 여부는 주지 않고, 구분(BASE → ADV) → 기수 내림차순 → 이름 순이다.
  assert.ok(live.rows.every((row) => !('rank' in row) && !('is_parallel_completed' in row)));
  assert.deepEqual(
    live.rows.map((row) => row.enrollment_id),
    [...live.rows]
      .sort(
        (a, b) =>
          Number(a.season_role === 'ADV') - Number(b.season_role === 'ADV') ||
          b.term - a.term ||
          a.name.localeCompare(b.name, 'ko'),
      )
      .map((row) => row.enrollment_id),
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
  // 미이수 감점·그룹 소계 분리 전 저장본(감점은 음수 points, 팀장 가점은 leader_bonus_points)도 같은 응답이다.
  assert.ok(archived.rows.some((row) => row.study_groups.some((group) => group.fail_penalty < 0)));
  for (const { id, payload } of db
    .exec('SELECT id, payload FROM score_snapshot')[0]!
    .values.map(([id, payload]) => ({ id, payload: JSON.parse(String(payload)) }))) {
    payload.row.study_groups = payload.row.study_groups.map((group: Partial<SeasonStudyGroup>) => {
      const legacy = {
        ...group,
        points: group.points == null ? null : group.points + group.fail_penalty!,
        leader_bonus_points: group.leader_points,
      };
      delete legacy.fail_penalty;
      delete legacy.leader_points;
      delete legacy.subtotal;
      return legacy;
    });
    delete payload.row.study_kind_subtotals;
    db.run('UPDATE score_snapshot SET payload = ? WHERE id = ?', [JSON.stringify(payload), id]);
  }
  assert.deepEqual(call(26).data, archived);
  // 이수 배점이 음수여도 구형 저장본 변환은 부호가 아니라 판정(study_result)으로 감점을 나눈다.
  // 저장본은 종류(SESSION·EVENT·STUDY)마다 한 줄이라 같은 등록의 줄을 모두 고친다.
  const target = archived.rows.find((row) => row.study_groups[0]?.study_result === 'COMPLETE')!;
  const where = "WHERE json_extract(payload, '$.row.enrollment_id') = ?";
  db.run(
    `UPDATE score_snapshot SET payload = json_set(payload, '$.row.study_groups[0].points', -1) ${where}`,
    [target.enrollment_id],
  );
  const converted = call(26).data.rows.find((row) => row.enrollment_id === target.enrollment_id)!
    .study_groups[0]!;
  assert.deepEqual([converted.points, converted.fail_penalty], [-1, 0]);
  db.run(
    `UPDATE score_snapshot SET payload = json_set(payload, '$.row.study_groups[0].points', ?) ${where}`,
    [target.study_groups[0]!.points, target.enrollment_id],
  );
  db.run("UPDATE activity_group SET planned_sessions = 100 WHERE group_type = 'STUDY'");
  assert.deepEqual(call(26).data, archived);
});

test('ATT-72 counts a DIRECT round only after every current member is recorded', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, seedSql);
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
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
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
  assert.ok(groups.some((group) => group.is_leader && group.leader_points === 1));
  for (const row of rows) {
    const leader =
      row.scores
        .find((score) => score.kind === 'STUDY')
        ?.details.find((detail) => detail.rule_key === 'STUDY_LEADER')?.subtotal ?? 0;
    const perGroup = row.study_groups.reduce((sum, group) => sum + group.leader_points, 0);
    assert.equal(leader, perGroup, `${row.name} 팀장 가점`);
  }
});

test('#299 스터디 점수 응답은 ATT-72대로 미이수 감점·팀장 가점·그룹 소계·종류별 소계를 나눠 준다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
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
  // 시드에 미이수 그룹이 있어야 이 테스트가 의미가 있다.
  assert.ok(groups.some((group) => group.study_result === 'FAIL'));
  for (const group of groups) {
    if (group.study_result === 'FAIL') {
      assert.equal(group.points, 0);
      assert.ok(group.fail_penalty < 0);
    } else assert.equal(group.fail_penalty, 0);
    assert.equal(
      group.subtotal,
      (group.points ?? 0) + group.fail_penalty + (group.chinba_points ?? 0) + group.leader_points,
    );
  }
  for (const row of rows) {
    assert.deepEqual(
      row.study_kind_subtotals.map((item) => item.study_kind),
      ['MENMEN', 'GENERAL'],
    );
    for (const { study_kind, subtotal } of row.study_kind_subtotals) {
      const kindGroups = row.study_groups.filter((group) => group.study_kind === study_kind);
      assert.equal(
        subtotal,
        kindGroups.reduce((sum, group) => sum + group.subtotal, 0),
      );
    }
    // 팀장만 맡고 구성원이 아닌 그룹의 가점은 study_groups에 줄이 없어 STUDY 소계에만 있다.
    if (row.study_status === 'LEADER_ONLY') continue;
    const study = row.scores.find((score) => score.kind === 'STUDY');
    assert.equal(
      study?.subtotal,
      row.study_groups.reduce((sum, group) => sum + group.subtotal, 0) +
        row.study_none_penalty.points,
      `${row.name} STUDY 소계`,
    );
  }
});

test('병행 가점은 반기를 마감한 뒤 병행 부문 줄의 점수에만 들어간다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter([...seasonScoreRoutes, ...adminAccountRoutes, ...scoreRoutes]);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const bonusOf = (query = '', memberId = 71) =>
    (
      router.dispatch(
        db,
        'GET',
        `/api/v1/admin/attendance/seasons/27/scores${query}`,
        undefined,
      ) as {
        data: SeasonScores;
      }
    ).data.rows
      .find((row) => row.member_id === memberId)
      ?.scores.find((score) => score.kind === 'SESSION')
      ?.details.find((detail) => detail.rule_key === 'PARALLEL_COMPLETED')?.subtotal;
  const baseTotals = (memberId = 71) =>
    (
      router.dispatch(
        db,
        'GET',
        `/api/v1/attendance/scores?group=BASE&semester=${encodeURIComponent('26-2')}`,
        undefined,
      ) as {
        teams: {
          track: string;
          members: { userId: number; parallelPoints: number; totalScore: number }[];
        }[];
      }
    ).teams.flatMap((team) =>
      team.members
        .filter((member) => member.userId === memberId)
        .map((member) => [team.track, member.parallelPoints, member.totalScore]),
    );

  // 진행 중: 가점 없음. 회원 71은 분석(본래)에서 감점이 없고 엔지니어링(병행)에서 지각 1회다.
  assert.equal(bonusOf(), undefined);
  assert.deepEqual(baseTotals(), [
    ['ANALYSIS', 0, 0],
    ['ENGINEERING', 0, -1],
  ]);

  db.run("UPDATE activity_season SET status = 'ARCHIVED' WHERE id = 27");
  seedArchivedSeasonScores(db);
  assert.equal(bonusOf(), 10);
  assert.equal(bonusOf('?unit=SEMESTER'), 10);
  assert.equal(bonusOf('?unit=VACATION'), undefined);
  assert.deepEqual(baseTotals(), [
    ['ANALYSIS', 0, 0],
    ['ENGINEERING', 10, 9],
  ]);
  // 점수 집계(ATT-72)와 BASE 출결 관리의 병행 가점은 병행 회원마다 같다.
  for (const memberId of [71, 72, 78]) {
    assert.equal(
      baseTotals(memberId).reduce((sum, [, points]) => sum + Number(points), 0),
      bonusOf('', memberId),
      `회원 ${memberId}`,
    );
  }
});
