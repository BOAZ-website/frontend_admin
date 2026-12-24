-- 임시 DB 스키마: BASE, ADV 화면이 쓰는 옛 출결 표(주차, 주차별 제출 상태, 멤버별 출결, 활동 사진).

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

-- 팀의 주차별 제출 상태와 활동 사진. 방학 1~8주차, 학기 9~16주차.
CREATE TABLE attendance_sessions (
  team_id            TEXT    NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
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

-- 멤버별 출결. sub_type의 '멘멘', '친바'는 스터디가 쓰던 값이라 지금은 ''만 들어간다(#372에서 정리).
CREATE TABLE attendance_records (
  team_id   TEXT NOT NULL,
  week_id   TEXT NOT NULL,
  member_id TEXT NOT NULL REFERENCES team_members (id) ON DELETE CASCADE,
  sub_type  TEXT NOT NULL DEFAULT '' CHECK (sub_type IN ('', '멘멘', '친바')),
  status    TEXT NOT NULL DEFAULT 'unmarked' CHECK (
    status IN ('present', 'late', 'earlyLeave', 'absent', 'excusedAbsent',
               'remote', 'unexcusedLate', 'unexcusedAbsent', 'unmarked')
  ),
  memo      TEXT,
  PRIMARY KEY (team_id, week_id, member_id, sub_type),
  FOREIGN KEY (team_id, week_id) REFERENCES attendance_sessions (team_id, week_id) ON DELETE CASCADE
);

-- 멘멘/친바 줄은 멘멘 스터디에서만 쓸 수 있다.
CREATE TRIGGER trg_records_sub_type_mentoring_only
BEFORE INSERT ON attendance_records
WHEN NEW.sub_type <> '' AND (SELECT kind FROM teams WHERE id = NEW.team_id) <> 'MENTORING'
BEGIN
  SELECT RAISE(ABORT, 'sub_type(멘멘/친바)은 멘멘 스터디에서만 쓸 수 있습니다');
END;

CREATE INDEX idx_records_session ON attendance_records (team_id, week_id);
