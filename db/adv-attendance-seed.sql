-- 임시 DB 시드: ADV 팀의 주차별 출결(ERD 표). 26-2 예시 팀(101~109번)의 1~3주차로, 운영지원팀이 직접 입력한 기록이다.
-- shortcut: attendance-seed.sql의 옛 ADV 시드와 같은 내용이 두 벌 있다. 화면을 옮기면(#372) 옛 표와 시드를 지운다.

-- 한 자리가 한 주차(ADV 1주차부터)다. P 출석, L 지각, E 조퇴, A 사유결석, X 인정결석, R 비대면, l 무단지각, U 무단결석, - 기록 없음.
CREATE TEMP TABLE adv_seed (group_id INTEGER, member_id INTEGER, marks TEXT);
INSERT INTO adv_seed VALUES
  (101, 46, 'LLL'), (101, 71, 'PPP'), (101, 83, 'PPP'), (101, 72, 'PPP'),
  (102, 81, 'LLL'), (102, 73, 'PPP'), (102, 48, 'PPP'), (102, 56, 'PPP'),
  (103, 49, 'LLL'), (103, 85, 'PPP'), (103, 86, 'PPP'), (103, 87, 'PPP'),
  (104, 78, 'LLL'), (104, 79, 'PPP'), (104, 45, 'PPP'), (104, 82, 'PPP'),
  (105, 80, 'LLL'), (105, 50, 'PPP'), (105, 57, 'PPP'), (105, 88, 'PPP'),
  (106, 89, 'LLL'), (106, 90, 'PPP'), (106, 52, 'PPP'), (106, 91, 'PPP'),
  (107, 74, 'LLL'), (107, 75, 'PPP'), (107, 76, 'PPP'), (107, 47, 'PPP'),
  (108, 92, 'LLL'), (108, 77, 'PPP'), (108, 93, 'PPP'), (108, 94, 'PPP'),
  (109, 95, 'LLL'), (109, 96, 'PPP'), (109, 53, 'PPP'), (109, 97, 'PPP');

-- n번째 자리는 ADV 1주차가 든 주부터 휴강을 뺀 n번째 공통 주차다. 팀장 입력 시작 주차부터(is_leader)는 팀장 제출을 승인한 팀 출석부의 기록이고, 그 전은 부문 출석부의 기록이다.
CREATE TEMP TABLE adv_seed_cell AS
WITH adv_week AS (
  SELECT w.id, w.activity_season_id, w.start_date, s.adv_leader_entry_from_week_no AS entry_no,
         ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY w.week_no) AS adv_no
    FROM season_week w JOIN activity_season s ON s.id = w.activity_season_id
   WHERE w.is_void = 0 AND w.end_date >= s.adv_start_on
)
SELECT s.group_id, g.track, g.activity_season_id, w.id AS week_id, w.start_date, IFNULL(w.adv_no >= w.entry_no, 0) AS is_leader, e.id AS enrollment_id,
       CASE substr(s.marks, w.adv_no, 1) WHEN 'P' THEN 'PRESENT' WHEN 'L' THEN 'LATE' WHEN 'E' THEN 'EARLY_LEAVE'
         WHEN 'A' THEN 'EXCUSED_ABSENCE' WHEN 'X' THEN 'APPROVED_ABSENCE' WHEN 'R' THEN 'REMOTE'
         WHEN 'l' THEN 'UNEXCUSED_LATE' WHEN 'U' THEN 'UNEXCUSED_ABSENCE' END AS status
  FROM adv_seed s JOIN activity_group g ON g.id = s.group_id
  JOIN member_enrollment e ON e.member_id = s.member_id AND e.activity_season_id = g.activity_season_id
  JOIN adv_week w ON w.activity_season_id = g.activity_season_id AND substr(s.marks, w.adv_no, 1) NOT IN ('', '-');
INSERT INTO attendance_session (activity_season_id, activity_type, week_id, group_id, track)
SELECT DISTINCT activity_season_id, 'ADV', week_id, CASE WHEN is_leader THEN group_id END, CASE WHEN is_leader THEN NULL ELSE track END
  FROM adv_seed_cell ORDER BY group_id, week_id;
INSERT INTO attendance_record (session_id, enrollment_id, status, source)
SELECT a.id, c.enrollment_id, c.status, 'DIRECT'
  FROM adv_seed_cell c JOIN attendance_session a ON a.activity_type = 'ADV' AND a.week_id = c.week_id
   AND CASE WHEN c.is_leader THEN a.group_id = c.group_id ELSE a.track = c.track END
 ORDER BY a.id, c.enrollment_id;
DROP TABLE adv_seed_cell;
DROP TABLE adv_seed;
