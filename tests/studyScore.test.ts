import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type {
  AttendanceScoresResponse,
  StudyScoreSummaryResponse,
} from '../src/entities/attendance/model/dto';
import {
  isStudyPeriodEnded,
  lacksValidVacationStudy,
  STUDY_SCORE_DEFAULTS,
  studyLeaderPoints,
  studyRequiredPresent,
  studyResultOf,
  studyResultPoints,
} from '../src/entities/score-rule/model/studyScore';
import { getActiveRule } from '../src/entities/score-rule/model/lib';
import { resolveSemester } from '../src/shared/api/mock/queries';
import { createRouter } from '../src/shared/api/mock/router';
import { listScoreRules } from '../src/shared/api/mock/routes/scoreRuleRoutes';
import { scoreRoutes } from '../src/shared/api/mock/routes/scoreRoutes';
import {
  studyScoreRoutes,
  studyScoreSummary,
} from '../src/shared/api/mock/routes/studyScoreRoutes';
import { createDatabase } from '../src/shared/db/createDatabase';

// ───────── 판정 함수 ─────────

/** 종료된 스터디: 계획 회차만큼 진행했다고 본다. */
const ended = (present: number, planned: number, min: number, held = planned) =>
  studyResultOf({
    presentCount: present,
    plannedSessions: planned,
    roundCount: held,
    heldCount: held,
    isFinal: true,
    minSessions: min,
  });

test('필요 출석은 계획 회차의 70% 올림이다(BE 회의 2026-11-26)', () => {
  assert.equal(studyRequiredPresent(7), 5);
  assert.equal(studyRequiredPresent(8), 6);
  assert.equal(studyRequiredPresent(10), 7);
  assert.equal(studyRequiredPresent(12), 9);
  assert.equal(studyRequiredPresent(15), 11);
});

test('방학 계획 7회 중 5회는 이수, 4회는 미이수다. 학기 계획 10회 중 7회는 이수다', () => {
  assert.equal(ended(5, 7, 7), 'COMPLETE');
  assert.equal(ended(4, 7, 7), 'FAIL');
  assert.equal(ended(7, 10, 10), 'COMPLETE');
  assert.equal(ended(6, 10, 10), 'FAIL');
});

test('방학 계획 10회는 7회 출석이면 이수, 6회는 미이수, 10회는 개근이다', () => {
  assert.equal(ended(7, 10, 7), 'COMPLETE');
  assert.equal(ended(6, 10, 7), 'FAIL');
  assert.equal(ended(10, 10, 7), 'PERFECT');
});

test('운영 기간이 끝났는데 진행 회차가 최소 회차보다 적으면 출석과 관계없이 무효다', () => {
  assert.equal(ended(6, 10, 7, 6), 'VOID');
  assert.equal(ended(9, 10, 10, 9), 'VOID');
  assert.equal(ended(7, 10, 7, 7), 'COMPLETE');
});

test('진행 중에는 무효로 보지 않고, 인정 회차가 없으면 판정 전이다', () => {
  const live = (present: number, rounds: number) =>
    studyResultOf({
      presentCount: present,
      plannedSessions: 7,
      roundCount: rounds,
      heldCount: rounds,
      isFinal: false,
      minSessions: 7,
    });
  assert.equal(live(0, 0), 'NOT_EVALUATED');
  assert.equal(live(3, 3), 'FAIL');
  assert.equal(ended(0, 7, 7), 'FAIL');
});

test('팀장 가점은 본인 이수와 상관없이 주고, 무효인 스터디에서만 0이다', () => {
  const rule = STUDY_SCORE_DEFAULTS;
  assert.equal(studyLeaderPoints(rule, true, 'FAIL'), 1);
  assert.equal(studyLeaderPoints(rule, true, 'VOID'), 0);
  assert.equal(studyLeaderPoints(rule, false, 'COMPLETE'), 0);
});

test('방학 감점은 유효한 방학 스터디가 하나도 없을 때만 대상이다. 학기 스터디는 보지 않는다', () => {
  assert.equal(lacksValidVacationStudy([]), true);
  assert.equal(lacksValidVacationStudy([{ periodType: 'VACATION', result: 'VOID' }]), true);
  assert.equal(lacksValidVacationStudy([{ periodType: 'VACATION', result: 'FAIL' }]), false);
  assert.equal(lacksValidVacationStudy([{ periodType: 'SEMESTER', result: 'COMPLETE' }]), true);
});

test('방학 스터디는 학기 스터디 1주차 시작일 당일부터 끝나고, 학기 스터디는 끝 날짜 다음 날부터 끝난다', () => {
  assert.equal(isStudyPeriodEnded('VACATION', '2026-09-07', '2026-08-23', '2026-09-06'), false);
  assert.equal(isStudyPeriodEnded('VACATION', '2026-09-07', '2026-08-23', '2026-09-07'), true);
  assert.equal(isStudyPeriodEnded('SEMESTER', '2026-09-07', '2026-12-13', '2026-12-13'), false);
  assert.equal(isStudyPeriodEnded('SEMESTER', '2026-09-07', '2026-12-13', '2026-12-14'), true);
});

test('판정 점수: 개근 +3(이수 점수를 더하지 않음), 이수 +1, 미이수 -5, 무효 0, 판정 전은 미부여', () => {
  const rule = STUDY_SCORE_DEFAULTS;
  assert.equal(studyResultPoints(rule, 'PERFECT'), 3);
  assert.equal(studyResultPoints(rule, 'COMPLETE'), 1);
  assert.equal(studyResultPoints(rule, 'FAIL'), -5);
  assert.equal(studyResultPoints(rule, 'VOID'), 0);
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

async function dispatch(path: string, extraSql = ''): Promise<StudyScoreSummaryResponse> {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  db.run(fixture + extraSql);
  return createRouter(studyScoreRoutes).dispatch(
    db,
    'GET',
    path,
    undefined,
  ) as StudyScoreSummaryResponse;
}

test('종료 반기 기간별 표: 팀장은 이수 +1과 팀장 +1, 미이수는 -5', async () => {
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
  assert.equal(fail?.noneCompletedPenalty, 0);
  assert.equal(fail?.totalScore, -5);
});

test('멘멘은 개근 +3에 친바 출석 1건당 0.5점을 더하고 멘토 여부를 준다', async () => {
  const { rows } = await dispatch('/api/v1/attendance/study-scores?semester=26-1&period=방학');
  const group = rows.find((row) => row.userId === 't_mentor')?.studyGroups[0];
  assert.equal(group?.study_kind, 'MENMEN');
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

// 운영 기간 종료는 오늘 날짜로 정해서, 26-2 방학 운영 기간을 먼 미래까지 늘려 진행 중으로 만든다.
const KEEP_26_2_RUNNING = `
UPDATE activity_season SET semester_study_start_on = '2099-01-01' WHERE id = 27;
UPDATE season_period SET end_date = '2099-12-31' WHERE activity_season_id = 27;
`;

test('진행 중 반기에서 진행한 회차가 없으면 판정 전이고 점수·감점을 주지 않는다', async () => {
  const { rows, isFinal } = await dispatch(
    '/api/v1/attendance/study-scores?semester=26-2&period=방학',
    KEEP_26_2_RUNNING,
  );
  assert.equal(isFinal, false);
  const live = rows.find((row) => row.userId === 't_live');
  assert.equal(live?.studyGroups[0]?.studyResult, 'NOT_EVALUATED');
  assert.equal(live?.studyGroups[0]?.points, null);
  assert.equal(live?.noneCompletedPenalty, 0);
  assert.equal(live?.totalScore, 0);
});

test('반기가 진행 중이어도 스터디 운영 기간이 끝나면 판정하고, 진행 회차가 최소 회차보다 적으면 무효다', async () => {
  const { rows, isFinal } = await dispatch(
    '/api/v1/attendance/study-scores?semester=26-2&period=방학',
    "UPDATE activity_season SET semester_study_start_on = '2000-01-01' WHERE id = 27;",
  );
  assert.equal(isFinal, false);
  const group = rows.find((row) => row.userId === 't_live')?.studyGroups[0];
  assert.equal(group?.studyResult, 'VOID');
  assert.equal(group?.points, 0);
});

// 방학 최소 7회를 못 채운 스터디(계획 5·6회)는 무효(엑셀 3-1), 이수는 계획 회차의 70%(계획 7회면 5회)다.
test('개발 시드의 26-1 스터디 예시를 운영 기준으로 계산한다', async () => {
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
  assert.equal(totalOf('정마루'), -3);
  assert.equal(totalOf('한빛솔'), 1.5);
  assert.equal(totalOf('문새봄'), 8);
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
  let compared = 0;
  for (const row of summary.rows) {
    for (const group of row.studyGroups) {
      const members = scores.teams
        .find((team) => team.teamId === group.groupId)
        ?.members.filter((member) => member.userId === row.userId);
      assert.ok(members?.length);
      const chinba = members.find((member) => member.subType === '친바');
      const study = members.find((member) => member.subType !== '친바');
      assert.equal(study?.points, group.points);
      assert.equal(study?.leader_bonus, group.leaderBonus);
      assert.equal(study?.attendedCount, group.presentCount);
      assert.equal(chinba?.chinba_points ?? null, group.chinbaPoints);
      assert.equal(chinba?.attendedCount ?? null, group.chinbaPresentCount);
      assert.equal(
        members.reduce((total, member) => total + member.totalScore, 0),
        group.totalScore,
      );
      compared++;
    }
  }
  assert.ok(compared > 0);
});

test('방학 감점은 반기 합계에만 한 번 반영하고, 유효한 방학 스터디가 있으면(미이수여도) 면제한다', async () => {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  db.run(fixture);
  const semester = resolveSemester(db, '26-1');
  const rule = getActiveRule(listScoreRules(db));
  assert.ok(rule);
  const penalty = (userId: string, period?: '방학' | '학기') =>
    studyScoreSummary(db, semester, rule, period).rows.find((row) => row.userId === userId)
      ?.noneCompletedPenalty;
  // 유일한 방학 스터디를 미이수: 스터디 -5만 받고 방학 감점은 없다(엑셀: 합계 -5)
  assert.equal(penalty('t_fail'), 0);
  // 방학 스터디가 하나도 없음: 반기 합계에서 -5, 기간별 표에서는 0
  assert.equal(penalty('t_none'), -5);
  assert.equal(penalty('t_none', '방학'), 0);
});

test('출석부만 있고 아무도 입력하지 않은 회차는 진행 회차로 세지 않는다(구형 출결 경로)', async () => {
  const response = await dispatch(
    '/api/v1/attendance/study-scores?semester=26-1&period=방학',
    `
    INSERT INTO users (id, name, term, track) VALUES ('t_empty', '시험빈출석부', 26, 'ANALYSIS');
    INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, period, kind, planned_sessions, created_at)
    VALUES ('t_blank', 'STUDY', 26, 26, 'ANALYSIS', '시험 빈 출석부', '시험 빈 출석부', 't_empty', '방학', 'GENERAL', 7, '2026-01-01');
    INSERT INTO team_members (id, team_id, user_id, sort_order, is_mentor) VALUES ('tm_empty', 't_blank', 't_empty', 0, 0);
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 7)
    INSERT INTO attendance_sessions (team_id, week_id) SELECT 't_blank', 'w' || i FROM n;
  `,
  );
  const group = response.rows.find((row) => row.userId === 't_empty')?.studyGroups[0];
  assert.equal(group?.studyResult, 'VOID');
  assert.equal(group?.points, 0);
  assert.equal(group?.leaderBonus, 0);
});
