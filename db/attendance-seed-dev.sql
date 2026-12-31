-- 개발용 시드: 27-1, 26-1, 25-2 반기의 주차, 26-2와 종료 반기의 BASE, ADV 출결과 행사.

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

-- ─────────────────────────── 종료 반기와 26-2의 BASE, ADV 출결 예시 ───────────────────────────
-- 25-2의 n주차와 26-1의 9주차부터는 휴강을 뺀 n번째 주의 월요일이다(기본 시드에는 26-1의 8주차까지만 있다).
INSERT INTO cohort_week_dates (cohort, week_num, date)
SELECT season_id, week_num, start_date FROM (
  SELECT w.activity_season_id AS season_id, w.start_date,
         ROW_NUMBER() OVER (PARTITION BY w.activity_season_id ORDER BY w.week_no) AS week_num
    FROM season_week w JOIN activity_season s ON s.id = w.activity_season_id
   WHERE s.id IN (25, 26) AND w.is_void = 0 AND w.start_date >= s.base_start_on
) WHERE week_num <= 16 AND (season_id = 25 OR week_num > 8);

-- 한 자리가 한 주차(1주차부터)다. P 출석, L 지각, E 조퇴, A 사유결석, X 인정결석, R 비대면, l 무단지각, U 무단결석, - 기록 없음.
CREATE TEMP TABLE attendance_seed (team_id TEXT, user_id INTEGER, marks TEXT);
INSERT INTO attendance_seed VALUES
  -- 25-2: 대체로 출석. 14번은 병행을 끝까지 했다.
  ('base_25_analysis', 6, 'PPPPPPPPPPPPPPPP'), ('base_25_analysis', 7, 'PPLPPPPPPPPPPPPP'), ('base_25_analysis', 14, 'PPPPPXPPPPPPPPPP'),
  ('base_25_vis', 8, 'PPPPPPPPPPPPPPPP'), ('base_25_vis', 9, 'PPPPEPPPPAPPPPPP'), ('base_25_vis', 13, 'PPPPPPPPPPPPPPPP'),
  ('base_25_eng', 10, 'PPPPPPPPPPPPPPPP'), ('base_25_eng', 11, 'PPPPPPPPPPPLPPPP'), ('base_25_eng', 12, 'PXPPPPPPPPPPPPPP'),
  ('base_25_eng', 14, 'PPPPAPPPPPPPPPPP'),
  ('dev25_adv_analysis_1', 1, 'PPPPPPPPPPPPPPPP'), ('dev25_adv_analysis_1', 4, 'PPPRPPPPPPLPPPPP'),
  ('dev25_adv_vis_1', 2, 'PPPPPPPPPPPPPPPP'),
  ('dev25_adv_eng_1', 3, 'PPPPPPPPPPPPPPPP'), ('dev25_adv_eng_1', 5, 'PPEPPPPPPXPPPPPP'),
  -- 26-1: 결석과 감점이 많다. 15, 16, 17, 18번의 1~8주차는 기본 시드에 있다.
  ('base_26_analysis', 15, '--------PPPPLPPP'), ('base_26_analysis', 16, '--------PPPPPPPP'),
  ('base_26_vis', 17, '--------PAPPPLPP'), ('base_26_eng', 18, '--------PPUPPPAP'),
  ('base_26_analysis', 1076, 'PPPPPPPPPPPPPPPP'), ('base_26_analysis', 1077, 'PLPAPPPPPEPPAPPP'), ('base_26_analysis', 1078, 'UPAPUPAPPUPPAPPU'),
  ('base_26_analysis', 1095, 'lPlPPUlPAPPUPPPP'),
  ('base_26_vis', 1083, 'PPPPPPPPPPPPPPPP'), ('base_26_vis', 1084, 'PPPPPPPPPPPPPPPP'), ('base_26_vis', 1087, 'PEPPLPPPPPXPPPPP'),
  ('base_26_eng', 1090, 'PPPXPPPPPPPPPPPP'), ('base_26_eng', 1093, 'APPPAPPPLPPUPPPP'), ('base_26_eng', 1094, 'PPPPPPLPPPPPPPPP'),
  -- 병행 부문: 1084번 완료, 1094번 결석 6회, 1087번 중간에 포기
  ('base_26_analysis', 1084, 'PPPPLPPPPPPPPPPP'), ('base_26_analysis', 1094, 'PAPAPUPPAPAPPAPP'), ('base_26_eng', 1087, 'PPAPP-----------'),
  ('dev26_adv_analysis_1', 6, 'PPPPPPPPPPPPPPPP'), ('dev26_adv_analysis_1', 7, 'PLPAPEPPPAPPLPPP'), ('dev26_adv_analysis_1', 1074, 'PPRPPPPPPPPPPPPP'),
  -- 26-1 분석 2팀은 5주차와 11주차를 끝내 제출하지 않았다.
  ('dev26_adv_analysis_2', 1075, 'PUPP-PAPPP-PLPPP'), ('dev26_adv_analysis_2', 1079, 'PPlP-lPPlP-PPPPP'),
  ('dev26_adv_vis_1', 8, 'PPPPPPPPPPPPPPPP'), ('dev26_adv_vis_1', 9, 'PPXPPPPPPPPPPPPP'), ('dev26_adv_vis_1', 1082, 'PAPPUPPPPPAPPPPP'), ('dev26_adv_vis_1', 1085, 'PPPPPPPPPPPPPPPP'),
  ('dev26_adv_eng_1', 10, 'PPPPPPPPPPPPPPPP'), ('dev26_adv_eng_1', 11, 'PPPLPPPPPPPPEPPP'), ('dev26_adv_eng_1', 1089, 'PPPPRPPPPPPPPPPP'), ('dev26_adv_eng_1', 1092, 'PPUPPPAPPPUPPPPP'),
  -- 26-2: 상태 종류를 한꺼번에 본다. 1, 2주차는 종료, 3주차는 진행 중이다.
  ('base_27_analysis', 48, 'lll'), ('base_27_analysis', 49, 'EX-'), ('base_27_analysis', 56, 'UP-'), ('base_27_analysis', 86, 'PPP'),
  ('base_27_analysis', 87, 'PPP'), ('base_27_vis', 50, 'lUP'), ('base_27_vis', 89, 'PPP'), ('base_27_vis', 91, 'AE-'), ('base_27_eng', 97, 'PLP'),
  -- 병행 부문: 87번 연속 결석 3회(감점 전), 86번 포기, 97번 불가항력
  ('base_27_vis', 87, 'AUA'), ('base_27_eng', 86, 'PA-'), ('base_27_analysis', 97, 'AA-'),
  ('dev27_adv_analysis_4', 25, 'PPP'), ('dev27_adv_analysis_4', 28, 'LR-'), ('dev27_adv_analysis_4', 32, 'El-'), ('dev27_adv_analysis_4', 33, 'AU-'), ('dev27_adv_analysis_4', 36, 'XP-'),
  -- 시각화 4팀은 끝난 2주차를 제출하지 않았고, 엔지 4팀은 진행 중인 3주차까지 냈다.
  ('dev27_adv_vis_4', 29, 'P--'), ('dev27_adv_vis_4', 30, 'P--'), ('dev27_adv_vis_4', 31, 'L--'), ('dev27_adv_vis_4', 35, 'P--'),
  ('dev27_adv_eng_4', 34, 'PPP'), ('dev27_adv_eng_4', 37, 'PPR'), ('dev27_adv_eng_4', 27, 'PPP');

-- 활동 사진은 팀장이 낸 ADV 주차에만 있다. 엔지 팀의 2주차는 운영진이 사진 없이 직접 입력한 주차다.
CREATE TEMP TABLE attendance_seed_session AS
SELECT t.id AS team_id, w.id AS week_id, t.team_name || '_' || w.label || '_활동인증.jpg' AS photo_name,
       t.group_type = 'ADV' AND NOT (t.track = 'ENGINEERING' AND w.week_num = 2) AS has_photo,
       MAX(substr(s.marks, w.week_num, 1) NOT IN ('', '-')) AND t.id || w.id <> 'dev27_adv_analysis_4w3' AS submitted,
       date(d.date, '+3 days') || ' 19:30' AS submitted_at, t.semester_cohort * 1000 + ROW_NUMBER() OVER (ORDER BY t.id, w.week_num) AS image_id
  FROM attendance_seed s JOIN teams t ON t.id = s.team_id JOIN weeks w ON w.week_num <= length(s.marks)
  JOIN cohort_week_dates d ON d.cohort = t.semester_cohort AND d.week_num = w.week_num
 GROUP BY t.id, w.id;
INSERT INTO images (id, path, original_name, size_label)
SELECT image_id, 'images/study/sample-study-photo.jpg', photo_name, '2.4 MB' FROM attendance_seed_session WHERE submitted AND has_photo;
-- 26-1의 1~8주차와 26-2 BASE의 출결 묶음은 기본 시드에 있어 건너뛴다.
INSERT OR IGNORE INTO attendance_sessions (team_id, week_id, submitted, submitted_at, image_id)
SELECT team_id, week_id, submitted, CASE WHEN submitted THEN submitted_at END, CASE WHEN submitted AND has_photo THEN image_id END
  FROM attendance_seed_session;
INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status)
SELECT s.team_id, w.id, s.team_id || '_' || s.user_id, '',
       CASE substr(s.marks, w.week_num, 1) WHEN 'P' THEN 'present' WHEN 'L' THEN 'late' WHEN 'E' THEN 'earlyLeave' WHEN 'A' THEN 'absent'
         WHEN 'X' THEN 'excusedAbsent' WHEN 'R' THEN 'remote' WHEN 'l' THEN 'unexcusedLate' WHEN 'U' THEN 'unexcusedAbsent' END
  FROM attendance_seed s JOIN weeks w ON substr(s.marks, w.week_num, 1) NOT IN ('', '-')
 ORDER BY s.team_id, s.user_id, w.week_num;
DROP TABLE attendance_seed;
DROP TABLE attendance_seed_session;

-- ─────────────────────────── 종료 반기 행사와 26-2 행사 출결 예시 ───────────────────────────
-- 행사 기본 시드(event-seed.sql)와 같은 세 가지 출결 방식을 종료 반기마다 한 건씩 둔다. 행사용 개발 시드 파일은 없어 여기에 둔다.
INSERT INTO events (id, title, status, event_date, start_time, end_time, location, description, allow_external,
                    checkin_method, checkin_code, status_column_index, attendance_format, session_labels, target_terms, target_tracks,
                    total_target_count, internal_attended_count, external_attended_count, created_at, semester_cohort) VALUES
  ('evt_dev25_newcomer', 'OT', 'FINISHED', '2025-07-12', '14:00', '18:00', '', '', 0, 'MANUAL', '0712', 3, 'NEWCOMER', '[]', '[24,25]', '["ANALYSIS","ENGINEERING","VISUALIZATION"]', 0, 0, 0, '2025-07-12', 25),
  ('evt_dev25_conference', 'BOAZ 22회 컨퍼런스', 'FINISHED', '2025-11-22', '13:00', '18:00', '', '', 1, 'QR_CODE', '1122', NULL, 'CONFERENCE', '[]', '[24,25]', '["ANALYSIS","ENGINEERING","VISUALIZATION"]', 0, 0, 0, '2025-11-22', 25),
  ('evt_dev25_general', '2025 하반기 일반 행사', 'FINISHED', '2025-09-20', '15:00', '22:00', '', '', 0, 'MANUAL', '0920', NULL, 'GENERAL', '["MT","해커톤","컨퍼톡","홈커밍데이"]', '[24,25]', '["ANALYSIS","ENGINEERING","VISUALIZATION"]', 0, 0, 0, '2025-09-20', 25),
  ('evt_dev26_newcomer', 'OT', 'FINISHED', '2026-01-10', '14:00', '18:00', '', '', 0, 'MANUAL', '0110', 3, 'NEWCOMER', '[]', '[25,26]', '["ANALYSIS","ENGINEERING","VISUALIZATION"]', 0, 0, 0, '2026-01-10', 26),
  ('evt_dev26_conference', 'BOAZ 23회 컨퍼런스', 'FINISHED', '2026-05-30', '13:00', '18:00', '', '', 1, 'QR_CODE', '0530', NULL, 'CONFERENCE', '[]', '[25,26]', '["ANALYSIS","ENGINEERING","VISUALIZATION"]', 0, 0, 0, '2026-05-30', 26),
  ('evt_dev26_general', '2026 상반기 일반 행사', 'FINISHED', '2026-04-04', '15:00', '22:00', '', '', 0, 'MANUAL', '0404', NULL, 'GENERAL', '["MT","해커톤","컨퍼톡","홈커밍데이"]', '[25,26]', '["ANALYSIS","ENGINEERING","VISUALIZATION"]', 0, 0, 0, '2026-04-04', 26);
INSERT INTO event_fields (event_id, position, field_id, label, type, options, is_required, target)
SELECT e.id, f.position, replace(f.field_id, 'f_ex', 'f_' || substr(e.id, 5, 5)), f.label, f.type, f.options, f.is_required, f.target
  FROM events e JOIN events example ON example.id LIKE 'evt_ex_%' AND example.attendance_format = e.attendance_format
  JOIN event_fields f ON f.event_id = example.id
 WHERE e.id LIKE 'evt_dev%' ORDER BY e.id, f.position;

-- 참가자(회원 id). 일반 행사형은 sessions, 컨퍼런스는 status(1차)와 second(2차)에 출결을 적는다. 이름, 기수, 부문은 회원 명단에서 읽는다.
WITH seed (event_id, member_id, status, second, sessions) AS (VALUES
  ('evt_dev25_newcomer', 6, 'present', NULL, '{}'), ('evt_dev25_newcomer', 7, 'present', NULL, '{}'),
  ('evt_dev25_newcomer', 8, 'present', NULL, '{}'), ('evt_dev25_newcomer', 9, 'late', NULL, '{}'),
  ('evt_dev25_newcomer', 10, 'present', NULL, '{}'), ('evt_dev25_newcomer', 12, 'excusedAbsent', NULL, '{}'),
  ('evt_dev25_conference', 1, 'present', 'present', '{}'), ('evt_dev25_conference', 2, 'present', 'present', '{}'),
  ('evt_dev25_conference', 3, 'present', 'earlyLeave', '{}'), ('evt_dev25_conference', 6, 'present', 'present', '{}'),
  ('evt_dev25_conference', 8, 'present', 'present', '{}'), ('evt_dev25_conference', 10, 'late', 'present', '{}'),
  ('evt_dev25_general', 1, 'unmarked', NULL, '{"MT":"present","컨퍼톡":"present"}'),
  ('evt_dev25_general', 4, 'unmarked', NULL, '{"해커톤":"present","홈커밍데이":"present"}'),
  ('evt_dev25_general', 7, 'unmarked', NULL, '{"MT":"present","해커톤":"present","컨퍼톡":"late","홈커밍데이":"present"}'),
  ('evt_dev25_general', 9, 'unmarked', NULL, '{"MT":"present","해커톤":"excusedAbsent","컨퍼톡":"present"}'),
  ('evt_dev25_general', 11, 'unmarked', NULL, '{"MT":"present","해커톤":"present","컨퍼톡":"present","홈커밍데이":"present"}'),
  ('evt_dev26_newcomer', 16, 'present', NULL, '{}'), ('evt_dev26_newcomer', 17, 'late', NULL, '{}'),
  ('evt_dev26_newcomer', 18, 'earlyLeave', NULL, '{}'), ('evt_dev26_newcomer', 1076, 'unexcusedLate', NULL, '{}'),
  ('evt_dev26_newcomer', 1078, 'absent', NULL, '{}'), ('evt_dev26_newcomer', 1090, 'excusedAbsent', NULL, '{}'),
  ('evt_dev26_newcomer', 1095, 'unexcusedAbsent', NULL, '{}'),
  ('evt_dev26_conference', 6, 'present', 'absent', '{}'), ('evt_dev26_conference', 8, 'late', 'earlyLeave', '{}'),
  ('evt_dev26_conference', 1075, 'absent', 'absent', '{}'), ('evt_dev26_conference', 1089, 'present', 'present', '{}'),
  ('evt_dev26_conference', 17, 'present', 'late', '{}'), ('evt_dev26_conference', 1077, 'absent', 'absent', '{}'),
  ('evt_dev26_general', 7, 'unmarked', NULL, '{"MT":"absent","해커톤":"unexcusedAbsent"}'),
  ('evt_dev26_general', 1074, 'unmarked', NULL, '{"MT":"late","해커톤":"present"}'),
  ('evt_dev26_general', 18, 'unmarked', NULL, '{"MT":"absent","해커톤":"late","컨퍼톡":"earlyLeave"}'),
  ('evt_dev26_general', 1083, 'unmarked', NULL, '{"MT":"unexcusedLate","해커톤":"unexcusedLate","컨퍼톡":"unexcusedLate"}'),
  ('evt_dev26_general', 1093, 'unmarked', NULL, '{"MT":"unexcusedAbsent","컨퍼톡":"excusedAbsent","홈커밍데이":"present"}')
), person AS (
  SELECT s.*, m.name, m.term, en.season_role,
         CASE m.track WHEN 'ANALYSIS' THEN '분석' WHEN 'VISUALIZATION' THEN '시각화' ELSE '엔지니어링' END AS track_label,
         100 + ROW_NUMBER() OVER (ORDER BY s.event_id, s.member_id) AS position
    FROM seed s JOIN events e ON e.id = s.event_id JOIN member m ON m.id = s.member_id
    JOIN member_enrollment en ON en.member_id = m.id AND en.activity_season_id = e.semester_cohort
)
INSERT INTO event_attendees (id, event_id, user_id, position, is_external, name, affiliation, term, email, phone, status,
                             second_status, session_statuses, checked_in_at, memo, custom_answers)
SELECT replace(event_id, 'evt_', 'att_') || '_' || member_id, event_id, member_id, position, 0, name,
       term || '기 ' || track_label, term, '', '', status, second, sessions, '-', NULL,
       CASE WHEN second IS NULL THEN json_object('활동 TERM', season_role, '기수', term || '기', '부문', track_label)
            ELSE json_object('기수', term || '기', '부문', track_label) END
  FROM person ORDER BY position;
-- 외부 참석자는 event-seed.sql의 예시 이름을 다시 쓴다.
INSERT INTO event_attendees (id, event_id, user_id, position, is_external, name, affiliation, term, email, phone, status,
                             second_status, session_statuses, checked_in_at, memo, custom_answers) VALUES
  ('att_dev25_conference_ext1', 'evt_dev25_conference', NULL, 200, 1, '윤하준', '외부 참석자', NULL, '', '', 'present', NULL, '{}', '-', '기념품 배부', '{}'),
  ('att_dev26_conference_ext1', 'evt_dev26_conference', NULL, 201, 1, '서지안', '외부 참석자', NULL, '', '', 'absent', NULL, '{}', '-', NULL, '{}');
UPDATE events SET
  total_target_count = (SELECT COUNT(*) FROM event_attendees a WHERE a.event_id = events.id),
  internal_attended_count = (SELECT COUNT(*) FROM event_attendees a WHERE a.event_id = events.id AND a.is_external = 0
    AND (a.status IN ('present', 'late', 'earlyLeave', 'unexcusedLate') OR a.session_statuses LIKE '%present%' OR a.session_statuses LIKE '%ate"%')),
  external_attended_count = (SELECT COUNT(*) FROM event_attendees a WHERE a.event_id = events.id AND a.is_external = 1 AND a.status = 'present')
 WHERE id LIKE 'evt_dev%';

-- 26-2 행사는 기본 시드의 참가자에 출결 종류를 하나씩 채운다. 79번(신입 행사)과 46번(일반 행사)은 미정으로 남긴다.
WITH seed (id, status, second, sessions) AS (VALUES
  ('att_ex_nc1', 'present', NULL, '{}'), ('att_ex_nc2', 'late', NULL, '{}'), ('att_ex_nc3', 'absent', NULL, '{}'),
  ('att_ex_nc4', 'excusedAbsent', NULL, '{}'), ('att_ex_nc5', 'earlyLeave', NULL, '{}'),
  ('att_ex_cf1', 'present', 'present', '{}'), ('att_ex_cf2', 'late', 'present', '{}'), ('att_ex_cf3', 'absent', 'absent', '{}'),
  ('att_ex_cf4', 'present', 'earlyLeave', '{}'), ('att_ex_cf6', 'present', 'present', '{}'), ('att_ex_cf7', 'present', NULL, '{}'),
  ('att_ex_gn1', 'unmarked', NULL, '{"MT":"present","해커톤":"late","컨퍼톡":"earlyLeave"}'),
  ('att_ex_gn2', 'unmarked', NULL, '{"MT":"unexcusedLate","해커톤":"unexcusedLate","컨퍼톡":"unexcusedLate"}'),
  ('att_ex_gn3', 'unmarked', NULL, '{"MT":"absent","해커톤":"unexcusedAbsent","컨퍼톡":"excusedAbsent"}'),
  ('att_ex_gn4', 'unmarked', NULL, '{"MT":"absent","해커톤":"absent","컨퍼톡":"absent","홈커밍데이":"present"}'),
  ('att_ex_gn5', 'unmarked', NULL, '{"해커톤":"present"}')
)
UPDATE event_attendees SET status = seed.status, second_status = COALESCE(seed.second, second_status), session_statuses = seed.sessions
  FROM seed WHERE event_attendees.id = seed.id;
