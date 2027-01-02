-- 임시 DB 스키마: 백엔드 출결 ERD의 회차, 세션, 출결 기록, 제출. BASE, ADV, 스터디가 같이 쓴다.
-- 기록자, 제출자가 운영진 계정(admin)을 가리켜 admin-schema.sql 다음에 읽는다.

CREATE TABLE study_round (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES activity_group(id),
  round_no INTEGER NOT NULL CHECK (round_no > 0),
  held_on TEXT NOT NULL CHECK (held_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  UNIQUE (group_id, round_no)
);

CREATE TABLE attendance_session (
  id INTEGER PRIMARY KEY,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season(id),
  activity_type TEXT NOT NULL CHECK (activity_type IN ('BASE', 'ADV', 'STUDY', 'EVENT')),
  week_id INTEGER REFERENCES season_week(id),
  group_id INTEGER REFERENCES activity_group(id),
  event_id INTEGER,
  event_column_id INTEGER UNIQUE,
  study_round_id INTEGER REFERENCES study_round(id),
  track TEXT REFERENCES tracks(code),
  study_row TEXT CHECK (study_row IN ('MENMEN', 'CHINBA', 'GENERAL')),
  held_on TEXT,
  session_key TEXT GENERATED ALWAYS AS (
    CASE activity_type
      WHEN 'BASE' THEN 'BASE:' || week_id || ':' || track
      -- 부문 입력 주차는 부문(track), 팀장 입력 주차는 팀(group_id)마다 하나다.
      WHEN 'ADV' THEN 'ADV:' || week_id || ':' || IFNULL(group_id, track)
      WHEN 'STUDY' THEN 'STUDY:' || study_round_id || ':' || study_row
      WHEN 'EVENT' THEN 'EVENT:' || event_id || ':' || event_column_id
    END
  ) STORED NOT NULL UNIQUE,
  CHECK (
    (activity_type = 'BASE' AND week_id IS NOT NULL AND track IS NOT NULL) OR
    (activity_type = 'ADV' AND week_id IS NOT NULL AND (group_id IS NULL) <> (track IS NULL)) OR
    (activity_type = 'STUDY' AND study_round_id IS NOT NULL AND study_row IS NOT NULL) OR
    (activity_type = 'EVENT' AND event_id IS NOT NULL AND event_column_id IS NOT NULL)
  )
);
CREATE INDEX idx_attendance_session_season_type ON attendance_session(activity_season_id, activity_type);
-- 스터디 회차로 세션을 찾는 조인(출결표, 점수 집계)이 표 전체를 훑지 않게 한다.
CREATE INDEX idx_attendance_session_study_round ON attendance_session(study_round_id);

CREATE TABLE attendance_record (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES attendance_session(id),
  enrollment_id INTEGER REFERENCES member_enrollment(id),
  guest_id INTEGER,
  status TEXT NOT NULL CHECK (status IN ('PRESENT', 'LATE', 'EARLY_LEAVE', 'EXCUSED_ABSENCE', 'APPROVED_ABSENCE', 'REMOTE', 'UNEXCUSED_LATE', 'UNEXCUSED_ABSENCE', 'ABSENT_STUDY')),
  modifier TEXT CHECK (modifier IN ('EXCUSED', 'FORCE_MAJEURE', 'FIRST_ONLY', 'SECOND_ONLY')),
  source TEXT NOT NULL CHECK (source IN ('DIRECT', 'SUBMISSION')),
  recorded_by INTEGER REFERENCES admin(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  UNIQUE (session_id, enrollment_id),
  UNIQUE (session_id, guest_id),
  CHECK ((enrollment_id IS NULL) <> (guest_id IS NULL))
);
CREATE INDEX idx_attendance_record_enrollment ON attendance_record(enrollment_id);

CREATE TABLE attendance_record_history (
  id INTEGER PRIMARY KEY,
  record_id INTEGER,
  session_id INTEGER,
  enrollment_id INTEGER,
  guest_id INTEGER,
  action TEXT NOT NULL CHECK (action IN ('CREATE', 'UPDATE', 'DELETE')),
  before_json TEXT CHECK (before_json IS NULL OR json_valid(before_json)),
  after_json TEXT CHECK (after_json IS NULL OR json_valid(after_json)),
  reason TEXT,
  actor_admin_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_attendance_history_enrollment ON attendance_record_history(enrollment_id, created_at);
CREATE INDEX idx_attendance_history_record ON attendance_record_history(record_id);

CREATE TABLE attendance_submission (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES activity_group(id),
  week_id INTEGER NOT NULL REFERENCES season_week(id),
  round_no INTEGER CHECK (round_no > 0),
  submission_key TEXT GENERATED ALWAYS AS (
    CASE WHEN round_no IS NULL THEN 'ADV:' || group_id || ':' || week_id
      ELSE 'STUDY:' || group_id || ':' || round_no END
  ) STORED NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED')),
  submitted_by INTEGER REFERENCES admin(id) ON DELETE SET NULL,
  submitted_by_snapshot TEXT CHECK (submitted_by_snapshot IS NULL OR json_valid(submitted_by_snapshot)),
  submitted_at TEXT NOT NULL,
  reviewed_by INTEGER REFERENCES admin(id) ON DELETE SET NULL,
  reviewed_by_snapshot TEXT CHECK (reviewed_by_snapshot IS NULL OR json_valid(reviewed_by_snapshot)),
  reviewed_at TEXT,
  version INTEGER NOT NULL DEFAULT 0
);
-- ATT-44: 계정이 삭제되거나 이름이 바뀌어도 제출·승인 당시 계정 id와 이름은 남긴다.
CREATE TRIGGER trg_submission_actor_on_insert
AFTER INSERT ON attendance_submission
BEGIN
  UPDATE attendance_submission SET
    submitted_by_snapshot = (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN member u ON u.id = a.member_id WHERE a.id = NEW.submitted_by),
    reviewed_by_snapshot = (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN member u ON u.id = a.member_id WHERE a.id = NEW.reviewed_by)
  WHERE id = NEW.id;
END;

CREATE TRIGGER trg_submission_actor_on_update
AFTER UPDATE OF submitted_by, submitted_at, reviewed_by ON attendance_submission
BEGIN
  UPDATE attendance_submission SET
    submitted_by_snapshot = CASE WHEN NEW.submitted_by IS NOT NULL AND (NEW.submitted_by IS NOT OLD.submitted_by OR NEW.submitted_at IS NOT OLD.submitted_at)
      THEN (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN member u ON u.id = a.member_id WHERE a.id = NEW.submitted_by) ELSE submitted_by_snapshot END,
    reviewed_by_snapshot = CASE WHEN NEW.reviewed_by IS NOT OLD.reviewed_by AND NEW.reviewed_by IS NOT NULL
      THEN (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN member u ON u.id = a.member_id WHERE a.id = NEW.reviewed_by) ELSE reviewed_by_snapshot END
  WHERE id = NEW.id;
END;

CREATE INDEX idx_submission_group_week ON attendance_submission(group_id, week_id);
CREATE INDEX idx_submission_group_round ON attendance_submission(group_id, round_no);

CREATE TABLE submission_item (
  id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES attendance_submission(id),
  slot_key TEXT NOT NULL,
  round_no INTEGER,
  held_on TEXT,
  study_row TEXT CHECK (study_row IN ('MENMEN', 'CHINBA', 'GENERAL')),
  enrollment_id INTEGER NOT NULL REFERENCES member_enrollment(id),
  status TEXT CHECK (status IN ('PRESENT', 'LATE', 'EARLY_LEAVE', 'EXCUSED_ABSENCE', 'APPROVED_ABSENCE', 'REMOTE', 'UNEXCUSED_LATE', 'UNEXCUSED_ABSENCE', 'ABSENT_STUDY')),
  UNIQUE (submission_id, slot_key, enrollment_id)
);

CREATE TABLE submission_evidence (
  id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES attendance_submission(id),
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('PHOTO', 'PDF')),
  study_row TEXT CHECK (study_row IN ('MENMEN', 'CHINBA', 'GENERAL')),
  s3_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 0 AND 5242880),
  replaced_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_submission_evidence_current ON submission_evidence(submission_id, evidence_type)
  WHERE replaced_at IS NULL;

-- 옛 BASE 출결 경로용 연결(attendance-schema.sql). attendance_session 표가 있어야 해서 여기에 둔다. 그 절과 함께 지운다.
-- 새 경로로 만든 출석부의 옛 주차: 주차 날짜가 든 번호, 없으면 공통 주차 번호. 이미 쓰는 번호면 비워 둔다.
CREATE TRIGGER trg_base_session_label AFTER INSERT ON attendance_session
WHEN NEW.activity_type = 'BASE'
 AND NOT EXISTS (SELECT 1 FROM base_session_legacy WHERE season_week_id = NEW.week_id AND track = NEW.track)
BEGIN
  INSERT INTO base_session_legacy (activity_season_id, track, week_id, season_week_id)
  SELECT NEW.activity_season_id, NEW.track, w.id, sw.id
    FROM season_week sw
    JOIN weeks w
    LEFT JOIN cohort_week_dates d ON d.cohort = sw.activity_season_id AND d.week_num = w.week_num
                                 AND d.date BETWEEN sw.start_date AND sw.end_date
   WHERE sw.id = NEW.week_id AND (d.date IS NOT NULL OR w.week_num = sw.week_no)
     AND NOT EXISTS (SELECT 1 FROM base_session_legacy l WHERE l.activity_season_id = NEW.activity_season_id
                        AND l.track = NEW.track AND l.week_id = w.id)
   ORDER BY d.date IS NULL, w.week_num
   LIMIT 1;
END;
CREATE TRIGGER trg_base_session_unlabel AFTER DELETE ON attendance_session
WHEN OLD.activity_type = 'BASE'
BEGIN
  DELETE FROM base_session_legacy WHERE season_week_id = OLD.week_id AND track = OLD.track;
END;
