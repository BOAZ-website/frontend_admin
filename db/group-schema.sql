-- 임시 DB 스키마: 출결 그룹(백엔드 ERD의 activity_group, group_membership). ADV 팀과 스터디가 들어 있다.
-- 그룹장(admin_group_leader)은 admin-schema.sql에 둔다. BASE는 그룹이 없고 반기 명단(member_enrollment)으로 정해진다.

-- 활동 그룹. 지울 때는 행을 남기고 deleted_at을 채운다.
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
