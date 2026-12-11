-- ─────────────────────────── 새 개발용 계정과 MASTER+평가 관련 추가 권한 생성 ───────────────────────────

--1. 회원 정보 생성(test_user는 이름, boaz_dev_all은 id)
INSERT INTO users (id, name, term, track, club_role)
VALUES ('u_dev_full_access', 'test_user', '27','ENGINEERING', 'OPERATOR');

--2. 관리자 계정 생성
INSERT INTO admin (id, user_id, username, password, role, team_name, created_by, created_at, updated_at)
VALUES (41, 'u_dev_full_access','boaz_dev_all','Boaz!2026', 'MASTER', '서비스운영팀', 1, datetime('now'), datetime('now'));

--3. 서류 평가·최종 합불 권한 추가. MASTER 기본 권한에 없는 것은 다른 부문 평가·최종 합불 변경 둘이다. 본인 부문 평가는 기본에도 있어 겹치고, 최종 합불 조회는 기본에 있어 넣지 않는다
INSERT INTO admin_permission_override(admin_id, permission, effect, granted_by, created_at)
VALUES
  (41, 'EVALUATION_OWN_TRACK_WRITE', 'GRANT', 1, datetime('now')),
  (41, 'EVALUATION_ALL_TRACK_WRITE', 'GRANT', 1, datetime('now')),
  (41, 'FINAL_DECISION_WRITE', 'GRANT', 1, datetime('now'));

-- ─────────────────────────── 28기 반기(27-1) 예시 ───────────────────────────
-- 28기부터 분석 부문을 AI로 부른다. 한 BASE 묶음(AI) 안에 28기(AI)와 27기(분석) 회원이 함께 보이는 화면을 개발 서버에서 보려고 넣는다.
-- 이 블록이 들어가면 개발 서버의 진행 반기는 27-1(28기)이고 26-2(27기)는 지난 반기다. 시험이 읽는 seed.sql은 바꾸지 않는다.
UPDATE cohorts SET is_current = 0 WHERE cohort = 27;
UPDATE semester_weeks SET status = 'CLOSED' WHERE cohort = 27;
INSERT INTO cohorts (cohort, semester_label, start_date, end_date, is_current, adv_term, half,
                     base_start_on, adv_start_on, vacation_study_start_on, semester_study_start_on)
VALUES (28, '27-1', '2027-01-01', '2027-06-30', 1, 27, 'H1', '2027-01-04', '2027-01-05', '2027-01-06', '2027-03-03');
INSERT INTO semester_member_terms (cohort, term) VALUES (28, 27), (28, 28);
INSERT INTO season_period (activity_season_id, period_type, start_date, end_date) VALUES
  (28, 'VACATION', '2027-01-04', '2027-02-28'),
  (28, 'SEMESTER', '2027-03-01', '2027-06-27');
-- 공통 주차: seed.sql과 같은 규칙으로 27-1 기간의 월~일 주를 만든다.
WITH RECURSIVE weeks_of(activity_season_id, period_id, monday, last_day) AS (
  SELECT activity_season_id, id, date(start_date, '-6 days', 'weekday 1'), end_date
    FROM season_period WHERE activity_season_id = 28
  UNION ALL
  SELECT activity_season_id, period_id, date(monday, '+7 days'), last_day
    FROM weeks_of WHERE date(monday, '+7 days') <= last_day
),
first_of_monday AS (
  SELECT activity_season_id, monday, MIN(period_id) AS period_id
    FROM weeks_of GROUP BY activity_season_id, monday
)
INSERT INTO season_week (activity_season_id, period_id, week_no, start_date, end_date)
SELECT activity_season_id, period_id, ROW_NUMBER() OVER (ORDER BY monday), monday, date(monday, '+6 days')
  FROM first_of_monday;
UPDATE cohorts SET adv_leader_entry_from_week_id = (
  SELECT w.id FROM season_week w
   WHERE w.activity_season_id = 28
     AND w.week_no = (SELECT a.week_no + 3 FROM season_week a
                       WHERE a.activity_season_id = 28 AND cohorts.adv_start_on BETWEEN a.start_date AND a.end_date))
 WHERE cohort = 28;
-- 1주차 종료, 2주차 진행 중, 3주차부터 진행 예정.
INSERT INTO semester_weeks (cohort, week_id, status)
SELECT 28, id, CASE WHEN week_num = 1 THEN 'CLOSED' WHEN week_num = 2 THEN 'OPEN' ELSE 'UPCOMING' END FROM weeks;
INSERT INTO cohort_week_dates (cohort, week_num, date) VALUES
  (28, 1, '2027-01-04'), (28, 2, '2027-01-11'), (28, 3, '2027-01-18'), (28, 4, '2027-01-25'),
  (28, 5, '2027-02-01'), (28, 6, '2027-02-08'), (28, 7, '2027-02-15'), (28, 8, '2027-02-22');
-- 점수 규칙: 27기 규칙을 그대로 28기 버전으로 둔다.
UPDATE score_rules SET status = 'INACTIVE', end_date = '2026-12-31' WHERE id = 'rule-27';
INSERT INTO score_rules (id, version, term, name, start_date, end_date, status, activated_at, created_by, description,
                         present_score, absent_penalty, unexcused_absent_penalty, late_penalty, early_leave_penalty,
                         unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus, study_leader_bonus)
SELECT 'rule-28', version + 1, 28, 'Version 4', '2027-01-01', NULL, 'ACTIVE', '2027-01-01', '28기 대표진',
       '28기 동계 방학 세션 및 1학기 출결 배점 규정(개발용 예시)', present_score, absent_penalty, unexcused_absent_penalty,
       late_penalty, early_leave_penalty, unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus,
       study_leader_bonus
  FROM score_rules WHERE id = 'rule-27';
UPDATE cohorts SET score_rule_set_id = (SELECT rowid FROM score_rules WHERE id = 'rule-28') WHERE cohort = 28;

-- 28기 회원(가짜 이름). 분석 부문 회원은 화면에서 'AI'로 보인다.
INSERT INTO users (id, name, term, track) VALUES
  ('u_dev28_01', '김하린', 28, 'ANALYSIS'),
  ('u_dev28_02', '이준서', 28, 'ANALYSIS'),
  ('u_dev28_03', '박소율', 28, 'ANALYSIS'),
  ('u_dev28_04', '최윤호', 28, 'VISUALIZATION'),
  ('u_dev28_05', '정다온', 28, 'VISUALIZATION'),
  ('u_dev28_06', '한지율', 28, 'ENGINEERING'),
  ('u_dev28_07', '오시우', 28, 'ENGINEERING');
INSERT INTO members (id, user_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM users WHERE id LIKE 'u_dev28_%';

-- BASE 트랙: 28기 회원에 27기 회원 몇 명을 함께 넣어, AI 묶음에 28기(AI)와 27기(분석)가 같이 보이게 한다.
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('base_28_analysis', 'BASE', 28, 28, 'ANALYSIS', 'AI', 'AI', NULL, '미정', '방학', 'GENERAL', '데이터 분석 & 머신러닝', '2027-01-01'),
  ('base_28_vis', 'BASE', 28, 28, 'VISUALIZATION', '시각화', '시각화', NULL, '미정', '방학', 'GENERAL', '데이터 시각화 & 대시보드', '2027-01-01'),
  ('base_28_eng', 'BASE', 28, 28, 'ENGINEERING', '엔지니어링', '엔지니어링', NULL, '미정', '방학', 'GENERAL', '데이터 엔지니어링 & MLOps', '2027-01-01');
INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('base_28_analysis_u_dev28_01', 'base_28_analysis', 'u_dev28_01', 0),
  ('base_28_analysis_u_dev28_02', 'base_28_analysis', 'u_dev28_02', 1),
  ('base_28_analysis_u_dev28_03', 'base_28_analysis', 'u_dev28_03', 2),
  ('base_28_analysis_u_27_04', 'base_28_analysis', 'u_27_04', 3),
  ('base_28_analysis_u_27_05', 'base_28_analysis', 'u_27_05', 4),
  ('base_28_vis_u_dev28_04', 'base_28_vis', 'u_dev28_04', 0),
  ('base_28_vis_u_dev28_05', 'base_28_vis', 'u_dev28_05', 1),
  ('base_28_vis_u_27_07', 'base_28_vis', 'u_27_07', 2),
  ('base_28_eng_u_dev28_06', 'base_28_eng', 'u_dev28_06', 0),
  ('base_28_eng_u_dev28_07', 'base_28_eng', 'u_dev28_07', 1),
  ('base_28_eng_u_27_09', 'base_28_eng', 'u_27_09', 2);
-- 1주차는 제출 완료, 2주차는 진행 중(미제출).
INSERT INTO attendance_sessions (team_id, week_id, submitted, submitted_at, image_id) VALUES
  ('base_28_analysis', 'w1', 1, '2027-01-06 19:30', NULL),
  ('base_28_vis', 'w1', 1, '2027-01-06 19:30', NULL),
  ('base_28_eng', 'w1', 1, '2027-01-06 19:30', NULL);
INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status, memo)
SELECT team_id, 'w1', id, '', CASE WHEN sort_order = 1 THEN 'late' ELSE 'present' END,
       CASE WHEN sort_order = 1 THEN '10분 지각' END
  FROM team_members WHERE team_id LIKE 'base_28_%';

-- 27-1 반기 명단: 28기는 BASE, 27기는 ADV(adv_term), BASE 트랙에 함께 든 27기도 ADV로 등록한다.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role, parallel_track)
SELECT u.id, 28, CASE WHEN u.term = 28 THEN 'BASE' ELSE 'ADV' END, u.parallel_track
  FROM users u WHERE u.term IN (27, 28);
