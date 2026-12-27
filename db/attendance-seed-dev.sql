-- 개발용 시드: 27-1, 25-2 반기의 주차 상태.

-- 아직 시작하지 않은 반기라 모든 주차가 진행 예정이다.
INSERT INTO semester_weeks (cohort, week_id, status)
SELECT 28, id, 'UPCOMING' FROM weeks;
INSERT INTO cohort_week_dates (cohort, week_num, date) VALUES
  (28, 1, '2027-01-04'), (28, 2, '2027-01-11'), (28, 3, '2027-01-18'), (28, 4, '2027-01-25'),
  (28, 5, '2027-02-01'), (28, 6, '2027-02-08'), (28, 7, '2027-02-15'), (28, 8, '2027-03-01');

-- 25-2는 종료 반기라 모든 주차가 종료다.
INSERT INTO semester_weeks (cohort, week_id, status)
SELECT 25, id, 'CLOSED' FROM weeks;

-- 병행 회원의 병행 부문 출결 예시(#422). group-seed.sql이 26-2 반기에 병행 부문을 준 회원을 그 부문 BASE 트랙에도 넣고,
-- 종료된 1, 2주차 출결을 넣는다. 점수 집계 표에서 본래 부문과 병행 부문이 두 줄로 보이는지 확인하는 데 쓴다.
INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('base_27_eng_71', 'base_27_eng', 71, 5),
  ('base_27_eng_72', 'base_27_eng', 72, 6),
  ('base_27_analysis_78', 'base_27_analysis', 78, 6);
INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status, memo) VALUES
  ('base_27_eng', 'w1', 'base_27_eng_71', '', 'present', NULL),
  ('base_27_eng', 'w2', 'base_27_eng_71', '', 'late', NULL),
  ('base_27_eng', 'w1', 'base_27_eng_72', '', 'present', NULL),
  ('base_27_eng', 'w2', 'base_27_eng_72', '', 'present', NULL),
  ('base_27_analysis', 'w1', 'base_27_analysis_78', '', 'present', NULL),
  ('base_27_analysis', 'w2', 'base_27_analysis_78', '', 'absent', NULL);
