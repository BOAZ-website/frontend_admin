-- 임시 DB 시드(mock 데이터): 부문 코드와 반기. season-schema.sql의 표를 채운다.
-- 시드 파일은 src/shared/db/sqlFiles.ts의 순서로 실행한다. 뒤 파일이 앞 파일의 행을 읽어 만들므로 순서를 바꾸지 않는다.
-- 반기의 점수 규칙 버전(score_rule_set_id)은 score-rule-seed.sql이 채운다.

PRAGMA foreign_keys = ON;

-- ── tracks ─────────────────────────────────────────────
INSERT INTO tracks (code, sort_order) VALUES
  ('ANALYSIS', 1),
  ('VISUALIZATION', 2),
  ('ENGINEERING', 3);

-- ── activity_season ────────────────────────────────────
-- 26·27기(26-1·26-2 반기)만 둔다. 팀·명단 기록이 있는 반기만 남겼다(2026-11-07). 27기(26-2 반기)가 현재 반기다. 다음 반기(27-1)는 등록하지 않았고,
-- BASE 출결 생성·ADV 팀 개설을 하면 API가 그때 등록한다.
-- 반기마다 직전 기수가 ADV를 진행한다(예: 26-2 반기 → 26기 ADV).
-- 반기 id는 BASE 기수 번호다. 점수 규칙 버전은 score_rules를 넣은 뒤 채운다(아래 score_rules 절).
INSERT INTO activity_season (id, name, base_term, adv_term, year, half, status, adv_leader_entry_from_week_no, score_rule_set_id) VALUES
  (26, '26-1', 26, 25, 2026, 'H1', 'ARCHIVED', 4, 0),
  (27, '26-2', 27, 26, 2026, 'H2', 'ACTIVE', 4, 0);

-- 반기별 방학·학기 기간과 활동별 1주차 시작일.
-- 27(26-2)은 백엔드 ATT-02 응답 예시와 같은 값이다: 방학 7주 + 학기 15주(휴동 4주 포함) = 공통 22주, 기간 id 11·12, 공통 주차 id 101~122.
-- 26(26-1)은 지난 반기 화면을 보여 주기 위한 예시 일정이다(2026-11-07 추가).
-- 기간은 월요일에 시작해 일요일에 끝난다(백엔드 ATT-03).
INSERT INTO season_period (id, activity_season_id, period_type, start_date, end_date) VALUES
  (1, 26, 'VACATION', '2025-12-29', '2026-03-01'),
  (2, 26, 'SEMESTER', '2026-03-02', '2026-06-28'),
  (11, 27, 'VACATION', '2026-07-06', '2026-08-23'),
  (12, 27, 'SEMESTER', '2026-08-31', '2026-12-13');
-- BASE·ADV는 모든 부문이 같은 주에 시작한다. 1주차 시작일은 둘 다 그 주 월요일이다.
UPDATE activity_season SET base_start_on = '2026-01-05', adv_start_on = '2026-01-05',
                   vacation_study_start_on = '2026-01-08', semester_study_start_on = '2026-03-04'
 WHERE id = 26;
UPDATE activity_season SET base_start_on = '2026-07-06', adv_start_on = '2026-07-06',
                   vacation_study_start_on = '2026-07-06', semester_study_start_on = '2026-09-07'
 WHERE id = 27;
-- BASE 트랙별 세션 요일. 반기 관리 달력(calendarMarks.ts TRACK_SESSION_DAYS)과 같은 값이다.
INSERT INTO season_base_weekday (activity_season_id, track, day_of_week)
SELECT c.id, d.track, d.day_of_week FROM activity_season c,
       (SELECT 'VISUALIZATION' AS track, 'MONDAY' AS day_of_week
        UNION ALL SELECT 'ENGINEERING', 'WEDNESDAY'
        UNION ALL SELECT 'ANALYSIS', 'THURSDAY') d;

-- 공통 주차: 기간마다 시작일이 든 주의 월요일부터 종료일이 든 주까지 월~일 주를 만들고 반기 안에서 이어 번호를 매긴다.
-- 앞 기간과 같은 주는 다시 만들지 않는다. 화면·임시 API가 기간을 저장할 때 쓰는 commonWeeksOf와 같은 규칙이다.
WITH RECURSIVE weeks_of(activity_season_id, period_id, period_type, monday, last_day) AS (
  SELECT activity_season_id, id, period_type,
         date(start_date, '-6 days', 'weekday 1'), end_date
    FROM season_period
  UNION ALL
  SELECT activity_season_id, period_id, period_type, date(monday, '+7 days'), last_day
    FROM weeks_of WHERE date(monday, '+7 days') <= last_day
),
first_of_monday AS (
  SELECT activity_season_id, monday, MIN(period_id) AS period_id
    FROM weeks_of GROUP BY activity_season_id, monday
)
-- 27(26-2)의 주차 id는 100 + 주차 번호(ATT-02 예시의 week_id 101~). 다른 반기는 자동 번호다.
INSERT INTO season_week (id, activity_season_id, period_id, week_no, start_date, end_date)
SELECT CASE WHEN activity_season_id = 27 THEN 100 + week_no END, activity_season_id, period_id, week_no,
       monday, date(monday, '+6 days')
  FROM (SELECT activity_season_id, period_id, monday,
               ROW_NUMBER() OVER (PARTITION BY activity_season_id ORDER BY monday) AS week_no
          FROM first_of_monday)
 ORDER BY activity_season_id, week_no;
-- 26-1 방학(2025-12-29~)의 공통 8주차(2026-02-16~02-22, 설 연휴).
UPDATE season_week SET is_void = 1 WHERE activity_season_id = 26 AND week_no = 8;
-- 26-2 학기 5주차(공통 12주차, 2026-09-28~10-04).
UPDATE season_week SET is_void = 1 WHERE activity_season_id = 27 AND week_no = 12;
