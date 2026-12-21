import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';
import { readFileSync } from 'node:fs';

import type {
  SeasonScoreRow,
  SeasonStudyGroup,
} from '../src/entities/attendance/model/seasonScoreDto';
import { studyMemberScore } from '../src/pages/attendance-internal-category/model/studyScoreView';
import { readSeasonScores } from '../src/shared/api/mock/routes/seasonScoreRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');

test('스터디장 판별은 회원 ID를 쓰고 멘멘·친바 중 멘멘 점수에만 그룹 가점을 더한다', async () => {
  const db = createDatabase(
    await initSqlJs(),
    [read('schema.sql'), read('event-schema.sql')].join('\n'),
    [read('seed.sql'), read('event-seed.sql'), read('seed-dev.sql')].join('\n'),
  );
  db.run("UPDATE users SET name = '동명이인', term = rowid + 100");
  const scores = readSeasonScores(db, 27, new URLSearchParams('unit=VACATION'));
  const leaders = scores.rows.flatMap((row) =>
    row.study_groups.filter((group) => group.is_leader).map((group) => ({ row, group })),
  );
  assert.ok(leaders.length > 0);
  for (const { row, group } of leaders) {
    const primary = studyMemberScore(row, group, group.study_kind === 'MENMEN' ? '멘멘' : '');
    assert.equal(primary.isLeader, true);
    assert.equal(
      studyMemberScore(
        row,
        {
          ...group,
          planned_sessions: 7,
          confirmed_round_count: 6,
        },
        '',
      ).hasAllStudyRounds,
      false,
    );
    assert.equal(
      studyMemberScore(
        row,
        {
          ...group,
          planned_sessions: 7,
          confirmed_round_count: 7,
          present_count: 6,
        },
        '',
      ).hasAllStudyRounds,
      true,
    );
    assert.equal(
      primary.totalScore,
      (group.points ?? 0) + group.fail_penalty + group.leader_points,
    );
    if (group.study_kind === 'MENMEN') {
      const chinba = studyMemberScore(row, group, '친바');
      assert.equal(chinba.isLeader, false);
      assert.equal(chinba.totalScore, group.chinba_points ?? 0);
    }
  }
  assert.ok(scores.rows.some((row) => row.study_groups.some((group) => !group.is_leader)));
  for (const row of scores.rows) {
    assert.equal(
      row.study_groups.reduce((sum, group) => sum + group.leader_points, 0),
      row.study_leader_bonus.points,
    );
    for (const group of row.study_groups.filter((group) => !group.is_leader)) {
      assert.equal(group.leader_points, 0);
      assert.equal(studyMemberScore(row, group, '').isLeader, false);
    }
  }
  db.close();
});

test('#299 명세(ATT-72) 응답 예시의 미이수 그룹은 감점을 fail_penalty로 받아 멘멘 점수에 넣는다', () => {
  const row = {
    enrollment_id: 201,
    member_id: 1,
    name: '김보아',
    name_suffix: null,
    term: 26,
    track: 'ANALYSIS',
  } as SeasonScoreRow;
  const group = {
    group_id: 21,
    is_leader: true,
    name: '멘멘 스터디 A',
    study_kind: 'MENMEN',
    period_type: 'VACATION',
    planned_sessions: 7,
    evaluation_count: 7,
    confirmed_round_count: 7,
    present_count: 4,
    absent_count: 3,
    attendance_rate: 57.14,
    study_result: 'FAIL',
    points: 0,
    fail_penalty: -5,
    chinba_present_count: 2,
    chinba_points: 1,
    leader_points: 1,
    subtotal: -3,
  } satisfies SeasonStudyGroup;
  assert.equal(studyMemberScore(row, group, '멘멘').totalScore, -4);
  assert.equal(studyMemberScore(row, group, '친바').totalScore, 1);
});
