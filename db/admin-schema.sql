-- 임시 DB 스키마: 운영진 계정과 권한.
-- 그룹장(admin_group_leader)이 activity_group을 가리키므로 group-schema.sql 다음에 읽는다.

-- ─────────────────────────── 운영진 계정·권한 ───────────────────────────
-- 운영진(관리자) 계정과 스터디장·ADV 팀장의 HOST 계정(role = 'HOST', team_name = '그룹리더').
-- 계정 주인은 모두 회원(member)이다. 회원 한 명에 계정은 하나라서, 운영진이 팀장이면 HOST 계정을 따로 두지 않는다
-- (백엔드 HOST 계정·그룹 리더 설계문서 2026-11-06판 1.2·3.1). 계정은 member_id로 회원 한 명을 가리키고, 이름·기수·부문은 member에서 읽는다
-- (계정에 따로 저장하지 않아 동아리원 관리에서 고친 값이 그대로 반영된다).
-- 권한은 (role, team_name) 조합의 기본 권한 세트(코드) + 계정별 예외(admin_permission_override)
-- + 맡은 그룹에서 계산되는 권한(admin_group_leader)으로 정해진다. docs/spec/06-system.md §3.
CREATE TABLE admin (
  id         INTEGER PRIMARY KEY,
  member_id  INTEGER NOT NULL UNIQUE REFERENCES member (id) ON DELETE RESTRICT, -- 계정 주인(회원). 회원 한 명에 계정 하나, 계정이 있는 회원은 지울 수 없다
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

-- 그룹장(백엔드 ERD). ADV 팀장과 스터디장이 반기 등록(enrollment_id)과 반기를 가리킨다. 그룹장을 바꾸거나 그룹을 지우면 행을 지우지 않고 revoked_at을 채워 이력을 남긴다.
-- 계정(admin)은 저장하지 않는다. 맡은 그룹은 그룹장 회원과 계정 주인(admin.member_id)이 같은지로 매 요청 계산한다.
CREATE TABLE admin_group_leader (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL,
  enrollment_id INTEGER NOT NULL,
  activity_season_id INTEGER NOT NULL,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at TEXT,                                         -- NULL이면 현재 그룹장
  current_group_id INTEGER GENERATED ALWAYS AS (CASE WHEN revoked_at IS NULL THEN group_id END) STORED UNIQUE, -- 그룹당 현재 그룹장 1명
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (group_id, activity_season_id) REFERENCES activity_group(id, activity_season_id),
  FOREIGN KEY (enrollment_id, activity_season_id) REFERENCES member_enrollment(id, activity_season_id)
);
CREATE INDEX idx_admin_group_leader_enrollment ON admin_group_leader(enrollment_id);
