-- 임시 DB 스키마: BASE, ADV 화면이 쓰는 옛 출결(주차, 주차별 제출 상태, 멤버별 출결, 활동 사진).
-- BASE 기록은 ERD 표(attendance_session, attendance_record. study-schema.sql)에만 있고, 여기서는 옛 모양의 뷰로 잇는다.

-- 사진 파일. path는 public/images 아래의 상대 경로이고, 나중에 업로드 서비스로 옮기면 url을 채운다.
-- 화면에서는 url이 있으면 url, 없으면 path를 써서 이미지를 연다.
CREATE TABLE images (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  path          TEXT NOT NULL,                              -- 예: images/study/sample-study-photo.jpg
  url           TEXT,                                       -- 외부 URL(추후). 없으면 NULL
  original_name TEXT,
  size_label    TEXT                                        -- 예: '2.4 MB'
);

-- 주차 목록. 방학은 1~8주차, 학기는 9~16주차다. 스터디 회차는 study_round(study-schema.sql)에 있다.
-- 주차의 진행 상태는 반기마다 다르므로 아래 semester_weeks에 둔다.
CREATE TABLE weeks (
  id       TEXT PRIMARY KEY,                                -- 'w1' ~ 'w16'
  week_num INTEGER NOT NULL UNIQUE,
  period   TEXT    NOT NULL CHECK (period IN ('방학', '학기')),
  label    TEXT    NOT NULL                                 -- '1주차'
);

-- 반기별 주차 진행 상태. API는 이 값으로 출결 입력 가능 여부를 정한다. 행이 없는 주차는 진행 예정으로 본다.
--   · CLOSED   종료: 진행이 끝난 주차. 기록은 보이고 입력은 잠긴다(수정 요청으로만 변경)
--   · OPEN     진행 중: 출결을 입력할 수 있다
--   · UPCOMING 진행 예정: 아직 열리지 않았다. 출결은 미정이고 입력할 수 없다
CREATE TABLE semester_weeks (
  cohort  INTEGER NOT NULL REFERENCES activity_season (id) ON DELETE CASCADE,
  week_id TEXT    NOT NULL REFERENCES weeks (id),
  status  TEXT    NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('CLOSED', 'OPEN', 'UPCOMING')),
  PRIMARY KEY (cohort, week_id)
);

-- 기수별 주차 날짜 매핑. 출결 생성 창과 CSV 추출 설정 창이 같은 값을 읽고 쓴다.
-- 아직 날짜를 정하지 않은 주차는 행이 없다.
CREATE TABLE cohort_week_dates (
  cohort   INTEGER NOT NULL CHECK (cohort > 0),
  week_num INTEGER NOT NULL CHECK (week_num BETWEEN 1 AND 16),
  date     TEXT    NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), -- YYYY-MM-DD
  PRIMARY KEY (cohort, week_num)
);

-- ADV 팀의 주차별 제출 상태와 활동 사진. 방학 1~8주차, 학기 9~16주차. 읽고 쓸 때는 아래 attendance_sessions 뷰를 쓴다.
CREATE TABLE adv_attendance_sessions (
  team_id            INTEGER NOT NULL REFERENCES activity_group (id) ON DELETE CASCADE,
  week_id            TEXT    NOT NULL REFERENCES weeks (id), -- 'w1' ~ 'w16'
  submitted          INTEGER NOT NULL DEFAULT 0,
  submitted_at       TEXT,
  image_id           INTEGER REFERENCES images (id),
  -- 스터디가 쓰던 PDF 자료. 스터디가 activity_group으로 옮겨 가 지금은 비어 있고, 표를 정리할 때(#372) 함께 지운다.
  pdf_url            TEXT,
  pdf_name           TEXT,
  pdf_size           TEXT,
  PRIMARY KEY (team_id, week_id)
);

-- ADV 멤버별 출결. sub_type의 '멘멘', '친바'는 스터디가 쓰던 값이라 지금은 ''만 들어간다(#372에서 정리).
CREATE TABLE adv_attendance_records (
  team_id   INTEGER NOT NULL,
  week_id   TEXT NOT NULL,
  member_id INTEGER NOT NULL REFERENCES group_membership (id) ON DELETE CASCADE,
  sub_type  TEXT NOT NULL DEFAULT '' CHECK (sub_type IN ('', '멘멘', '친바')),
  status    TEXT NOT NULL DEFAULT 'unmarked' CHECK (
    status IN ('present', 'late', 'earlyLeave', 'absent', 'excusedAbsent',
               'remote', 'unexcusedLate', 'unexcusedAbsent', 'unmarked')
  ),
  memo      TEXT,
  PRIMARY KEY (team_id, week_id, member_id, sub_type),
  FOREIGN KEY (team_id, week_id) REFERENCES adv_attendance_sessions (team_id, week_id) ON DELETE CASCADE
);

-- 멘멘/친바 줄은 멘멘 스터디에서만 쓸 수 있다. 이 표에는 ADV 팀만 들어온다.
CREATE TRIGGER trg_records_sub_type_mentoring_only
BEFORE INSERT ON adv_attendance_records
WHEN NEW.sub_type <> ''
BEGIN
  SELECT RAISE(ABORT, 'sub_type(멘멘/친바)은 멘멘 스터디에서만 쓸 수 있습니다');
END;

CREATE INDEX idx_records_session ON adv_attendance_records (team_id, week_id);

-- 주차, 부문별 BASE 활동 날짜(ATT-37).
CREATE VIEW base_week_dates AS
SELECT week_id, track, held_on
  FROM (SELECT w.id AS week_id, d.track, w.end_date,
               date(w.start_date, printf('+%d days', (CASE d.day_of_week
                 WHEN 'SUNDAY' THEN 0 WHEN 'MONDAY' THEN 1 WHEN 'TUESDAY' THEN 2 WHEN 'WEDNESDAY' THEN 3
                 WHEN 'THURSDAY' THEN 4 WHEN 'FRIDAY' THEN 5 ELSE 6 END - strftime('%w', w.start_date) + 7) % 7)) AS held_on
          FROM season_week w
          JOIN activity_season s ON s.id = w.activity_season_id
          JOIN season_base_weekday d ON d.activity_season_id = s.id
         WHERE w.is_void = 0
           AND EXISTS (SELECT 1 FROM season_week b
                        WHERE b.activity_season_id = s.id AND b.week_no <= w.week_no
                          AND s.base_start_on BETWEEN b.start_date AND b.end_date))
 WHERE held_on <= end_date;

-- ─── 옛 BASE 출결 경로(base-tracks)용 연결 ───
-- shortcut: 옛 화면이 팀 id, 'w1' 주차, 소문자 상태로 읽고 쓰는 것을 ERD 표에 잇는다.
-- shortcut: 새 경로로 저장한 기록 가운데 공통 17주차부터의 것과 옛 트랙원이 아닌 회원의 것은 옛 화면에 보이지 않는다.
-- shortcut: 옛 경로로 바꾼 기록은 기록자와 변경 이력(attendance_record_history)을 남기지 않는다.
-- BASE 화면을 /admin/attendance/base로 옮기면(#372) 이 절의 표, 뷰, 트리거를 지운다.

-- 옛 경로가 쓰는 트랙 id(base_27_analysis)와 반기, 부문의 대응. 글자 id라 숫자인 activity_group.id와 겹치지 않는다.
CREATE VIEW base_tracks AS
SELECT 'base_' || s.id || '_' || CASE t.code WHEN 'ANALYSIS' THEN 'analysis' WHEN 'VISUALIZATION' THEN 'vis' ELSE 'eng' END AS id,
       s.id AS semester_cohort, t.code AS track
  FROM activity_season s CROSS JOIN tracks t;

-- 트랙원은 그 반기에 BASE로 등록된 회원 가운데 본래 부문이나 병행 부문이 그 트랙인 사람이다(ATT-37과 같은 명단).
CREATE VIEW base_track_members AS
SELECT b.id || '_' || e.member_id AS id, b.id AS team_id, e.member_id AS user_id, e.id AS enrollment_id
  FROM base_tracks b
  JOIN member_enrollment e ON e.activity_season_id = b.semester_cohort AND e.season_role = 'BASE' AND e.deleted_at IS NULL
  JOIN member m ON m.id = e.member_id AND (m.track = b.track OR e.parallel_track = b.track);

-- 부문마다 옛 주차 'wN'이 어느 공통 주차의 출석부인지와, ERD에 없는 옛 값(제출 표시, 사진).
-- 출석부를 만들 때 한 번 정해 두어, 나중에 주차 날짜를 바꿔도 옛 주차와 출석부가 일대일로 남는다.
CREATE TABLE base_session_legacy (
  activity_season_id INTEGER NOT NULL REFERENCES activity_season (id) ON DELETE CASCADE,
  track              TEXT    NOT NULL REFERENCES tracks (code),
  week_id            TEXT    NOT NULL REFERENCES weeks (id),
  season_week_id     INTEGER NOT NULL REFERENCES season_week (id) ON DELETE CASCADE,
  submitted          INTEGER NOT NULL DEFAULT 0,
  submitted_at       TEXT,
  image_id           INTEGER REFERENCES images (id),
  PRIMARY KEY (activity_season_id, track, week_id),
  UNIQUE (season_week_id, track)
);
CREATE TABLE base_record_memo (
  session_id INTEGER NOT NULL REFERENCES attendance_session (id) ON DELETE CASCADE,
  member_id  TEXT    NOT NULL, -- base_track_members.id
  memo       TEXT    NOT NULL,
  PRIMARY KEY (session_id, member_id)
);

-- 옛 상태값과 ERD 상태값. 미정(unmarked)은 기록 행이 없는 것이다.
CREATE VIEW base_status_codes (legacy, code) AS
VALUES ('present', 'PRESENT'), ('late', 'LATE'), ('earlyLeave', 'EARLY_LEAVE'), ('absent', 'EXCUSED_ABSENCE'),
       ('excusedAbsent', 'APPROVED_ABSENCE'), ('remote', 'REMOTE'), ('unexcusedLate', 'UNEXCUSED_LATE'),
       ('unexcusedAbsent', 'UNEXCUSED_ABSENCE');

CREATE VIEW base_team_sessions AS
SELECT s.id AS session_id, t.id AS team_id, l.week_id, l.submitted, l.submitted_at, l.image_id
  FROM base_session_legacy l
  JOIN attendance_session s ON s.activity_type = 'BASE' AND s.week_id = l.season_week_id AND s.track = l.track
  JOIN base_tracks t ON t.semester_cohort = l.activity_season_id AND t.track = l.track;

-- BASE 트랙원마다 세션 칸 하나. 기록이 없으면 record_id가 NULL이다.
CREATE VIEW base_team_records AS
SELECT b.team_id, b.week_id, tm.id AS member_id, b.session_id, tm.enrollment_id, r.id AS record_id,
       COALESCE(c.legacy, 'unmarked') AS status, n.memo
  FROM base_team_sessions b
  JOIN base_track_members tm ON tm.team_id = b.team_id
  LEFT JOIN attendance_record r ON r.session_id = b.session_id AND r.enrollment_id = tm.enrollment_id
  LEFT JOIN base_status_codes c ON c.code = r.status
  LEFT JOIN base_record_memo n ON n.session_id = b.session_id AND n.member_id = tm.id;

-- 두 쪽의 id 타입이 다르므로 ADV의 숫자 id를 글자로 맞춘다.
CREATE VIEW attendance_sessions AS
SELECT CAST(team_id AS TEXT) AS team_id, week_id, submitted, submitted_at, image_id, pdf_url, pdf_name, pdf_size FROM adv_attendance_sessions
UNION ALL
SELECT team_id, week_id, submitted, submitted_at, image_id, NULL, NULL, NULL FROM base_team_sessions;

CREATE VIEW attendance_records AS
SELECT CAST(team_id AS TEXT) AS team_id, week_id, CAST(member_id AS TEXT) AS member_id, sub_type, status, memo FROM adv_attendance_records
UNION ALL
SELECT team_id, week_id, member_id, '', status, memo FROM base_team_records;

CREATE TRIGGER trg_sessions_insert_adv INSTEAD OF INSERT ON attendance_sessions
WHEN NEW.team_id NOT GLOB 'base_*'
BEGIN
  INSERT INTO adv_attendance_sessions (team_id, week_id, submitted, submitted_at, image_id, pdf_url, pdf_name, pdf_size)
  VALUES (NEW.team_id, NEW.week_id, COALESCE(NEW.submitted, 0), NEW.submitted_at, NEW.image_id,
          NEW.pdf_url, NEW.pdf_name, NEW.pdf_size);
END;
-- 옛 주차가 들어갈 공통 주차: 주차 날짜가 든 주, 없으면 다른 주차의 날짜가 들지 않은 주 가운데 번호가 가장 가까운 주.
CREATE TRIGGER trg_sessions_insert_base INSTEAD OF INSERT ON attendance_sessions
WHEN NEW.team_id GLOB 'base_*'
BEGIN
  INSERT INTO base_session_legacy (activity_season_id, track, week_id, season_week_id, submitted, submitted_at, image_id)
  SELECT t.semester_cohort, t.track, w.id,
         -- 이미 있는 옛 주차면 그 주를 그대로 넣어 기본 키 충돌로 끝낸다(OR IGNORE면 건너뛴다).
         COALESCE(
           (SELECT l.season_week_id FROM base_session_legacy l
             WHERE l.activity_season_id = t.semester_cohort AND l.track = t.track AND l.week_id = w.id),
           (SELECT sw.id FROM season_week sw
              LEFT JOIN cohort_week_dates d ON d.cohort = sw.activity_season_id AND d.date BETWEEN sw.start_date AND sw.end_date
             WHERE sw.activity_season_id = t.semester_cohort
               AND NOT EXISTS (SELECT 1 FROM attendance_session s
                                WHERE s.activity_type = 'BASE' AND s.week_id = sw.id AND s.track = t.track)
             ORDER BY d.week_num IS NOT w.week_num, d.week_num IS NOT NULL, abs(sw.week_no - w.week_num), sw.week_no
             LIMIT 1)),
         COALESCE(NEW.submitted, 0), NEW.submitted_at, NEW.image_id
    FROM base_tracks t JOIN weeks w ON w.id = NEW.week_id
   WHERE t.id = NEW.team_id;
  INSERT INTO attendance_session (activity_season_id, activity_type, week_id, track, held_on)
  SELECT l.activity_season_id, 'BASE', l.season_week_id, l.track,
         (SELECT d.held_on FROM base_week_dates d WHERE d.week_id = l.season_week_id AND d.track = l.track)
    FROM base_tracks t
    JOIN base_session_legacy l ON l.activity_season_id = t.semester_cohort AND l.track = t.track AND l.week_id = NEW.week_id
   WHERE t.id = NEW.team_id
     AND NOT EXISTS (SELECT 1 FROM base_team_sessions WHERE team_id = NEW.team_id AND week_id = NEW.week_id);
END;
CREATE TRIGGER trg_sessions_update INSTEAD OF UPDATE ON attendance_sessions
BEGIN
  UPDATE adv_attendance_sessions
     SET submitted = NEW.submitted, submitted_at = NEW.submitted_at, image_id = NEW.image_id,
         pdf_url = NEW.pdf_url, pdf_name = NEW.pdf_name, pdf_size = NEW.pdf_size
   WHERE team_id = OLD.team_id AND week_id = OLD.week_id;
  UPDATE base_session_legacy
     SET submitted = NEW.submitted, submitted_at = NEW.submitted_at, image_id = NEW.image_id
   WHERE week_id = OLD.week_id
     AND (activity_season_id, track) = (SELECT semester_cohort, track FROM base_tracks WHERE id = OLD.team_id);
END;
CREATE TRIGGER trg_sessions_delete INSTEAD OF DELETE ON attendance_sessions
BEGIN
  DELETE FROM adv_attendance_sessions WHERE team_id = OLD.team_id AND week_id = OLD.week_id;
  DELETE FROM attendance_record WHERE session_id IN
    (SELECT session_id FROM base_team_sessions WHERE team_id = OLD.team_id AND week_id = OLD.week_id);
  DELETE FROM attendance_session WHERE id IN
    (SELECT session_id FROM base_team_sessions WHERE team_id = OLD.team_id AND week_id = OLD.week_id);
END;

CREATE TRIGGER trg_records_insert_adv INSTEAD OF INSERT ON attendance_records
WHEN NEW.team_id NOT GLOB 'base_*'
BEGIN
  INSERT INTO adv_attendance_records (team_id, week_id, member_id, sub_type, status, memo)
  VALUES (NEW.team_id, NEW.week_id, NEW.member_id, COALESCE(NEW.sub_type, ''), COALESCE(NEW.status, 'unmarked'), NEW.memo);
END;
-- 트랙원의 칸은 세션이 있으면 이미 미정으로 보이므로, 미정을 넣는 것은 아무것도 바꾸지 않는다.
CREATE TRIGGER trg_records_insert_base INSTEAD OF INSERT ON attendance_records
WHEN NEW.team_id GLOB 'base_*'
BEGIN
  SELECT RAISE(ABORT, 'BASE 명단이나 출석부에 없어 출결을 저장할 수 없습니다')
   WHERE NEW.status <> 'unmarked' AND NOT EXISTS (
     SELECT 1 FROM base_team_records
      WHERE team_id = NEW.team_id AND week_id = NEW.week_id AND member_id = NEW.member_id AND enrollment_id IS NOT NULL);
  INSERT INTO attendance_record (session_id, enrollment_id, status, source)
  SELECT b.session_id, b.enrollment_id, c.code, 'DIRECT'
    FROM base_team_records b JOIN base_status_codes c ON c.legacy = NEW.status
   WHERE b.team_id = NEW.team_id AND b.week_id = NEW.week_id AND b.member_id = NEW.member_id;
  INSERT INTO base_record_memo (session_id, member_id, memo)
  SELECT session_id, member_id, NEW.memo FROM base_team_records
   WHERE NEW.memo IS NOT NULL AND team_id = NEW.team_id AND week_id = NEW.week_id AND member_id = NEW.member_id;
END;
CREATE TRIGGER trg_records_update_adv INSTEAD OF UPDATE ON attendance_records
WHEN OLD.team_id NOT GLOB 'base_*'
BEGIN
  UPDATE adv_attendance_records SET status = NEW.status, memo = NEW.memo
   WHERE team_id = OLD.team_id AND week_id = OLD.week_id AND member_id = OLD.member_id AND sub_type = OLD.sub_type;
END;
CREATE TRIGGER trg_records_update_base INSTEAD OF UPDATE ON attendance_records
WHEN OLD.team_id GLOB 'base_*'
BEGIN
  SELECT RAISE(ABORT, 'BASE 명단에 없어 출결을 저장할 수 없습니다')
   WHERE NEW.status <> 'unmarked' AND NOT EXISTS (
     SELECT 1 FROM base_team_records
      WHERE team_id = OLD.team_id AND week_id = OLD.week_id AND member_id = OLD.member_id AND enrollment_id IS NOT NULL);
  -- 기록이 없던 칸은 새로 만들고, 상태가 바뀐 칸만 버전을 올린다.
  INSERT INTO attendance_record (session_id, enrollment_id, status, source)
  SELECT b.session_id, b.enrollment_id, c.code, 'DIRECT'
    FROM base_team_records b JOIN base_status_codes c ON c.legacy = NEW.status
   WHERE b.team_id = OLD.team_id AND b.week_id = OLD.week_id AND b.member_id = OLD.member_id AND b.record_id IS NULL;
  UPDATE attendance_record
     SET status = (SELECT code FROM base_status_codes WHERE legacy = NEW.status),
         source = 'DIRECT', recorded_by = NULL, version = version + 1, updated_at = CURRENT_TIMESTAMP
   WHERE NEW.status <> 'unmarked' AND NEW.status <> OLD.status AND OLD.status <> 'unmarked'
     AND id = (SELECT record_id FROM base_team_records
                WHERE team_id = OLD.team_id AND week_id = OLD.week_id AND member_id = OLD.member_id);
  DELETE FROM attendance_record
   WHERE NEW.status = 'unmarked'
     AND id = (SELECT record_id FROM base_team_records
                WHERE team_id = OLD.team_id AND week_id = OLD.week_id AND member_id = OLD.member_id);
  DELETE FROM base_record_memo WHERE member_id = OLD.member_id AND session_id IN
    (SELECT session_id FROM base_team_sessions WHERE team_id = OLD.team_id AND week_id = OLD.week_id);
  INSERT INTO base_record_memo (session_id, member_id, memo)
  SELECT session_id, OLD.member_id, NEW.memo FROM base_team_sessions
   WHERE NEW.memo IS NOT NULL AND team_id = OLD.team_id AND week_id = OLD.week_id;
END;
CREATE TRIGGER trg_records_delete INSTEAD OF DELETE ON attendance_records
BEGIN
  DELETE FROM adv_attendance_records
   WHERE team_id = OLD.team_id AND week_id = OLD.week_id AND member_id = OLD.member_id AND sub_type = OLD.sub_type;
  DELETE FROM attendance_record WHERE id =
    (SELECT record_id FROM base_team_records
      WHERE team_id = OLD.team_id AND week_id = OLD.week_id AND member_id = OLD.member_id);
  DELETE FROM base_record_memo WHERE member_id = OLD.member_id AND session_id IN
    (SELECT session_id FROM base_team_sessions WHERE team_id = OLD.team_id AND week_id = OLD.week_id);
END;
