-- 개발용 시드: 진행 예정 27-1(28기)과 종료 25-2(25기) 반기. 시험이 읽는 기본 시드(*-seed.sql)는 바꾸지 않는다.
-- 개발용 시드 파일(*-seed-dev.sql)은 기본 시드를 모두 넣은 뒤 src/shared/db/sqlFiles.ts의 순서로 실행한다.

-- ─────────────────────────── 28기 반기(27-1) 예시 ───────────────────────────
-- 28기부터 분석 부문을 AI로 부른다. 한 BASE 묶음(AI) 안에 28기(AI)와 27기(분석) 회원이 함께 보이는 화면을 개발 서버에서 보려고 넣는다.
-- 개발 서버의 반기: 진행 26-2(27기 BASE·26기 ADV), 진행 예정 27-1(28기 BASE·27기 ADV),
-- 종료 26-1(26기 BASE·25기 ADV)과 25-2(25기 BASE·24기 ADV). 시험이 읽는 기본 시드(*-seed.sql)는 바꾸지 않는다.
INSERT INTO activity_season (id, name, base_term, adv_term, year, half, status, adv_leader_entry_from_week_no,
                             score_rule_set_id, base_start_on, adv_start_on, vacation_study_start_on, semester_study_start_on)
VALUES (28, '27-1', 28, 27, 2027, 'H1', 'DRAFT', 4, 0, '2027-01-04', '2027-01-04', '2027-01-04', '2027-03-03');
INSERT INTO season_base_weekday (activity_season_id, track, day_of_week) VALUES
  (28, 'VISUALIZATION', 'MONDAY'), (28, 'ENGINEERING', 'WEDNESDAY'), (28, 'ANALYSIS', 'THURSDAY');
INSERT INTO season_period (activity_season_id, period_type, start_date, end_date) VALUES
  (28, 'VACATION', '2027-01-04', '2027-02-21'),
  (28, 'SEMESTER', '2027-03-01', '2027-06-13');
-- 공통 주차: season-seed.sql과 같은 규칙으로 27-1 기간의 월~일 주를 만든다.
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

-- ─────────────────────────── 25기 반기(25-2) 예시 ───────────────────────────
-- 종료 반기 예시를 하나 더 둔다. 25기가 BASE, 24기가 ADV다. 기간은 26-2와 같은 모양(방학 7주 + 학기 15주)이다.
INSERT INTO activity_season (id, name, base_term, adv_term, year, half, status, adv_leader_entry_from_week_no,
                             score_rule_set_id, base_start_on, adv_start_on, vacation_study_start_on, semester_study_start_on)
VALUES (25, '25-2', 25, 24, 2025, 'H2', 'ARCHIVED', 4, 0, '2025-07-07', '2025-07-07', '2025-07-07', '2025-09-03');
INSERT INTO season_base_weekday (activity_season_id, track, day_of_week) VALUES
  (25, 'VISUALIZATION', 'MONDAY'), (25, 'ENGINEERING', 'WEDNESDAY'), (25, 'ANALYSIS', 'THURSDAY');
INSERT INTO season_period (activity_season_id, period_type, start_date, end_date) VALUES
  (25, 'VACATION', '2025-07-07', '2025-08-24'),
  (25, 'SEMESTER', '2025-09-01', '2025-12-14');
WITH RECURSIVE weeks_of(activity_season_id, period_id, monday, last_day) AS (
  SELECT activity_season_id, id, date(start_date, '-6 days', 'weekday 1'), end_date
    FROM season_period WHERE activity_season_id = 25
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
-- 추석 연휴 주(공통 13주차, 2025-10-06~10-12)와 중간고사 주(공통 15주차, 2025-10-20~10-26)를 쉬었다.
UPDATE season_week SET is_void = 1 WHERE activity_season_id = 25 AND week_no IN (13, 15);

-- 25-1, 24-2 반기: 점수 규칙 하나를 여러 반기가 쓰는 모습을 보이는 예시. 기간은 25-2와 같은 모양이고 명단은 두지 않는다.
INSERT INTO activity_season (id, name, base_term, adv_term, year, half, status, adv_leader_entry_from_week_no,
                             score_rule_set_id, base_start_on, adv_start_on, vacation_study_start_on, semester_study_start_on)
VALUES
  (24, '25-1', 24, 23, 2025, 'H1', 'ARCHIVED', 4, 0, '2025-01-06', '2025-01-06', '2025-01-06', '2025-03-05'),
  (23, '24-2', 23, 22, 2024, 'H2', 'ARCHIVED', 4, 0, '2024-07-08', '2024-07-08', '2024-07-08', '2024-09-04');
INSERT INTO season_base_weekday (activity_season_id, track, day_of_week) VALUES
  (24, 'VISUALIZATION', 'MONDAY'), (24, 'ENGINEERING', 'WEDNESDAY'), (24, 'ANALYSIS', 'THURSDAY'),
  (23, 'VISUALIZATION', 'MONDAY'), (23, 'ENGINEERING', 'WEDNESDAY'), (23, 'ANALYSIS', 'THURSDAY');
INSERT INTO season_period (activity_season_id, period_type, start_date, end_date) VALUES
  (24, 'VACATION', '2025-01-06', '2025-02-23'),
  (24, 'SEMESTER', '2025-03-03', '2025-06-15'),
  (23, 'VACATION', '2024-07-08', '2024-08-25'),
  (23, 'SEMESTER', '2024-09-02', '2024-12-15');
WITH RECURSIVE weeks_of(activity_season_id, period_id, monday, last_day) AS (
  SELECT activity_season_id, id, date(start_date, '-6 days', 'weekday 1'), end_date
    FROM season_period WHERE activity_season_id IN (24, 23)
  UNION ALL
  SELECT activity_season_id, period_id, date(monday, '+7 days'), last_day
    FROM weeks_of WHERE date(monday, '+7 days') <= last_day
),
first_of_monday AS (
  SELECT activity_season_id, monday, MIN(period_id) AS period_id
    FROM weeks_of GROUP BY activity_season_id, monday
)
INSERT INTO season_week (activity_season_id, period_id, week_no, start_date, end_date)
SELECT activity_season_id, period_id, ROW_NUMBER() OVER (PARTITION BY activity_season_id ORDER BY monday), monday,
       date(monday, '+6 days')
  FROM first_of_monday;
