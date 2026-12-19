-- BOAZ Admin 임시 DB 스키마 (SQLite)
--
-- 백엔드가 붙기 전까지 이 파일과 seed.sql이 앱의 "DB" 역할을 한다.
-- 앱이 시작될 때 sql.js(브라우저용 SQLite)로 schema.sql → seed.sql 순서로 실행하며,
-- 화면의 모든 조회·입력은 이 DB를 기준으로 한다(새로고침하면 seed 상태로 돌아간다).
-- 테이블 구성은 확정 스펙이 아니라 현재 화면 구조에서 필요한 형태로 잡은 초안이다.

PRAGMA foreign_keys = ON;

-- 부문(ENUM). 백엔드 Track 코드(ANALYSIS·VISUALIZATION·ENGINEERING)만 쓸 수 있고, 사람과 팀의 부문은 모두 이 값을 가리킨다.
-- 화면 이름(분석·AI 등)은 저장하지 않는다. 기수별 이름은 FE(src/entities/track/model/track.ts)가 정한다.
CREATE TABLE tracks (
  code       TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL UNIQUE
);

-- 활동 반기(백엔드 activity_season, erd/attendance.md). 칸·제약은 백엔드 ERD와 같다.
-- id는 백엔드에서는 자동 번호지만 임시 DB에서는 BASE 기수 번호(26-2 → 27)를 그대로 쓴다. 팀·출결 표가 이 값으로 반기를 가리킨다.
-- 상태는 DRAFT(확정·활성화 전) → ACTIVE(진행, 최대 1개는 서비스가 검사) → ARCHIVED(종료). 지우면 행을 실제로 지운다(ATT-83).
-- 반기 시작·종료일은 저장하지 않고 season_period에서 구한다.
CREATE TABLE activity_season (
  id                            INTEGER PRIMARY KEY,
  name                          TEXT    NOT NULL CHECK (name GLOB '[0-9][0-9]-[12]'),
  base_term                     INTEGER NOT NULL UNIQUE CHECK (base_term > 0),
  adv_term                      INTEGER NOT NULL CHECK (adv_term > 0),
  base_start_on                 TEXT CHECK (base_start_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  adv_start_on                  TEXT CHECK (adv_start_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  vacation_study_start_on       TEXT CHECK (vacation_study_start_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  semester_study_start_on       TEXT CHECK (semester_study_start_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  year                          INTEGER NOT NULL,
  half                          TEXT    NOT NULL CHECK (half IN ('H1', 'H2')),
  status                        TEXT    NOT NULL CHECK (status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  -- ADV 팀장 입력 시작 주차(ADV 활동 주차 번호). NULL이면 팀장 입력을 열지 않는다. 확정 때 기본 4(BE 6차 회의 3-2)
  adv_leader_entry_from_week_no INTEGER CHECK (adv_leader_entry_from_week_no >= 1),
  score_rule_set_id             INTEGER NOT NULL,          -- 점수 규칙 버전(임시 DB는 score_rules.rowid)
  created_at                    TEXT DEFAULT (datetime('now')),
  updated_at                    TEXT DEFAULT (datetime('now')),
  UNIQUE (year, half),
  CHECK (substr(name, 4, 1) = CASE half WHEN 'H1' THEN '1' ELSE '2' END)
);

-- 반기의 방학·학기 기간(백엔드 season_period). 반기 시작·종료일은 이 두 기간의 처음·끝이다.
-- 정하지 않은 옛 반기는 행이 없다. 스터디는 자기 기간이 끝나면 종료된 그룹으로 본다(그룹 계정 관리 표·HOST 계정 정리).
CREATE TABLE season_period (
  id                 INTEGER PRIMARY KEY,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season (id) ON DELETE CASCADE,
  period_type        TEXT    NOT NULL CHECK (period_type IN ('VACATION', 'SEMESTER')),
  start_date         TEXT    NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  end_date           TEXT    NOT NULL CHECK (end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  UNIQUE (activity_season_id, period_type),
  UNIQUE (id, activity_season_id),
  CHECK (start_date <= end_date)
);

-- 반기 공통 주차(백엔드 season_week): 방학·학기 기간을 월~일 주로 나눠 반기 전체에 이어 센다. 기간 사이 빈 주는 행이 없다.
-- 기간을 저장할 때 다시 만들고(entities/cohort/model/schedule.ts commonWeeksOf), 같은 주차 번호의 휴강은 남긴다.
-- 휴강(is_void)은 모든 활동에 적용된다(백엔드 ATT-09). 변경 이력은 감사 로그에 남는다.
CREATE TABLE season_week (
  id                 INTEGER PRIMARY KEY,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season (id) ON DELETE CASCADE,
  period_id          INTEGER NOT NULL REFERENCES season_period (id) ON DELETE CASCADE,
  week_no            INTEGER NOT NULL CHECK (week_no >= 1),
  start_date         TEXT    NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  end_date           TEXT    NOT NULL CHECK (end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  is_void            INTEGER NOT NULL DEFAULT 0 CHECK (is_void IN (0, 1)),
  UNIQUE (activity_season_id, week_no)
);
CREATE INDEX idx_season_week_period ON season_week (period_id);

-- 반기의 BASE 트랙별 세션 요일(백엔드 season_base_weekday, ATT-02 base_weekdays). 트랙마다 한 요일이다.
CREATE TABLE season_base_weekday (
  id                 INTEGER PRIMARY KEY,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season (id) ON DELETE CASCADE,
  track              TEXT    NOT NULL REFERENCES tracks (code),
  day_of_week        TEXT    NOT NULL CHECK (day_of_week IN ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY')),
  UNIQUE (activity_season_id, track)
);

-- ─── 옛 화면용 호환 뷰 ───
-- shortcut: 출결·팀·동아리원 등 옛 임시 API가 쓰던 반기 표(cohorts)와 점수 대상 기수 표(semester_member_terms)를
-- activity_season에서 계산해 보여 준다. 그 화면 작업 때 activity_season을 직접 읽게 바꾸고 이 뷰·트리거를 지운다.
CREATE VIEW cohorts AS
SELECT s.id AS cohort,
       s.name AS semester_label,
       COALESCE((SELECT MIN(p.start_date) FROM season_period p WHERE p.activity_season_id = s.id),
                printf('%04d-%s', s.year, CASE s.half WHEN 'H1' THEN '01-01' ELSE '07-01' END)) AS start_date,
       COALESCE((SELECT MAX(p.end_date) FROM season_period p WHERE p.activity_season_id = s.id),
                printf('%04d-%s', s.year, CASE s.half WHEN 'H1' THEN '06-30' ELSE '12-31' END)) AS end_date,
       CASE s.status WHEN 'ACTIVE' THEN 1 ELSE 0 END AS is_current,
       CASE s.status WHEN 'DRAFT' THEN 1 ELSE 0 END AS is_preparing,
       s.adv_term, s.adv_leader_entry_from_week_no, NULL AS deleted_at,
       s.base_start_on, s.adv_start_on, s.vacation_study_start_on, s.semester_study_start_on,
       s.half, s.score_rule_set_id
  FROM activity_season s;

-- 옛 API의 반기 수정. 시작·종료일은 기간(season_period)에서 구하므로 무시한다.
CREATE TRIGGER trg_cohorts_update INSTEAD OF UPDATE ON cohorts
BEGIN
  UPDATE activity_season
     SET name = NEW.semester_label,
         status = CASE WHEN NEW.is_current = 1 THEN 'ACTIVE' WHEN NEW.is_preparing = 1 THEN 'DRAFT' ELSE 'ARCHIVED' END,
         adv_term = COALESCE(NEW.adv_term, adv_term),
         adv_leader_entry_from_week_no = NEW.adv_leader_entry_from_week_no,
         base_start_on = NEW.base_start_on, adv_start_on = NEW.adv_start_on,
         vacation_study_start_on = NEW.vacation_study_start_on, semester_study_start_on = NEW.semester_study_start_on,
         half = COALESCE(NEW.half, half),
         score_rule_set_id = COALESCE(NEW.score_rule_set_id, score_rule_set_id),
         updated_at = datetime('now')
   WHERE id = OLD.cohort;
END;

-- 옛 API의 반기 등록(BASE 출결 생성·ADV 팀 개설). BASE 기수는 반기 번호, 점수 규칙은 가장 최근 버전으로 둔다.
CREATE TRIGGER trg_cohorts_insert INSTEAD OF INSERT ON cohorts
BEGIN
  INSERT INTO activity_season (id, name, base_term, adv_term, year, half, status,
                               adv_leader_entry_from_week_no, score_rule_set_id)
  VALUES (NEW.cohort, NEW.semester_label, NEW.cohort, COALESCE(NEW.adv_term, NEW.cohort - 1),
          2000 + CAST(substr(NEW.semester_label, 1, 2) AS INTEGER),
          CASE substr(NEW.semester_label, 4, 1) WHEN '1' THEN 'H1' ELSE 'H2' END,
          CASE WHEN NEW.is_current = 1 THEN 'ACTIVE' WHEN NEW.is_preparing = 1 THEN 'DRAFT' ELSE 'ARCHIVED' END,
          NEW.adv_leader_entry_from_week_no,
          COALESCE(NEW.score_rule_set_id, (SELECT MAX(rowid) FROM score_rules)));
END;

-- 반기별 점수 집계 대상 회원 기수: 그 반기의 BASE·ADV 기수.
CREATE VIEW semester_member_terms AS
SELECT id AS cohort, base_term AS term FROM activity_season
UNION
SELECT id, adv_term FROM activity_season;

-- 동아리원. 스터디원·ADV 팀원·스터디장 후보는 모두 이 테이블의 사람을 가리킨다.
CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  provider    TEXT NOT NULL DEFAULT 'KAKAO' CHECK (provider IN ('KAKAO', 'GOOGLE', 'NAVER')),
  provider_id TEXT NOT NULL DEFAULT '',
  nickname    TEXT,
  member_type TEXT NOT NULL DEFAULT 'OUTSIDER' CHECK (member_type IN ('OUTSIDER', 'MEMBER')),
  name        TEXT    NOT NULL,
  term        INTEGER NOT NULL,                             -- 기수 (예: 26)
  track       TEXT    NOT NULL REFERENCES tracks (code),    -- 부문
  affiliation TEXT    NOT NULL DEFAULT '',                  -- 학교·회사 등 소속
  email       TEXT    NOT NULL DEFAULT '',
  phone       TEXT    NOT NULL DEFAULT '',
  university  TEXT    NOT NULL DEFAULT '',                  -- 대학교
  major       TEXT    NOT NULL DEFAULT '',                  -- 전공
  minor_double_major TEXT NOT NULL DEFAULT '[]',             -- JSON 배열
  last_semester INTEGER,
  military_status TEXT CHECK (military_status IN ('COMPLETED_OR_EXEMPT', 'NOT_COMPLETED')),
  birth_date TEXT CHECK (birth_date IS NULL OR birth_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), -- 생년월일
  -- 동명이인 구분값(백엔드 member.name_suffix): 같은 기수·부문·이름의 회원이 있을 때만 출생연도 끝 두 자리를 붙인다.
  name_suffix TEXT CHECK (name_suffix IS NULL OR name_suffix GLOB '[0-9][0-9]'),
  version     INTEGER NOT NULL DEFAULT 0,                   -- 회원 수정(MEM-03)의 낙관적 잠금
  -- 병행 부문: 자기 부문(track) 말고 함께 활동하는 부문. 없으면 NULL
  parallel_track TEXT REFERENCES tracks (code) CHECK (parallel_track IS NULL OR parallel_track <> track),
  graduation_date TEXT CHECK (graduation_date IS NULL OR graduation_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  grad_school_plan INTEGER NOT NULL DEFAULT 0 CHECK (grad_school_plan IN (0, 1)),
  -- 동아리원 관리 화면에서 고치는 값: 활동 상태(ACTIVE 활동기수, COMPLETED 수료, WITHDRAWN 탈동, EXPELLED 제명), 동아리 역할
  club_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (club_status IN ('ACTIVE', 'COMPLETED', 'NOT_COMPLETED', 'WITHDRAWN', 'EXPELLED')),
  club_role   TEXT NOT NULL DEFAULT 'MEMBER' CHECK (club_role IN ('MEMBER', 'OPERATOR')),
  deleted_at  TEXT,                                     -- 잘못 등록해 지운 회원(soft delete). 값이 있으면 목록에서 뺀다
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- 같은 기수·부문·이름의 회원은 name_suffix로 구분한다(백엔드 erd/member.md). 이름·기수 UNIQUE는 두지 않는다.
CREATE INDEX idx_users_identity ON users (term, track, name) WHERE deleted_at IS NULL;

-- 반기 등록(백엔드 member_enrollment): 출결·점수 시스템이 쓰는 반기별 명단. users는 전역 계정/프로필이고,
-- 등록이 살아 있는(deleted_at IS NULL) 사람만 해당 반기의 팀원·팀장 후보로 조회된다. 새 반기는 빈 명단으로 시작한다.
CREATE TABLE member_enrollment (
  id                 INTEGER PRIMARY KEY,
  -- 백엔드 member.id 자리. 임시 DB에서는 동아리원 명단(users)이다. 이름·기수·부문은 복사하지 않고 users에서 읽는다.
  member_id          TEXT    NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season (id) ON DELETE CASCADE,
  -- 이번 반기 구분. 등록할 때 회원 기수로 정한다(반기의 BASE 기수 BASE, ADV 기수 ADV, 그 밖 수료 기수 COMPLETED).
  season_role        TEXT    NOT NULL CHECK (season_role IN ('BASE', 'ADV', 'COMPLETED')),
  menmen_joined      INTEGER NOT NULL DEFAULT 1 CHECK (menmen_joined IN (0, 1)),
  parallel_track     TEXT    REFERENCES tracks (code),     -- 이번 반기 병행 부문. 등록할 때 동아리원 명단의 병행 부문을 복사한다
  note               TEXT,
  version            INTEGER NOT NULL DEFAULT 0,
  deleted_at         TEXT,                                 -- 등록 취소(명단에서 뺌). 다시 넣으면 비운다
  UNIQUE (activity_season_id, member_id),
  UNIQUE (id, activity_season_id)
);
CREATE INDEX idx_member_enrollment_member ON member_enrollment (member_id);
CREATE INDEX idx_member_enrollment_role ON member_enrollment (activity_season_id, season_role);

-- 동아리 활동 명단. 로그인 계정(users)과 분리해 기수별·부문별 이력을 보존한다.
CREATE TABLE members (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  term       INTEGER NOT NULL CHECK (term > 0),
  track      TEXT NOT NULL REFERENCES tracks (code),
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, term, track)
);

-- 사진 파일. path는 public/images 아래의 상대 경로이고, 나중에 업로드 서비스로 옮기면 url을 채운다.
-- 화면에서는 url이 있으면 url, 없으면 path를 써서 이미지를 연다.
CREATE TABLE images (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  path          TEXT NOT NULL,                              -- 예: images/study/sample-study-photo.jpg
  url           TEXT,                                       -- 외부 URL(추후). 없으면 NULL
  original_name TEXT,
  size_label    TEXT                                        -- 예: '2.4 MB'
);

-- 스터디·ADV 팀. group_type으로 스터디/ADV를, kind로 스터디의 종류를 구분한다.
--   · 일반 스터디  : group_type='STUDY', kind='GENERAL'
--   · 멘멘 스터디  : group_type='STUDY', kind='MENTORING'
--   · ADV 팀       : group_type='ADV',   kind='GENERAL'
--   · BASE 트랙    : group_type='BASE',  kind='GENERAL' (기수마다 분석·시각화·엔지니어링 트랙 1개씩, team_name = 트랙 이름)
-- 모든 팀은 활동 기수(cohort)와 부문(track)을 하나씩 가진다. 지난 기수의 팀·출결은 그대로 남아 아카이브 조회에 쓰인다.
-- 이름은 같은 기수·부문 안에서만 겹칠 수 없고,
-- 다른 부문이라면 같은 이름을 쓸 수 있다(예: 분석 '테라폼 스터디'와 엔지니어링 '테라폼 스터디').
-- 화면과 출결 기록은 이름이 아니라 팀 id로 팀을 가리킨다.
-- 이름은 멘멘 스터디는 'A조', 'B조'처럼, 일반 스터디는 '테라폼 스터디'처럼 이름만 쓴다(team_name = study_name).
-- 멘멘 스터디는 팀원마다 멘멘/친바 두 줄로 출결을 기록한다(attendance_records.sub_type).
CREATE TABLE teams (
  id          TEXT PRIMARY KEY,
  group_type  TEXT NOT NULL CHECK (group_type IN ('STUDY', 'ADV', 'BASE')),
  semester_cohort INTEGER NOT NULL DEFAULT 27 REFERENCES activity_season (id), -- 이 팀 데이터가 속한 반기
  cohort      INTEGER NOT NULL DEFAULT 27 CHECK (cohort > 0),   -- 활동 기수. 회원의 기수(users.term)와는 별개다
  track       TEXT NOT NULL REFERENCES tracks (code),       -- 부문
  team_name   TEXT NOT NULL,                                -- 부문 안에서만 유일
  study_name  TEXT NOT NULL,
  leader_id   TEXT REFERENCES users (id),                   -- 스터디장·팀장
  schedule    TEXT NOT NULL DEFAULT '미정',
  period      TEXT NOT NULL CHECK (period IN ('방학', '학기')),
  kind        TEXT NOT NULL DEFAULT 'GENERAL' CHECK (kind IN ('GENERAL', 'MENTORING')),
  description TEXT NOT NULL DEFAULT '',
  -- 스터디 계획서의 총 회차(백엔드 activity_group.planned_sessions). 출석률 분모다. NULL이면 기간 최소 회차(방학 7·학기 10)로 본다.
  planned_sessions INTEGER CHECK (planned_sessions IS NULL OR planned_sessions > 0),
  version     INTEGER NOT NULL DEFAULT 0,                   -- 동시 수정 검사(백엔드 activity_group.version). 그룹 API(ATT-27~32)가 바꿀 때마다 1 올린다
  created_at  TEXT NOT NULL,
  UNIQUE (cohort, track, team_name),                        -- 기존 기수 키 중복 방지
  CHECK (group_type = 'STUDY' OR kind = 'GENERAL')          -- 멘멘은 스터디에만 있다
);

-- 종류별로 바로 조회하기 위한 뷰.
CREATE VIEW mentoring_studies AS
  SELECT * FROM teams WHERE group_type = 'STUDY' AND kind = 'MENTORING';
CREATE VIEW general_studies AS
  SELECT * FROM teams WHERE group_type = 'STUDY' AND kind = 'GENERAL';

-- 팀 소속. 한 사람이 여러 팀에 들어갈 수 있다.
CREATE TABLE team_members (
  id         TEXT PRIMARY KEY,                              -- 출결 기록이 가리키는 멤버 ID
  team_id    TEXT    NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  member_id  TEXT REFERENCES members (id),
  user_id    TEXT REFERENCES users (id),                    -- 기존 시드 호환용, 이후 member_id 사용
  sort_order INTEGER NOT NULL DEFAULT 0,
  -- 멘멘 스터디 멘토 여부. 점수 현황 표에서 이름 칸을 노란 바탕으로 보인다. 백엔드 응답에는 아직 없는 값이다.
  is_mentor  INTEGER NOT NULL DEFAULT 0 CHECK (is_mentor IN (0, 1)),
  UNIQUE (team_id, user_id)
);

-- 주차 목록. 방학은 1~8주차, 학기는 9~16주차이며 스터디는 기간과 관계없이 1~8주차 표를 쓴다.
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
  -- 멘멘 스터디가 주차별로 첨부하는 PDF 자료(없으면 NULL). 멘멘 스터디만 쓴다.
  pdf_url            TEXT,
  pdf_name           TEXT,
  pdf_size           TEXT,
  PRIMARY KEY (team_id, week_id)
);

-- 멤버별 출결. 멘멘 스터디는 멤버마다 sub_type '멘멘'/'친바' 두 줄을 따로 기록하고, 그 외에는 ''를 쓴다.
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

CREATE INDEX idx_team_members_team ON team_members (team_id);
CREATE INDEX idx_records_session ON attendance_records (team_id, week_id);

-- 기존 조회 코드와의 호환용 뷰. 반기는 모든 팀이 명시적인 외래 키로 직접 가진다.
CREATE VIEW team_semesters AS
  SELECT id AS team_id, semester_cohort FROM teams;

-- 출결 점수 규칙 버전. 점수 기준이 바뀔 때 새 버전을 만들고 적용 기간으로 사용할 버전을 고른다.
-- 전체에서 ACTIVE 규칙은 하나뿐이다. term은 기존 API 호환용 값이다.
-- 백엔드 score_rule_set에는 반기 칸이 없고 반기가 규칙을 가리키므로(activity_season.score_rule_set_id) term에 외래 키를 두지 않는다.
-- 외래 키가 있으면 규칙이 가리키는 진행 예정 반기를 지울 수 없다(ATT-83).
CREATE TABLE score_rules (
  id                        TEXT PRIMARY KEY,
  version                   INTEGER NOT NULL,
  term                      INTEGER NOT NULL CHECK (term > 0),
  name                      TEXT    NOT NULL,
  start_date                TEXT    NOT NULL,
  end_date                  TEXT,
  status                    TEXT    NOT NULL CHECK (status IN ('ACTIVE', 'INACTIVE', 'DRAFT', 'SCHEDULED')),
  activated_at              TEXT,
  created_by                TEXT    NOT NULL,
  description               TEXT    NOT NULL DEFAULT '',
  present_score             REAL    NOT NULL DEFAULT 0,
  absent_penalty            REAL    NOT NULL DEFAULT 0,
  unexcused_absent_penalty  REAL    NOT NULL DEFAULT 0,
  late_penalty              REAL    NOT NULL DEFAULT 0,
  early_leave_penalty       REAL    NOT NULL DEFAULT 0,
  unexcused_late_penalty    REAL    NOT NULL DEFAULT 0,
  study_fail_penalty        REAL    NOT NULL DEFAULT 0,
  study_perfect_bonus       REAL    NOT NULL DEFAULT 0,
  study_pass_bonus          REAL    NOT NULL DEFAULT 0,
  study_leader_bonus        REAL    NOT NULL DEFAULT 0,
  study_pass_max_absences   REAL    NOT NULL DEFAULT 2,  -- 스터디 수료로 보는 최대 결석 횟수(이보다 많이 결석하면 study_fail_penalty)
  study_none_completed_penalty REAL NOT NULL DEFAULT -5, -- 스터디를 하나도 이수(참여)하지 않은 경우 감점
  base_score                REAL    NOT NULL DEFAULT 10,  -- 기본 활동점수(최초 가입 시 1회, 기본: +10)
  newcomer_excused_absent_penalty REAL    NOT NULL DEFAULT -10,  -- 신입 특칙: 운영진이 인정한 사유의 결석(기본: -10)
  newcomer_late_penalty     REAL    NOT NULL DEFAULT -15,  -- 신입 특칙: 지각 또는 조퇴(기본: -15)
  newcomer_excused_late_penalty REAL    NOT NULL DEFAULT -5,  -- 신입 특칙: 인정 사유가 있는 지각 또는 조퇴(기본: -5)
  conference_first_bonus    REAL    NOT NULL DEFAULT 1,  -- 컨퍼런스 1차 출석 가점(기본: +1)
  conference_second_bonus   REAL    NOT NULL DEFAULT 1,  -- 컨퍼런스 2차 출석 가점(기본: +1)
  excused_absent_score      REAL    NOT NULL DEFAULT 0,  -- 인정결석 점수(기본: 0)
  unexcused_lates_per_absence REAL    NOT NULL DEFAULT 3,  -- 무단결석 1회로 환산하는 무단지각 횟수(기본: 3)
  expel_unexcused_absences  REAL    NOT NULL DEFAULT 3,  -- 제명되는 무단결석 누적 횟수(기본: 3)
  CHECK (end_date IS NULL OR start_date <= end_date)
);
CREATE UNIQUE INDEX idx_score_rules_single_active ON score_rules (status) WHERE status = 'ACTIVE';



-- ─────────────────────────── 운영진 계정·권한 ───────────────────────────
-- 운영진(관리자) 계정과 스터디장·ADV 팀장의 HOST 계정(role = 'HOST', team_name = '그룹리더').
-- 계정 주인은 모두 회원(users)이다. 회원 한 명에 계정은 하나라서, 운영진이 팀장이면 HOST 계정을 따로 두지 않는다
-- (백엔드 HOST 계정·그룹 리더 설계문서 2026-11-06판 1.2·3.1). 계정은 user_id로 회원 한 명을 가리키고, 이름·기수·부문은 users에서 읽는다
-- (계정에 따로 저장하지 않아 동아리원 관리에서 고친 값이 그대로 반영된다).
-- 권한은 (role, team_name) 조합의 기본 권한 세트(코드) + 계정별 예외(admin_permission_override)
-- + 맡은 그룹에서 계산되는 권한(admin_group_leader)으로 정해진다. docs/spec/06-system.md §3.
CREATE TABLE admin (
  id         INTEGER PRIMARY KEY,
  user_id    TEXT    NOT NULL UNIQUE REFERENCES users (id) ON DELETE RESTRICT, -- 계정 주인(회원). 회원 한 명에 계정 하나, 계정이 있는 회원은 지울 수 없다
  username   TEXT    NOT NULL UNIQUE,                      -- 로그인 아이디. 운영진이면 반드시 계정이 있다(운영진 지정 때 함께 만든다)
  password   TEXT    NOT NULL,                             -- 임시 DB 전용 평문(실제 서버는 해시)
  role       TEXT    NOT NULL CHECK (role IN ('MASTER', 'SUPER', 'TEAM', 'HOST')),
  team_name  TEXT    NOT NULL,                             -- 운영진의 자리(대표진·서비스운영팀 등). 값은 백엔드 Admin.TeamName enum을 따르고 API가 검사한다
  is_team_lead INTEGER NOT NULL DEFAULT 0 CHECK (is_team_lead IN (0, 1)), -- 그 팀의 팀장인지. 대표진은 쓰지 않는다. 권한과는 관계없다
  created_by INTEGER REFERENCES admin (id) ON DELETE SET NULL,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

-- 계정별 권한 예외. 기본 권한 세트 대비 더한 것(GRANT)·뺀 것(REVOKE)만 저장한다.
-- 권한 하나에 행이 최대 하나라 같은 권한에 GRANT와 REVOKE가 함께 걸리지 않는다.
CREATE TABLE admin_permission_override (
  id         INTEGER PRIMARY KEY,
  admin_id   INTEGER NOT NULL REFERENCES admin (id) ON DELETE CASCADE,
  permission TEXT    NOT NULL,
  effect     TEXT    NOT NULL CHECK (effect IN ('GRANT', 'REVOKE')),
  granted_by INTEGER NOT NULL,
  created_at TEXT    NOT NULL,
  UNIQUE (admin_id, permission)
);

-- 계정 주인이 맡은 그룹(ADV 팀·스터디). 백엔드의 activity_group 자리를 teams가 대신한다.
-- 팀장이 계정을 가지고 있으면(운영진·HOST 모두) 팀장으로 지정되는 순간 이 행이 생겨 권한이 붙는다.
-- 백엔드는 이 표에 반기 등록 id·해임 시각(revoked_at)을 두어 이력을 남기지만, 임시 DB는 이력을 보여 주는 화면이 없어
-- 현재 팀장만 둔다. 팀장의 원본은 teams.leader_id다.
-- 맡은 그룹의 종류(ADV·STUDY)에 따라 출결 입력 권한(_OWN_GROUP_)이 매 요청 계산된다.
-- 행은 직접 넣지 않는다. 팀장(teams.leader_id)이 바뀌거나 팀장인 회원에게 계정이 생기면 아래 트리거가 맞춘다.
CREATE TABLE admin_group_leader (
  id       INTEGER PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admin (id) ON DELETE CASCADE,
  group_id TEXT    NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  UNIQUE (group_id)                                        -- 그룹당 리더 1명
);

-- 이번 반기 팀을 만들거나 팀장을 바꾸면 그 팀의 리더 계정을 새 팀장의 운영진 계정으로 바꾼다(계정이 없으면 비운다).
-- 지난 반기·다음 반기 팀은 맡은 그룹으로 붙이지 않는다(운영진 계정이 생길 때 붙이는 트리거와 같은 기준).
CREATE TRIGGER trg_admin_group_leader_on_team_insert
AFTER INSERT ON teams
WHEN NEW.group_type IN ('ADV', 'STUDY')
 AND NEW.semester_cohort = (SELECT id FROM activity_season WHERE status = 'ACTIVE')
BEGIN
  INSERT INTO admin_group_leader (admin_id, group_id)
  SELECT a.id, NEW.id FROM admin a WHERE a.user_id = NEW.leader_id;
END;

CREATE TRIGGER trg_admin_group_leader_on_leader_change
AFTER UPDATE OF leader_id ON teams
WHEN NEW.group_type IN ('ADV', 'STUDY') AND NEW.leader_id IS NOT OLD.leader_id
BEGIN
  DELETE FROM admin_group_leader WHERE group_id = NEW.id;
  INSERT INTO admin_group_leader (admin_id, group_id)
  SELECT a.id, NEW.id FROM admin a
   WHERE a.user_id = NEW.leader_id
     AND NEW.semester_cohort = (SELECT id FROM activity_season WHERE status = 'ACTIVE');
END;

-- 이번 반기 팀의 팀장인 회원에게 운영진 계정이 생기면 그 팀들을 맡은 그룹으로 붙인다.
CREATE TRIGGER trg_admin_group_leader_on_admin_insert
AFTER INSERT ON admin
BEGIN
  INSERT INTO admin_group_leader (admin_id, group_id)
  SELECT NEW.id, t.id FROM teams t
   WHERE t.leader_id = NEW.user_id
     AND t.group_type IN ('ADV', 'STUDY')
     AND t.semester_cohort = (SELECT id FROM activity_season WHERE status = 'ACTIVE');
END;

-- 현재 반기가 바뀌면 맡은 그룹을 새 현재 반기 기준으로 다시 만든다. 지난 반기 팀의 연결은 지우고,
-- 현재 반기가 되기 전에 미리 만든 팀(다음 반기 ADV 팀 등)도 이때 팀장의 운영진 계정에 붙인다.
CREATE TRIGGER trg_admin_group_leader_on_current_change
AFTER UPDATE OF status ON activity_season
WHEN NEW.status = 'ACTIVE' AND OLD.status <> 'ACTIVE'
BEGIN
  DELETE FROM admin_group_leader;
  INSERT INTO admin_group_leader (admin_id, group_id)
  SELECT a.id, t.id FROM teams t JOIN admin a ON a.user_id = t.leader_id
   WHERE t.group_type IN ('ADV', 'STUDY') AND t.semester_cohort = NEW.id;
END;

-- ─────────────────────────── 리크루팅 ───────────────────────────
-- 모집 공고·지원서 문항·사전 알림 신청. 테이블·열 이름은 백엔드 recruitment 도메인과 맞춘다.
-- 기수 중복, 문항 라벨·순서 번호 중복은 임시 API가 백엔드와 같은 오류 코드로 먼저 막는다(recruitmentRoutes.ts).

-- 모집 공고. 공고 상태(예정·진행·마감)는 열이 없고 접수 기간으로 계산한다.
CREATE TABLE recruitment (
  id           INTEGER PRIMARY KEY,
  term         INTEGER NOT NULL UNIQUE CHECK (term > 0), -- 모집 기수. 한 기수에 공고 하나
  start_date   TEXT    NOT NULL,                         -- 접수 시작 일시 'YYYY-MM-DDTHH:MM:SS'(한국 시각)
  end_date     TEXT    NOT NULL,                         -- 접수 마감 일시
  schedule     TEXT    NOT NULL DEFAULT '[]',            -- 전형 일정(JSON 배열). 항목 모양은 검사하지 않는다
  brochure_url TEXT,                                     -- 홍보 책자 PDF 주소
  CHECK (start_date < end_date)
);

-- 지원서 문항. TEXT는 limit_length, TABLE은 metadata만 채운다.
CREATE TABLE application_question (
  id             INTEGER PRIMARY KEY,
  recruitment_id INTEGER NOT NULL REFERENCES recruitment(id),
  label          TEXT    NOT NULL,                       -- 표기명(예: '공통1'). 같은 공고 안에서 겹칠 수 없다
  category       TEXT    NOT NULL CHECK (category IN ('COMMON', 'ANALYSIS', 'VISUALIZATION', 'ENGINEERING')),
  type           TEXT    NOT NULL CHECK (type IN ('TEXT', 'TABLE')),
  content        TEXT    NOT NULL,                       -- 지원자에게 보이는 질문
  description    TEXT,                                   -- 상세 설명
  limit_length   INTEGER CHECK (limit_length > 0),       -- 글자 수 제한(TEXT)
  metadata       TEXT,                                   -- 표 정의(TABLE, JSON): multiple·columns·rows
  order_num      INTEGER NOT NULL CHECK (order_num > 0), -- 같은 공고·같은 분류 안에서 겹칠 수 없다
  is_required    INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0, 1)),
  UNIQUE (recruitment_id, label),
  UNIQUE (recruitment_id, category, order_num)
);

-- 지원자와 답변. 공고·문항을 지울 수 있는지 판정하는 데 필요한 열만 둔다(평가 화면이 붙을 때 넓힌다).
CREATE TABLE applicant (
  id             INTEGER PRIMARY KEY,
  recruitment_id INTEGER NOT NULL REFERENCES recruitment(id)
);
CREATE TABLE applicant_answer (
  id           INTEGER PRIMARY KEY,
  applicant_id INTEGER NOT NULL REFERENCES applicant(id),
  question_id  INTEGER NOT NULL REFERENCES application_question(id)
);

-- 사전 알림 신청. 공개 사이트 신청 폼으로만 들어오고, 보관하는 값은 이메일과 신청 시각뿐이다.
CREATE TABLE subscription (
  id         INTEGER PRIMARY KEY,
  email      TEXT NOT NULL,
  created_at TEXT NOT NULL                               -- 'YYYY-MM-DDTHH:MM:SS'
);

-- ─────────────────────────── 아카이빙 ───────────────────────────
-- 프로젝트·기술블로그·활동사진. 열 이름은 백엔드 archive 테이블(Archive 엔티티)과 맞춘다.
-- 백엔드는 이미지를 S3에 올리고 그 주소를 image_url에 둔다. 임시 API는 올린 이미지의 data URL이나 public/ 아래 상대 경로를 둔다.
-- 활동 반기(half)는 백엔드도 열이 없고 이미지 저장 위치(activities/{기수}기/{반기}/...)에만 들어간다.
CREATE TABLE archive (
  id           INTEGER PRIMARY KEY,
  category     TEXT    NOT NULL CHECK (category IN ('PROJECT', 'BLOG', 'ACTIVITY')),
  term         INTEGER NOT NULL CHECK (term >= 0),       -- 기수. 0은 7기 이전
  title        TEXT    NOT NULL,
  team_name    TEXT,
  track        TEXT    NOT NULL CHECK (track IN ('ALL', 'ANALYSIS', 'ENGINEERING', 'VISUALIZATION')),
  image_url    TEXT    NOT NULL,
  links        TEXT    NOT NULL,                         -- { 키: 주소 } JSON 객체
  content_date TEXT                                      -- 'YYYY-MM-DD'
);

-- ─────────────────────────── 커리큘럼 ───────────────────────────
-- 부문마다 하나(백엔드 Curriculum 엔티티, UNIQUE(track)). 주차 목록은 JSON 배열로 통째 저장하고, 고치면 전체를 덮어쓴다.
CREATE TABLE curriculum (
  id               INTEGER PRIMARY KEY,
  track            TEXT    NOT NULL UNIQUE CHECK (track IN ('ANALYSIS', 'ENGINEERING', 'VISUALIZATION')),
  curriculum_steps TEXT    NOT NULL                    -- [{ "step": 1, "title": "...", "desc": "..." }]
);

-- ─────────────────────────── FAQ ───────────────────────────
-- 백엔드 Faq 엔티티. 카테고리 안에서 order_num이 겹치면 안 된다(UNIQUE(category, order_num), 겹치면 409 DUPLICATE_ORDER_NUM).
-- 번호는 1부터 빈틈없이 매기지 않아도 된다. 공개 조회는 order_num 순으로 돌려준다.
CREATE TABLE faq (
  id        INTEGER PRIMARY KEY,
  category  TEXT    NOT NULL CHECK (category IN ('RECRUITMENT', 'ACTIVITY', 'ETC')),
  question  TEXT    NOT NULL,
  answer    TEXT    NOT NULL,
  order_num INTEGER NOT NULL CHECK (order_num >= 1),
  UNIQUE (category, order_num)
);

-- ─────────────────────────── 수료자 후기 ───────────────────────────
-- 백엔드 Review 엔티티. 공개 조회는 기수 내림차순이다(같은 기수 안의 순서는 백엔드가 정하지 않아 id 순으로 둔다).
-- 백엔드는 글자 수를 검사하지 않는다(이름 20자·내용 200자는 화면에서만 막는다).
CREATE TABLE review (
  id        INTEGER PRIMARY KEY,
  name      TEXT    NOT NULL,
  track     TEXT    NOT NULL CHECK (track IN ('ANALYSIS', 'VISUALIZATION', 'ENGINEERING')),
  term      INTEGER NOT NULL CHECK (term >= 1),
  content   TEXT    NOT NULL,
  image_url TEXT                                        -- 프로필 사진 주소(선택). 관리자 화면은 쓰지 않는다
);

-- ─────────────────────────── 보안 감사 로그 ───────────────────────────
-- 관리자의 쓰기 작업 하나가 한 줄이다(docs/spec/04-evaluation.md §4.5 공용 감사 테이블, SYS-LOG가 조회).
-- 대상이 지워져도 기록은 남아야 하므로 외래 키를 걸지 않는다. detail에는 식별자와 바꾼 항목 이름만 담고,
-- 사람의 이름·연락처는 담지 않는다(대상 이름은 조회할 때 users·admin에서 찾는다).
CREATE TABLE audit_log (
  id             INTEGER PRIMARY KEY,
  occurred_at    TEXT    NOT NULL,                 -- 'YYYY-MM-DD HH:MM:SS'
  actor_admin_id INTEGER,                          -- 수행자 운영진 계정 id(admin.id). 계정이 지워져도 남는다. HOST가 했으면 NULL
  actor_user_id  TEXT,                             -- 수행자 회원 id(users.id). 계정이 지워져도 이름·기수·부문을 찾는다
  actor_role     TEXT CHECK (actor_role IN ('MASTER', 'SUPER', 'TEAM', 'HOST')), -- 기록할 때의 수행자 등급
  action         TEXT    NOT NULL,                 -- 액션 유형(src/entities/audit-log/model/types.ts의 AUDIT_ACTIONS)
  target_type    TEXT    NOT NULL,                 -- 대상 종류: ADMIN·USER·HOST·TEAM·EVENT·SCORE_RULE·SEMESTER·CONTENT·RECRUITMENT·APPLICATION
  target_ids     TEXT    NOT NULL DEFAULT '[]',    -- 대상 id 목록(JSON 배열)
  api_method     TEXT,                             -- 호출한 API의 메서드(POST·PUT·PATCH·DELETE). API 연결 전 예시 기록은 NULL
  api_path       TEXT,                             -- 호출한 API의 경로(예: /api/v1/club-members/u_28_01)
  detail         TEXT,                             -- 부가 정보(JSON). 보낸 값(request, 개인정보 값은 가림)·바뀌기 전후(changes)·이름(label)
  ip             TEXT
);
CREATE INDEX idx_audit_log_occurred ON audit_log (occurred_at);
CREATE INDEX idx_audit_log_actor ON audit_log (actor_admin_id);

-- 백엔드 스터디 출결 ERD. 기존 출결 화면을 연결하는 동안 종전 테이블과 함께 둔다.
CREATE TABLE activity_group (
  id INTEGER PRIMARY KEY,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season(id),
  season_period_id INTEGER,
  period_key INTEGER GENERATED ALWAYS AS (coalesce(season_period_id, 0)) STORED,
  group_type TEXT NOT NULL CHECK (group_type IN ('ADV_TEAM', 'STUDY')),
  study_kind TEXT CHECK (study_kind IN ('MENMEN', 'GENERAL')),
  name TEXT NOT NULL,
  track TEXT REFERENCES tracks(code),
  planned_sessions INTEGER DEFAULT 7,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  deleted_at TEXT,
  live_name TEXT GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN name END) STORED,
  FOREIGN KEY (season_period_id, activity_season_id) REFERENCES season_period(id, activity_season_id),
  UNIQUE (id, activity_season_id),
  UNIQUE (activity_season_id, group_type, period_key, live_name),
  CHECK (
    (group_type = 'ADV_TEAM' AND season_period_id IS NULL AND study_kind IS NULL AND track IS NOT NULL) OR
    (group_type = 'STUDY' AND season_period_id IS NOT NULL AND study_kind IS NOT NULL
      AND planned_sessions IS NOT NULL AND planned_sessions > 0
      AND ((study_kind = 'MENMEN' AND track IS NOT NULL) OR (study_kind = 'GENERAL' AND track IS NULL)))
  )
);

CREATE TABLE study_legacy_group (
  legacy_team_id TEXT PRIMARY KEY REFERENCES teams(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL UNIQUE REFERENCES activity_group(id)
);

CREATE TABLE group_membership (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES activity_group(id),
  enrollment_id INTEGER NOT NULL REFERENCES member_enrollment(id),
  UNIQUE (group_id, enrollment_id)
);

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
      WHEN 'ADV' THEN 'ADV:' || week_id || ':' || group_id
      WHEN 'STUDY' THEN 'STUDY:' || study_round_id || ':' || study_row
      WHEN 'EVENT' THEN 'EVENT:' || event_id || ':' || event_column_id
    END
  ) STORED NOT NULL UNIQUE,
  CHECK (
    (activity_type = 'BASE' AND week_id IS NOT NULL AND track IS NOT NULL) OR
    (activity_type = 'ADV' AND week_id IS NOT NULL AND group_id IS NOT NULL) OR
    (activity_type = 'STUDY' AND study_round_id IS NOT NULL AND study_row IS NOT NULL) OR
    (activity_type = 'EVENT' AND event_id IS NOT NULL AND event_column_id IS NOT NULL)
  )
);
CREATE INDEX idx_attendance_session_season_type ON attendance_session(activity_season_id, activity_type);
-- 스터디 회차로 세션을 찾는 조인(studyStorage.ts 출결 옮기기)이 표 전체를 훑지 않게 한다. 없으면 첫 로딩이 1초 넘게 걸린다.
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
    submitted_by_snapshot = (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN users u ON u.id = a.user_id WHERE a.id = NEW.submitted_by),
    reviewed_by_snapshot = (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN users u ON u.id = a.user_id WHERE a.id = NEW.reviewed_by)
  WHERE id = NEW.id;
END;

CREATE TRIGGER trg_submission_actor_on_update
AFTER UPDATE OF submitted_by, submitted_at, reviewed_by ON attendance_submission
BEGIN
  UPDATE attendance_submission SET
    submitted_by_snapshot = CASE WHEN NEW.submitted_by IS NOT NULL AND (NEW.submitted_by IS NOT OLD.submitted_by OR NEW.submitted_at IS NOT OLD.submitted_at)
      THEN (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN users u ON u.id = a.user_id WHERE a.id = NEW.submitted_by) ELSE submitted_by_snapshot END,
    reviewed_by_snapshot = CASE WHEN NEW.reviewed_by IS NOT OLD.reviewed_by AND NEW.reviewed_by IS NOT NULL
      THEN (SELECT json_object('admin_id', a.id, 'name', u.name) FROM admin a JOIN users u ON u.id = a.user_id WHERE a.id = NEW.reviewed_by) ELSE reviewed_by_snapshot END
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
  status TEXT CHECK (status IN ('PRESENT', 'EXCUSED_ABSENCE', 'REMOTE', 'ABSENT_STUDY')),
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

CREATE TABLE score_snapshot (
  id INTEGER PRIMARY KEY,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season(id),
  enrollment_id INTEGER NOT NULL REFERENCES member_enrollment(id),
  kind TEXT NOT NULL CHECK (kind IN ('SESSION', 'EVENT', 'STUDY')),
  unit TEXT NOT NULL CHECK (unit IN ('SEASON', 'VACATION', 'SEMESTER')),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  calc_version INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (activity_season_id, enrollment_id, kind, unit)
);
