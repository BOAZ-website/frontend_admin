-- 임시 DB 시드: 스터디 그룹(activity_group), 구성원, 그룹장과 회차별 출결.
-- 구성원과 그룹장은 반기 등록(member_enrollment)을 가리키므로 group-seed.sql 다음에 읽는다.

-- 멘멘 스터디는 'A조'처럼 조 이름, 일반 스터디는 스터디 이름을 쓴다. 일반 스터디에는 부문이 없다.
-- 4번 스터디 이름은 그룹 이름 최대 길이(50자, ATT-26)로 둬서 화면이 가장 긴 이름을 어떻게 보이는지 확인한다.
-- 3번과 6번은 그룹장이 같다(스터디 여러 개를 맡은 예시).
WITH seed (id, season_id, period_type, study_kind, name, track, planned_sessions) AS (VALUES
  (1, 27, 'VACATION', 'MENMEN', 'A조', 'ANALYSIS', 7),
  (2, 27, 'VACATION', 'MENMEN', 'B조', 'VISUALIZATION', 7),
  (3, 27, 'VACATION', 'GENERAL', '테라폼 스터디', NULL, 7),
  (4, 27, 'SEMESTER', 'GENERAL', '태블로 & D3.js 스터디: 인터랙티브 웹 데이터 시각화와 대시보드 설계 실습 및 발표회', NULL, 16),
  (5, 27, 'SEMESTER', 'GENERAL', 'LLM Agent & RAG 스터디', NULL, 12),
  (6, 27, 'VACATION', 'GENERAL', '쿠버네티스 스터디', NULL, 7),
  (7, 26, 'VACATION', 'MENMEN', 'A조', 'ANALYSIS', 7),
  (8, 26, 'SEMESTER', 'GENERAL', '데이터 파이프라인 스터디', NULL, 14),
  (9, 26, 'VACATION', 'GENERAL', '태블로 대시보드 스터디', NULL, 10)
)
INSERT INTO activity_group (id, activity_season_id, season_period_id, group_type, study_kind, name, track, planned_sessions)
SELECT s.id, s.season_id, p.id, 'STUDY', s.study_kind, s.name, s.track, s.planned_sessions
  FROM seed s JOIN season_period p ON p.activity_season_id = s.season_id AND p.period_type = s.period_type
 ORDER BY s.id;

-- 구성원(회원 id). 출결 문자열의 자리 순서와 같다.
WITH seed (id, group_id, member_id) AS (VALUES
  (1, 1, 15), (2, 1, 71), (3, 1, 72), (4, 1, 73),
  (5, 2, 17), (6, 2, 50), (7, 2, 90), (8, 2, 52),
  (9, 3, 74), (10, 3, 75), (11, 3, 76), (12, 3, 77),
  (13, 4, 45), (14, 4, 78), (15, 4, 79), (16, 4, 80),
  (17, 5, 46), (18, 5, 47), (19, 5, 81), (20, 5, 82),
  (21, 6, 18), (22, 6, 47), (23, 6, 53), (24, 6, 74), (25, 6, 76),
  (26, 7, 6), (27, 7, 7), (28, 7, 15), (29, 7, 16),
  (30, 8, 10), (31, 8, 11), (32, 8, 18),
  (33, 9, 8), (34, 9, 9), (35, 9, 17)
)
INSERT INTO group_membership (id, group_id, enrollment_id)
SELECT s.id, s.group_id, e.id
  FROM seed s JOIN activity_group g ON g.id = s.group_id
  JOIN member_enrollment e ON e.member_id = s.member_id AND e.activity_season_id = g.activity_season_id
 ORDER BY s.id;

-- 그룹장(회원 id)
WITH seed (group_id, member_id) AS (VALUES
  (1, 15), (2, 50), (3, 74), (4, 45), (5, 46), (6, 74), (7, 15), (8, 18),
  (9, 17)
)
INSERT INTO admin_group_leader (group_id, enrollment_id, activity_season_id)
SELECT s.group_id, e.id, e.activity_season_id
  FROM seed s JOIN activity_group g ON g.id = s.group_id
  JOIN member_enrollment e ON e.member_id = s.member_id AND e.activity_season_id = g.activity_season_id
 ORDER BY s.group_id;

-- 출결. 한 자리가 구성원 한 명이고 O 출석, X 결석, - 기록 없음이다. main은 멘멘(또는 일반) 줄, chinba는 친바 줄이다.
CREATE TEMP TABLE study_seed_round (group_id INTEGER, round_no INTEGER, main TEXT, chinba TEXT);
INSERT INTO study_seed_round VALUES
  (1, 1, 'XOOO', 'XOOO'), (1, 2, 'XOOO', 'XOOO'), (1, 3, 'XOOO', 'XOOO'),
  (2, 1, 'OOOO', 'OOOO'), (2, 2, 'OOOX', 'OOOX'),
  (3, 1, 'XOOO', NULL), (3, 2, 'XOOO', NULL), (3, 3, 'XOOO', NULL),
  (6, 1, 'OOO-O', NULL), (6, 2, 'OXO-O', NULL),
  (7, 1, 'OXOO', 'OXOO'), (7, 2, '-OOO', '-OOO'), (7, 3, 'OOOO', 'OOOO'), (7, 4, '-OOO', '-OOO'), (7, 5, 'OOO-', 'OOO-'), (7, 6, 'XOOO', 'XOOO'), (7, 7, 'OOOX', 'OOOX'),
  (9, 1, 'OXO', NULL), (9, 2, '-OO', NULL), (9, 3, 'OOO', NULL), (9, 4, '-OO', NULL), (9, 5, 'OOO', NULL), (9, 6, 'XOO', NULL), (9, 7, 'OOO', NULL), (9, 8, 'O-O', NULL);

-- 진행일은 기간 시작일부터 한 주씩이다.
INSERT INTO study_round (group_id, round_no, held_on)
SELECT s.group_id, s.round_no, date(p.start_date, '+' || ((s.round_no - 1) * 7) || ' days')
  FROM study_seed_round s JOIN activity_group g ON g.id = s.group_id
  JOIN season_period p ON p.id = g.season_period_id
 ORDER BY s.group_id, s.round_no;
INSERT INTO attendance_session (activity_season_id, activity_type, study_round_id, study_row)
SELECT g.activity_season_id, 'STUDY', r.id, x.study_row
  FROM study_seed_round s JOIN activity_group g ON g.id = s.group_id
  JOIN study_round r ON r.group_id = s.group_id AND r.round_no = s.round_no
  JOIN (SELECT 'MENMEN' AS study_row UNION ALL SELECT 'CHINBA' UNION ALL SELECT 'GENERAL') x
    ON x.study_row = g.study_kind OR (g.study_kind = 'MENMEN' AND x.study_row = 'CHINBA')
 ORDER BY r.id, x.study_row DESC;
WITH member AS (
  SELECT group_id, enrollment_id, ROW_NUMBER() OVER (PARTITION BY group_id ORDER BY id) AS seat FROM group_membership
), cell AS (
  SELECT a.id AS session_id, m.enrollment_id, m.seat,
         substr(CASE a.study_row WHEN 'CHINBA' THEN s.chinba ELSE s.main END, m.seat, 1) AS mark
    FROM study_seed_round s JOIN study_round r ON r.group_id = s.group_id AND r.round_no = s.round_no
    JOIN attendance_session a ON a.study_round_id = r.id JOIN member m ON m.group_id = s.group_id
)
INSERT INTO attendance_record (session_id, enrollment_id, status, source)
SELECT session_id, enrollment_id, CASE mark WHEN 'O' THEN 'PRESENT' ELSE 'ABSENT_STUDY' END, 'DIRECT'
  FROM cell WHERE mark <> '-' ORDER BY session_id, seat;
DROP TABLE study_seed_round;
