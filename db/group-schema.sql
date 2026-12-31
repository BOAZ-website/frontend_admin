-- 임시 DB 스키마: 출결 그룹. ADV 팀과 BASE 트랙은 옛 팀 표(teams, team_members), 스터디는 백엔드 ERD의 그룹 표(activity_group, group_membership)에만 있다.
-- 두 쪽을 함께 읽는 뷰(all_groups, all_group_members)는 그룹장 표가 있는 admin-schema.sql에 둔다.

-- ADV 팀과 BASE 트랙(기수마다 분석, 시각화, 엔지니어링 1개씩, team_name = 트랙 이름). 스터디는 activity_group에 있다.
-- 모든 팀은 활동 기수(cohort)와 부문(track)을 하나씩 가진다. 지난 기수의 팀·출결은 그대로 남아 아카이브 조회에 쓰인다.
-- 이름은 같은 기수·부문 안에서만 겹칠 수 없고,
-- 다른 부문이라면 같은 이름을 쓸 수 있다.
-- 화면과 출결 기록은 이름이 아니라 팀 id로 팀을 가리킨다.
CREATE TABLE teams (
  id          TEXT PRIMARY KEY,
  group_type  TEXT NOT NULL CHECK (group_type IN ('ADV', 'BASE')),
  semester_cohort INTEGER NOT NULL DEFAULT 27 REFERENCES activity_season (id), -- 이 팀 데이터가 속한 반기
  cohort      INTEGER NOT NULL DEFAULT 27 CHECK (cohort > 0),   -- 활동 기수. 회원의 기수(member.term)와는 별개다
  track       TEXT NOT NULL REFERENCES tracks (code),       -- 부문
  team_name   TEXT NOT NULL,                                -- 부문 안에서만 유일
  study_name  TEXT NOT NULL,
  leader_id   INTEGER REFERENCES member (id),               -- 팀장
  schedule    TEXT NOT NULL DEFAULT '미정',
  period      TEXT NOT NULL CHECK (period IN ('방학', '학기')),
  kind        TEXT NOT NULL DEFAULT 'GENERAL' CHECK (kind = 'GENERAL'),
  description TEXT NOT NULL DEFAULT '',
  version     INTEGER NOT NULL DEFAULT 0,                   -- 동시 수정 검사(백엔드 activity_group.version). 그룹 API(ATT-27~32)가 바꿀 때마다 1 올린다
  created_at  TEXT NOT NULL,
  UNIQUE (cohort, track, team_name)                         -- 기존 기수 키 중복 방지
);

-- 팀 소속. 한 사람이 여러 팀에 들어갈 수 있다.
CREATE TABLE team_members (
  id         TEXT PRIMARY KEY,                              -- 출결 기록이 가리키는 멤버 ID
  team_id    TEXT    NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  member_id  TEXT REFERENCES member_history (id),            -- 팀에 넣을 때의 기수·부문
  user_id    INTEGER REFERENCES member (id),                -- 회원
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (team_id, user_id)
);

CREATE INDEX idx_team_members_team ON team_members (team_id);

-- 기존 조회 코드와의 호환용 뷰. 반기는 모든 팀이 명시적인 외래 키로 직접 가진다.
CREATE VIEW team_semesters AS
  SELECT id AS team_id, semester_cohort FROM teams;

-- 백엔드 ERD의 활동 그룹. 지금은 스터디만 들어 있다.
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
  track_key TEXT GENERATED ALWAYS AS (coalesce(track, '')) STORED,
  FOREIGN KEY (season_period_id, activity_season_id) REFERENCES season_period(id, activity_season_id),
  UNIQUE (id, activity_season_id),
  UNIQUE (activity_season_id, group_type, period_key, track_key, live_name),
  CHECK (
    (group_type = 'ADV_TEAM' AND season_period_id IS NULL AND study_kind IS NULL AND track IS NOT NULL) OR
    (group_type = 'STUDY' AND season_period_id IS NOT NULL AND study_kind IS NOT NULL
      AND planned_sessions IS NOT NULL AND planned_sessions > 0
      AND ((study_kind = 'MENMEN' AND track IS NOT NULL) OR (study_kind = 'GENERAL' AND track IS NULL)))
  )
);

CREATE TABLE group_membership (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES activity_group(id),
  enrollment_id INTEGER NOT NULL REFERENCES member_enrollment(id),
  UNIQUE (group_id, enrollment_id)
);
