-- 개발용 시드: 25-2, 26-1, 26-2 팀의 ADV 출결(ERD 표)과 팀장 제출. 승인 대기, 지각 제출, 승인 뒤 정정 예시도 여기에 둔다.
-- 26-2 기본 팀(101~109번)의 1~3주차는 adv-attendance-seed.sql에 있어 여기서는 4주차부터 둔다.
-- shortcut: attendance-seed-dev.sql의 옛 ADV 시드와 같은 내용(종료 반기는 16번째 자리, 26-2는 3번째 자리까지)이 두 벌 있다. 화면을 옮기면(#372) 옛 표와 시드를 지운다.

-- 한 자리가 한 주차(ADV 1주차부터)다. P 출석, L 지각, E 조퇴, A 사유결석, X 인정결석, R 비대면, l 무단지각, U 무단결석, - 기록 없음.
-- 종료 반기(111~117번)는 마지막 주차까지 채운다. 옛 표는 16주차까지만 있어 17번째 자리부터는 여기에만 있다.
-- 115번 팀은 5주차와 11주차를 끝내 제출하지 않았다.
-- 26-2(101~109, 118~120번)도 마지막 주차까지 채운다. 공통 12주차가 휴강이라 12번째 자리부터는 공통 주차 번호가 1 크다.
-- 공통 주차로 118번 팀 6주차와 103번 팀 14주차는 끝내 제출하지 않았고, 119, 120번 팀 4주차는 아래의 승인 대기 예시다.
CREATE TEMP TABLE adv_seed (group_id INTEGER, member_id INTEGER, marks TEXT);
INSERT INTO adv_seed VALUES
  (111, 1, 'PPPPPPPPPPPPPPPPPPPP'), (111, 4, 'PPPRPPPPPPLPPPPPPRPP'),
  (112, 2, 'PPPPPPPPPPPPPPPPPPPP'),
  (113, 3, 'PPPPPPPPPPPPPPPPPPPP'), (113, 5, 'PPEPPPPPPXPPPPPPPPEP'),
  (114, 6, 'PPPPPPPPPPPPPPPPPPPPPPPP'), (114, 7, 'PLPAPEPPPAPPLPPPPPAPPLPP'), (114, 1074, 'PPRPPPPPPPPPPPPPPPPPRPPP'),
  (115, 1075, 'PUPP-PAPPP-PLPPPPPAPPPLP'), (115, 1079, 'PPlP-lPPlP-PPPPPPPPlPPPP'),
  (116, 8, 'PPPPPPPPPPPPPPPPPPPPPPPP'), (116, 9, 'PPXPPPPPPPPPPPPPPPPPPPPP'), (116, 1082, 'PAPPUPPPPPAPPPPPPPPAPPPP'), (116, 1085, 'PPPPPPPPPPPPPPPPPPPPPPPP'),
  (117, 10, 'PPPPPPPPPPPPPPPPPPPPPPPP'), (117, 11, 'PPPLPPPPPPPPEPPPPPLPPPPP'), (117, 1089, 'PPPPRPPPPPPPPPPPPPPPPPRP'), (117, 1092, 'PPUPPPAPPPUPPPPPPPPPAPPP'),
  (101, 46, '---PPPPPPLPPPPPPPPPPP'), (101, 71, '---PPPRPPPPPPPPPPPPPP'), (101, 83, '---PPPPPPPPPPAPPPPPPP'), (101, 72, '---PPPPPPPPPPPPPPEPPP'),
  (102, 81, '---PPPPPPPRPPPPPPPPPP'), (102, 73, '---PPPPPPPRPPPPPPPPPP'), (102, 48, '---PPPPPPPRPPPPLPPPPP'), (102, 56, '---PPAPPPPRPPPPPPPPPP'),
  (103, 49, '---PPPPPPPPP-PPPPPPPP'), (103, 85, '---PLPPPPPPP-PPPPPPPP'), (103, 86, '---PPPPPPPPP-PPPRPPPP'), (103, 87, '---PPPPPEPPP-PPPPPAPP'),
  (104, 78, '---PPPPPPPPLPPPPPPPPP'), (104, 79, '---PPPPPXPPPPPPPPPPPP'), (104, 45, '---PPPPPPPPPPPPPPPPRP'), (104, 82, '---PPEPPPPPPPPPPPPPPP'),
  (105, 80, '---PPPPPPPPPPPRPPPPPP'), (105, 50, '---PPPPPPPPPPPRPPPPPP'), (105, 57, '---PPPPLPPPPPPRPPPPPP'), (105, 88, '---PPPPPPPPPPPRPPPPPP'),
  (106, 89, '---PPPPPPPPPPPPPPPPPP'), (106, 90, '---PPPAPPPPPPPPPPPPPP'), (106, 52, '---PPPPPPPPPLPPPPlPPP'), (106, 91, '---PPPPPPRPPPPPPPPPPP'),
  (107, 74, '---PPPPPPPPPPPPPPPEPP'), (107, 75, '---PRPPPPPPPPPPPPPPPP'), (107, 76, '---PPPPPPPPPPPPPPPPPP'), (107, 47, '---PPPPPPPLPPPPAPPPPP'),
  (108, 92, '---PPPPLPPPPPPPPPPPPP'), (108, 77, '---PPPPPPPPPPPPPPPPPP'), (108, 93, '---PPPPPPPPPPRPPPPPPP'), (108, 94, '---PPLPPPPPPPPPPEPPPP'),
  (109, 95, '---PPPPPPPPPPPPPPPPPP'), (109, 96, '---PPPPPPPPAPPPPPPPPP'), (109, 53, '---PPPPPLPPPPPPPPPPPP'), (109, 97, '---PEPPPPPPPPPPPPPPRP'),
  (118, 25, 'PPPPP-PPPPPPPLPPPPPPP'), (118, 28, 'LR-PP-PPPPPEPPPPPRPPP'), (118, 32, 'El-PP-PPlPPPPPlPPPPPP'), (118, 33, 'AU-PP-PPPPAPPPPPLPPPP'), (118, 36, 'XP-PX-PPPPPPPPPPPPRPP'),
  (119, 29, 'P---PPPPPPPPPPPPPPPPP'), (119, 30, 'P---PPPPLPPPPPPPPPPPP'), (119, 31, 'L---PPPPPPPPAPPPPPPPP'), (119, 35, 'P---PPEPPPPPPPPRPPPPP'),
  (120, 34, 'PPP-PPPPPPPPPPPPPPPPP'), (120, 37, 'PPR-PPPPPXPPPPPPPPPPP'), (120, 27, 'PPP-PPPRPPPPPPPPPLPPP');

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
-- 26-2의 부문 출석부는 adv-attendance-seed.sql이 이미 만들었다.
INSERT OR IGNORE INTO attendance_session (activity_season_id, activity_type, week_id, group_id, track)
SELECT DISTINCT activity_season_id, 'ADV', week_id, CASE WHEN is_leader THEN group_id END, CASE WHEN is_leader THEN NULL ELSE track END
  FROM adv_seed_cell ORDER BY group_id, week_id;

-- 제출 시각은 한국 시각이고 저장은 UTC다. kind가 CONFIRMED면 승인된 제출이고, PENDING이면 아직 공식 기록이 없다.
CREATE TEMP TABLE adv_seed_submission AS
SELECT DISTINCT group_id, week_id, 'CONFIRMED' AS kind, date(start_date, '+3 days') || ' 19:30' AS submitted_at
  FROM adv_seed_cell WHERE is_leader;
-- 26-2의 4주차(7월 27일~8월 2일) 예시: 120번은 제때 낸 승인 대기, 119번은 마감 뒤에 낸 지각 제출이다.
INSERT INTO adv_seed_submission
SELECT g.id, w.id, 'PENDING', CASE g.id WHEN 120 THEN '2026-07-30 19:30' ELSE '2026-08-04 21:10' END
  FROM activity_group g JOIN season_week w ON w.activity_season_id = g.activity_season_id AND w.week_no = 4
 WHERE g.id IN (119, 120);
-- 제출자는 팀장 계정이고 계정이 없으면 회장(1번)이다.
INSERT INTO attendance_submission (group_id, week_id, status, submitted_by, submitted_at, reviewed_by, reviewed_at)
SELECT s.group_id, s.week_id, s.kind, COALESCE(a.id, 1), strftime('%Y-%m-%dT%H:%M:%fZ', s.submitted_at || '+09:00'),
       CASE s.kind WHEN 'CONFIRMED' THEN 1 END,
       CASE s.kind WHEN 'CONFIRMED' THEN strftime('%Y-%m-%dT%H:%M:%fZ', s.submitted_at || '+09:00') END
  FROM adv_seed_submission s JOIN admin_group_leader l ON l.current_group_id = s.group_id
  JOIN member_enrollment e ON e.id = l.enrollment_id
  LEFT JOIN admin a ON a.member_id = e.member_id
 ORDER BY s.group_id, s.week_id;
INSERT INTO submission_item (submission_id, slot_key, enrollment_id, status)
-- 팀장은 인정결석을 낼 수 없어 사유결석으로 냈고, 인정결석은 승인 뒤 운영지원팀이 고친 값이다.
SELECT sub.id, 'ADV', c.enrollment_id, CASE c.status WHEN 'APPROVED_ABSENCE' THEN 'EXCUSED_ABSENCE' ELSE c.status END
  FROM adv_seed_cell c JOIN attendance_submission sub
    ON sub.group_id = c.group_id AND sub.week_id = c.week_id AND sub.round_no IS NULL
 ORDER BY sub.id, c.enrollment_id;
-- 승인 대기 예시는 팀장만 비대면이고 나머지는 출석이다.
INSERT INTO submission_item (submission_id, slot_key, enrollment_id, status)
SELECT sub.id, 'ADV', m.enrollment_id, CASE WHEN m.enrollment_id = l.enrollment_id THEN 'REMOTE' ELSE 'PRESENT' END
  FROM attendance_submission sub JOIN group_membership m ON m.group_id = sub.group_id
  JOIN admin_group_leader l ON l.current_group_id = sub.group_id
 WHERE sub.round_no IS NULL AND sub.status = 'PENDING'
 ORDER BY sub.id, m.enrollment_id;
INSERT INTO submission_evidence (submission_id, evidence_type, s3_key, content_type, file_size)
SELECT id, 'PHOTO', '/images/study/sample-study-photo.jpg', 'image/jpeg', 24853
  FROM attendance_submission WHERE round_no IS NULL ORDER BY id;

-- 승인 뒤 고친 칸은 직접 입력이고 기록자는 운영지원팀(1번), 버전은 1이다.
INSERT INTO attendance_record (session_id, enrollment_id, status, source, recorded_by, version)
SELECT a.id, c.enrollment_id, c.status,
       CASE WHEN c.is_leader AND c.status <> 'APPROVED_ABSENCE' THEN 'SUBMISSION' ELSE 'DIRECT' END,
       CASE WHEN c.is_leader AND c.status = 'APPROVED_ABSENCE' THEN 1 ELSE sub.submitted_by END,
       CASE WHEN c.is_leader AND c.status = 'APPROVED_ABSENCE' THEN 1 ELSE 0 END
  FROM adv_seed_cell c JOIN attendance_session a ON a.activity_type = 'ADV' AND a.week_id = c.week_id
   AND CASE WHEN c.is_leader THEN a.group_id = c.group_id ELSE a.track = c.track END
  LEFT JOIN attendance_submission sub ON sub.group_id = c.group_id AND sub.week_id = c.week_id AND sub.round_no IS NULL
 ORDER BY a.id, c.enrollment_id;
-- 승인 뒤 고친 칸의 정정 이력. 승인 이틀 뒤에 고쳤다.
INSERT INTO attendance_record_history (record_id, session_id, enrollment_id, action, before_json, after_json, reason, actor_admin_id, created_at)
SELECT r.id, r.session_id, r.enrollment_id, 'UPDATE',
       json_object('status', 'EXCUSED_ABSENCE', 'modifier', NULL, 'source', 'SUBMISSION', 'recorded_by', sub.submitted_by, 'version', 0),
       json_object('status', r.status, 'modifier', r.modifier, 'source', r.source, 'recorded_by', r.recorded_by, 'version', r.version),
       '증빙 서류를 확인해 인정결석으로 정정', r.recorded_by, datetime(sub.reviewed_at, '+2 days')
  FROM adv_seed_cell c JOIN attendance_session a ON a.week_id = c.week_id AND a.group_id = c.group_id
  JOIN attendance_record r ON r.session_id = a.id AND r.enrollment_id = c.enrollment_id
  JOIN attendance_submission sub ON sub.group_id = c.group_id AND sub.week_id = c.week_id AND sub.round_no IS NULL
 WHERE c.is_leader AND c.status = 'APPROVED_ABSENCE'
 ORDER BY r.id;
DROP TABLE adv_seed_submission;
DROP TABLE adv_seed_cell;
DROP TABLE adv_seed;
