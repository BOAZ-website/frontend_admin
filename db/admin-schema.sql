-- 임시 DB 스키마: 운영진 계정과 권한.
-- 그룹장(admin_group_leader)과 그룹 뷰는 activity_group과 teams를 읽으므로 group-schema.sql 다음에 읽는다.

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

-- 스터디 그룹장(백엔드 ERD). 그룹장을 바꾸거나 그룹을 지우면 행을 지우지 않고 revoked_at을 채워 이력을 남긴다.
-- 계정(admin)은 저장하지 않는다. 맡은 그룹은 그룹장 회원과 계정 주인(admin.member_id)이 같은지로 매 요청 계산한다.
-- shortcut: ADV 팀장은 teams.leader_id에 있다. ADV 그룹을 activity_group으로 옮길 때(#372) 이 표로 옮긴다.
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

-- ADV 팀, BASE 트랙(teams)과 지우지 않은 스터디(activity_group)를 한 모양으로 읽는 뷰. 스터디 id는 activity_group.id를 글자로 바꾼 값이다.
-- shortcut: 두 표를 함께 읽는 조회(그룹 계정, 명단, 점수표)가 쓴다. ADV, BASE도 activity_group으로 옮기면(#372) 지운다.
CREATE VIEW all_groups AS
  SELECT rowid AS sort_no, id, group_type, semester_cohort, cohort, track, team_name, study_name, leader_id, schedule,
         period, kind, description, NULL AS planned_sessions, version, created_at
    FROM teams
  UNION ALL
  SELECT 1000000 + g.id, CAST(g.id AS TEXT), 'STUDY', g.activity_season_id, g.activity_season_id, COALESCE(g.track, ''), g.name,
         -- 멘멘 조 이름의 부문('분석 A조')은 명단과 그룹 계정 화면에서 빼고 'A조'만 보인다.
         CASE WHEN g.study_kind = 'MENMEN' AND g.name GLOB '* [A-Z]조' THEN substr(g.name, -2) ELSE g.name END,
         e.member_id, '미정', CASE p.period_type WHEN 'VACATION' THEN '방학' ELSE '학기' END,
         CASE g.study_kind WHEN 'MENMEN' THEN 'MENTORING' ELSE 'GENERAL' END, '', g.planned_sessions, g.version, p.start_date
    FROM activity_group g
    JOIN season_period p ON p.id = g.season_period_id
    LEFT JOIN admin_group_leader l ON l.current_group_id = g.id
    LEFT JOIN member_enrollment e ON e.id = l.enrollment_id
   WHERE g.group_type = 'STUDY' AND g.deleted_at IS NULL;

-- 위 그룹의 구성원. 반기 등록을 취소한 스터디 구성원은 뺀다.
-- shortcut: 기본 시드의 스터디 구성원(1~35번)은 BASE 출결의 병행 판정(isConcurrentBaseMember)이 찾지 못하는 id로 둔다.
-- 지금 화면의 병행 표시를 그대로 두려는 것이고, 표시를 바로잡기로 정하면 이 CASE를 지운다.
CREATE VIEW all_group_members AS
  SELECT id, team_id, member_id, user_id, sort_order FROM team_members
  UNION ALL
  SELECT CASE WHEN m.id <= 35 THEN 'm' || m.id ELSE m.group_id || '_' || e.member_id END,
         CAST(m.group_id AS TEXT), NULL, e.member_id, m.id
    FROM group_membership m JOIN member_enrollment e ON e.id = m.enrollment_id AND e.deleted_at IS NULL;
