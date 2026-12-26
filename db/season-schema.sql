-- 임시 DB 스키마: 반기(부문 코드, 활동 반기, 기간, 공통 주차, BASE 요일)와 옛 화면용 반기 뷰.
-- 백엔드가 붙기 전까지 db/의 SQL 파일이 앱의 "DB" 역할을 한다. 앱과 테스트는 src/shared/db/sqlFiles.ts의 순서로
-- 스키마 파일, 시드 파일을 실행한다. 테이블 구성은 확정 스펙이 아니라 현재 화면 구조에서 필요한 형태로 잡은 초안이다.
-- 부문 코드(tracks)는 회원과 팀도 가리키지만, 가장 먼저 읽는 이 파일에 둔다.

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
