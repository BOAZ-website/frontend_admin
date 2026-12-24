-- 개발용 시드: 27-1, 25-2 반기의 주차 상태.

-- 아직 시작하지 않은 반기라 모든 주차가 진행 예정이다.
INSERT INTO semester_weeks (cohort, week_id, status)
SELECT 28, id, 'UPCOMING' FROM weeks;
INSERT INTO cohort_week_dates (cohort, week_num, date) VALUES
  (28, 1, '2027-01-04'), (28, 2, '2027-01-11'), (28, 3, '2027-01-18'), (28, 4, '2027-01-25'),
  (28, 5, '2027-02-01'), (28, 6, '2027-02-08'), (28, 7, '2027-02-15'), (28, 8, '2027-02-22');

-- 25-2는 종료 반기라 모든 주차가 종료다.
INSERT INTO semester_weeks (cohort, week_id, status)
SELECT 25, id, 'CLOSED' FROM weeks;
