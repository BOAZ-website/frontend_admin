import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type {
  AttendanceScoresResponse,
  StudyScoreSummaryResponse,
} from '../src/entities/attendance/model/dto';
import {
  STUDY_SCORE_DEFAULTS,
  studyResultOf,
  studyResultPoints,
} from '../src/entities/score-rule/model/studyScore';
import { createRouter } from '../src/shared/api/mock/router';
import { scoreRoutes } from '../src/shared/api/mock/routes/scoreRoutes';
import { studyScoreRoutes } from '../src/shared/api/mock/routes/studyScoreRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';

// ───────── 판정 함수 ─────────

test('계획 10회에서 7회 출석(정확히 70%)은 이수, 6회는 미이수다', () => {
  assert.equal(studyResultOf(7, 10, 10, true), 'COMPLETE');
  assert.equal(studyResultOf(6, 10, 10, true), 'FAIL');
});

test('계획 회차를 모두 출석하면 개근이고, 계획 9회에서 8회는 이수다', () => {
  assert.equal(studyResultOf(9, 9, 9, true), 'PERFECT');
  assert.equal(studyResultOf(8, 9, 9, true), 'COMPLETE');
});

test('진행 중이고 인정 회차가 없으면 판정 전, 종료 뒤에는 출석 0회도 미이수다', () => {
  assert.equal(studyResultOf(0, 7, 0, false), 'NOT_EVALUATED');
  assert.equal(studyResultOf(0, 7, 0, true), 'FAIL');
});

test('판정 점수: 개근 +3(이수 점수를 더하지 않음), 이수 +1, 미이수 -5, 판정 전은 미부여', () => {
  const rule = STUDY_SCORE_DEFAULTS;
  assert.equal(studyResultPoints(rule, 'PERFECT'), 3);
  assert.equal(studyResultPoints(rule, 'COMPLETE'), 1);
  assert.equal(studyResultPoints(rule, 'FAIL'), -5);
  assert.equal(studyResultPoints(rule, 'NOT_EVALUATED'), null);
});

// ───────── 라우트 ─────────

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;

/** 26-1(종료)과 26-2(진행 중)에 시험용 스터디·회원·출결을 넣는다. */
const fixture = `
INSERT INTO users (id, name, term, track) VALUES
  ('t_lead', '시험팀장', 26, 'ANALYSIS'), ('t_fail', '시험미이수', 26, 'ANALYSIS'),
  ('t_mentor', '시험멘토', 25, 'ANALYSIS'), ('t_none', '시험미배정', 26, 'ANALYSIS'),
  ('t_live', '시험진행', 27, 'ANALYSIS');
INSERT INTO member_enrollment (member_id, activity_season_id, season_role) VALUES ('t_none', 26, 'BASE');
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, period, kind, planned_sessions, created_at) VALUES
  ('t_gen', 'STUDY', 26, 26, 'ANALYSIS', '시험 일반', '시험 일반', 't_lead', '방학', 'GENERAL', 10, '2026-01-01'),
  ('t_men', 'STUDY', 26, 26, 'ANALYSIS', '시험 멘멘', '시험 멘멘', NULL, '방학', 'MENTORING', 7, '2026-01-01'),
  ('t_live_gen', 'STUDY', 27, 27, 'ANALYSIS', '시험 진행', '시험 진행', NULL, '방학', 'GENERAL', 7, '2026-07-01');
INSERT INTO team_members (id, team_id, user_id, sort_order, is_mentor) VALUES
  ('tm_lead', 't_gen', 't_lead', 0, 0), ('tm_fail', 't_gen', 't_fail', 1, 0),
  ('tm_mentor', 't_men', 't_mentor', 0, 1), ('tm_live', 't_live_gen', 't_live', 0, 0);
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 8)
INSERT INTO attendance_sessions (team_id, week_id) SELECT 't_gen', 'w' || i FROM n;
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 7)
INSERT INTO attendance_sessions (team_id, week_id) SELECT 't_men', 'w' || i FROM n;
INSERT INTO attendance_sessions (team_id, week_id) VALUES ('t_live_gen', 'w5');
-- 팀장: 8회 중 7회 출석(계획 10회의 70%), 미이수: 6회 출석
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 8)
INSERT INTO attendance_records (team_id, week_id, member_id, status)
SELECT 't_gen', 'w' || i, 'tm_lead', CASE WHEN i <= 7 THEN 'present' ELSE 'absent' END FROM n
UNION ALL
SELECT 't_gen', 'w' || i, 'tm_fail', CASE WHEN i <= 6 THEN 'present' ELSE 'absent' END FROM n;
-- 멘토: 멘멘 7회 모두 출석, 친바 3회 출석
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 7)
INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status)
SELECT 't_men', 'w' || i, 'tm_mentor', '멘멘', 'present' FROM n
UNION ALL
SELECT 't_men', 'w' || i, 'tm_mentor', '친바', CASE WHEN i <= 3 THEN 'present' ELSE 'absent' END FROM n;
`;

async function dispatch(path: string): Promise<StudyScoreSummaryResponse> {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  db.run(fixture);
  return createRouter(studyScoreRoutes).dispatch(
    db,
    'GET',
    path,
    undefined,
  ) as StudyScoreSummaryResponse;
}

test('종료 반기: 70% 출석 팀장은 이수 +1과 팀장 +1, 미이수는 -5와 이수 0개 감점 -5', async () => {
  const { rows, isFinal } = await dispatch(
    '/api/v1/attendance/study-scores?semester=26-1&period=방학',
  );
  assert.equal(isFinal, true);
  const lead = rows.find((row) => row.userId === 't_lead');
  const fail = rows.find((row) => row.userId === 't_fail');
  assert.deepEqual(
    lead?.studyGroups.map((g) => [g.studyResult, g.points, g.leaderBonus, g.absentCount]),
    [['COMPLETE', 1, 1, 3]],
  );
  assert.equal(lead?.totalScore, 2);
  assert.equal(fail?.studyGroups[0]?.studyResult, 'FAIL');
  assert.equal(fail?.noneCompletedPenalty, -5);
  assert.equal(fail?.totalScore, -10);
});

test('멘멘은 개근 +3에 친바 출석 1건당 0.5점을 더하고 멘토 여부를 준다', async () => {
  const { rows } = await dispatch('/api/v1/attendance/study-scores?semester=26-1&period=방학');
  const group = rows.find((row) => row.userId === 't_mentor')?.studyGroups[0];
  assert.equal(group?.studyResult, 'PERFECT');
  assert.equal(group?.chinbaPresentCount, 3);
  assert.equal(group?.chinbaPoints, 1.5);
  assert.equal(group?.isMentor, true);
  assert.equal(group?.totalScore, 4.5);
});

test('계획 회차보다 진행 회차가 적으면 남은 회차는 null(진행 안 함)이다', async () => {
  const { rows } = await dispatch('/api/v1/attendance/study-scores?semester=26-1&period=방학');
  const rounds = rows.find((row) => row.userId === 't_lead')?.studyGroups[0]?.rounds;
  assert.equal(rounds?.length, 10);
  assert.deepEqual(rounds?.slice(7), ['absent', null, null]);
});

test('소속 스터디가 없는 반기 명단 회원은 미배정 0점이고 감점이 없다', async () => {
  const { rows } = await dispatch('/api/v1/attendance/study-scores?semester=26-1&period=방학');
  const none = rows.find((row) => row.userId === 't_none');
  assert.equal(none?.studyStatus, 'NOT_ASSIGNED');
  assert.equal(none?.totalScore, 0);
});

test('진행 중 반기에서 진행한 회차가 없으면 판정 전이고 점수·감점을 주지 않는다', async () => {
  const { rows, isFinal } = await dispatch(
    '/api/v1/attendance/study-scores?semester=26-2&period=방학',
  );
  assert.equal(isFinal, false);
  const live = rows.find((row) => row.userId === 't_live');
  assert.equal(live?.studyGroups[0]?.studyResult, 'NOT_EVALUATED');
  assert.equal(live?.studyGroups[0]?.points, null);
  assert.equal(live?.noneCompletedPenalty, 0);
  assert.equal(live?.totalScore, 0);
});

// 집계표는 일반 스터디를 결석 횟수로 판정해 계획 6회 중 4회 출석(66.7%)을 이수로 적었다. ATT-72는 70% 미만이라 미이수다.
test('개발 시드의 26-1 스터디 예시를 ATT-72 기준으로 계산한다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  db.run(read('seed-dev.sql'));
  const { rows } = createRouter(studyScoreRoutes).dispatch(
    db,
    'GET',
    '/api/v1/attendance/study-scores?semester=26-1&period=방학',
    undefined,
  ) as StudyScoreSummaryResponse;
  const totalOf = (name: string) => rows.find((row) => row.name === name)?.totalScore;
  assert.equal(totalOf('김가온'), 10.5);
  assert.equal(totalOf('정마루'), 0);
  assert.equal(totalOf('한빛솔'), 1.5);
  assert.equal(totalOf('문새봄'), 3); // 멘멘 5 + SQL 기초 3 + Kaggle 실전 4/6 출석 미이수 -5
  assert.equal(totalOf('홍여름'), 0);
});

test('팀별 점수 API의 스터디 점수는 점수 현황의 같은 스터디 점수와 같다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  db.run(read('seed-dev.sql'));
  const summary = createRouter(studyScoreRoutes).dispatch(
    db,
    'GET',
    '/api/v1/attendance/study-scores?semester=26-1&period=방학',
    undefined,
  ) as StudyScoreSummaryResponse;
  const scores = createRouter(scoreRoutes).dispatch(
    db,
    'GET',
    '/api/v1/attendance/scores?semester=26-1&group=STUDY',
    undefined,
  ) as AttendanceScoresResponse;
  const expected = new Map(
    summary.rows.flatMap((row) =>
      row.studyGroups.map((group) => [`${group.groupId}|${row.userId}`, group.totalScore]),
    ),
  );
  const compared = scores.teams.flatMap((team) =>
    team.members
      .filter(
        (member) => member.subType !== '친바' && expected.has(`${team.teamId}|${member.userId}`),
      )
      .map((member) => {
        assert.equal(
          member.totalScore,
          expected.get(`${team.teamId}|${member.userId}`),
          `${team.teamName} ${member.name}`,
        );
        return member;
      }),
  );
  assert.ok(compared.length > 0);
});
