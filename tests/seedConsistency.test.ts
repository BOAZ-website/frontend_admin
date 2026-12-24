import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

// 시드의 값끼리 서로 맞는지(#393). 표마다 어긋난 행을 찾아 0건인지 본다.

const SEEDS = [
  { name: '기본 시드', sql: seedSql },
  { name: '개발용 시드', sql: `${seedSql}\n${devSeedSql}` },
];

/** 회원 15는 본인 부문(엔지니어링)과 다른 분석 조에 일부러 넣어 둔 회원이라 부문 검사에서 뺀다. */
const CROSS_TRACK_MEMBER_ID = 15;

/** 어긋난 행을 찾는 질의. 결과가 없어야 한다. */
const MISMATCHES: { name: string; sql: string }[] = [
  {
    name: '주차 날짜는 BASE 1주차 시작일부터 센 n번째 휴강 아닌 공통 주차의 월요일이다',
    sql: `SELECT d.* FROM cohort_week_dates d JOIN activity_season a ON a.id = d.cohort
        WHERE (SELECT count(*) FROM season_week w WHERE w.activity_season_id = d.cohort AND w.is_void = 0
                AND w.start_date BETWEEN a.base_start_on AND d.date) <> d.week_num
           OR NOT EXISTS (SELECT 1 FROM season_week w WHERE w.activity_season_id = d.cohort
                AND w.is_void = 0 AND w.start_date = d.date)`,
  },
  {
    name: 'BASE·ADV 출결 제출은 주차 날짜 이후, 반기 기간 안이다',
    sql: `SELECT s.team_id, s.week_id, s.submitted_at, d.date
        FROM attendance_sessions s JOIN teams t ON t.id = s.team_id
        JOIN cohorts c ON c.cohort = t.semester_cohort JOIN weeks w ON w.id = s.week_id
        LEFT JOIN cohort_week_dates d ON d.cohort = t.semester_cohort AND d.week_num = w.week_num
       WHERE d.date IS NULL OR substr(s.submitted_at, 1, 10) < d.date
          OR substr(s.submitted_at, 1, 10) NOT BETWEEN c.start_date AND c.end_date`,
  },
  {
    name: '스터디 진행일은 스터디 시작일부터 그 기간이 끝나는 날까지다',
    sql: `SELECT r.group_id, r.round_no, r.held_on
        FROM study_round r JOIN activity_group g ON g.id = r.group_id
        JOIN activity_season a ON a.id = g.activity_season_id
        JOIN season_period p ON p.id = g.season_period_id
       WHERE r.held_on > p.end_date OR r.held_on < CASE p.period_type
         WHEN 'VACATION' THEN a.vacation_study_start_on ELSE a.semester_study_start_on END`,
  },
  {
    // submitted_at은 UTC라 한국 날짜로 바꿔 비교한다.
    name: '스터디 제출 시각은 진행일 이후이고, 제출 API와 같은 UTC 형식이다',
    sql: `SELECT s.group_id, s.round_no, s.submitted_at, s.reviewed_at, r.held_on
        FROM attendance_submission s
        JOIN study_round r ON r.group_id = s.group_id AND r.round_no = s.round_no
       WHERE date(s.submitted_at, '+9 hours') < r.held_on
          OR s.reviewed_at < s.submitted_at
          OR s.submitted_at IS NOT strftime('%Y-%m-%dT%H:%M:%fZ', s.submitted_at)
          OR s.reviewed_at IS NOT strftime('%Y-%m-%dT%H:%M:%fZ', s.reviewed_at)`,
  },
  {
    name: '멘멘 조의 부문은 구성원의 부문과 같다',
    sql: `SELECT g.id, g.track, m.id AS member_id, m.track AS member_track
        FROM group_membership gm JOIN activity_group g ON g.id = gm.group_id
        JOIN member_enrollment e ON e.id = gm.enrollment_id JOIN member m ON m.id = e.member_id
       WHERE g.study_kind = 'MENMEN' AND g.track <> m.track AND m.id <> ${CROSS_TRACK_MEMBER_ID}`,
  },
  {
    name: '탈동 회원은 끝나지 않은 반기의 명단, 팀, 스터디에 없다',
    sql: `WITH gone AS (SELECT id FROM member WHERE status IN ('WITHDRAWN', 'EXPELLED')),
        open_season AS (SELECT id FROM activity_season WHERE status <> 'ARCHIVED')
      SELECT 'team' AS place, tm.user_id AS member_id FROM team_members tm
        JOIN teams t ON t.id = tm.team_id
       WHERE tm.user_id IN gone AND t.semester_cohort IN open_season
      UNION ALL SELECT 'enrollment', e.member_id FROM member_enrollment e
       WHERE e.member_id IN gone AND e.deleted_at IS NULL AND e.activity_season_id IN open_season
      UNION ALL SELECT 'study', e.member_id FROM group_membership gm
        JOIN member_enrollment e ON e.id = gm.enrollment_id
       WHERE e.member_id IN gone AND e.activity_season_id IN open_season`,
  },
  {
    name: '지원자는 회원과 이름, 이메일이 겹치지 않는다',
    sql: `SELECT a.id, m.id AS member_id FROM applicants a
        JOIN member m ON m.name = a.name OR (m.email <> '' AND m.email = a.email)`,
  },
  {
    name: '평가가 없는 지원자는 합격이 아니다',
    sql: `SELECT id FROM applicants WHERE final_decision = 'PASS'
        AND id NOT IN (SELECT applicant_id FROM applicant_eval)`,
  },
  {
    name: '이메일은 모두 example.com이다',
    sql: `SELECT email FROM (SELECT email FROM member UNION ALL SELECT email FROM applicants
        UNION ALL SELECT email FROM users)
       WHERE email <> '' AND email NOT LIKE '%@example.com'`,
  },
  {
    // 지운 대상은 시드에 없는 것이 맞다.
    name: '감사 로그의 대상은 시드에 있다(삭제 기록 제외)',
    sql: `SELECT l.occurred_at, l.action, l.target_type, t.value FROM audit_log l, json_each(l.target_ids) t
       WHERE l.action NOT LIKE '%_DELETE' AND NOT CASE l.target_type
         WHEN 'ADMIN' THEN t.value IN (SELECT CAST(id AS TEXT) FROM admin)
         WHEN 'HOST' THEN t.value IN (SELECT CAST(id AS TEXT) FROM admin WHERE role = 'HOST')
         WHEN 'USER' THEN t.value IN (SELECT CAST(id AS TEXT) FROM member)
         WHEN 'APPLICATION' THEN t.value IN (SELECT CAST(id AS TEXT) FROM applicants)
         WHEN 'RECRUITMENT' THEN t.value IN (SELECT CAST(id AS TEXT) FROM recruitment)
         WHEN 'EVENT' THEN t.value IN (SELECT id FROM events)
         WHEN 'SCORE_RULE' THEN t.value IN (SELECT id FROM score_rules)
         WHEN 'TEAM' THEN t.value IN (SELECT CAST(id AS TEXT) FROM activity_group UNION SELECT id FROM teams)
         WHEN 'CONTENT' THEN CASE json_extract(l.detail, '$.kind')
           WHEN 'ARCHIVE' THEN t.value IN (SELECT CAST(id AS TEXT) FROM archive)
           WHEN 'REVIEW' THEN t.value IN (SELECT CAST(id AS TEXT) FROM review)
           WHEN 'FAQ' THEN t.value IN (SELECT CAST(id AS TEXT) FROM faq)
           WHEN 'CURRICULUM' THEN t.value IN (SELECT CAST(id AS TEXT) FROM curriculum)
           ELSE 0 END
         ELSE 0 END`,
  },
  {
    name: '계정 생성 기록의 시각은 그 계정이 만들어진 시각과 같다',
    sql: `SELECT l.occurred_at, a.id, a.created_at FROM audit_log l
        JOIN admin a ON l.target_ids = json_array(CAST(a.id AS TEXT))
       WHERE l.action = 'ADMIN_ACCOUNT_CREATE' AND l.occurred_at <> a.created_at`,
  },
];

for (const seed of SEEDS) {
  for (const { name, sql } of MISMATCHES) {
    test(`${seed.name}: ${name}`, async () => {
      const db = createDatabase(await initSqlJs(), schemaSql, seed.sql);

      const mismatched = queryAll(db, sql);

      assert.deepEqual(mismatched, []);
    });
  }
}
