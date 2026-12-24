-- 임시 DB 스키마: 운영진 계정과 권한.
-- 맡은 그룹(admin_group_leader)과 그 트리거는 teams를 읽으므로 group-schema.sql 다음에 읽는다.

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
  SELECT a.id, NEW.id FROM admin a WHERE a.member_id = NEW.leader_id;
END;

CREATE TRIGGER trg_admin_group_leader_on_leader_change
AFTER UPDATE OF leader_id ON teams
WHEN NEW.group_type IN ('ADV', 'STUDY') AND NEW.leader_id IS NOT OLD.leader_id
BEGIN
  DELETE FROM admin_group_leader WHERE group_id = NEW.id;
  INSERT INTO admin_group_leader (admin_id, group_id)
  SELECT a.id, NEW.id FROM admin a
   WHERE a.member_id = NEW.leader_id
     AND NEW.semester_cohort = (SELECT id FROM activity_season WHERE status = 'ACTIVE');
END;

-- 이번 반기 팀의 팀장인 회원에게 운영진 계정이 생기면 그 팀들을 맡은 그룹으로 붙인다.
CREATE TRIGGER trg_admin_group_leader_on_admin_insert
AFTER INSERT ON admin
BEGIN
  INSERT INTO admin_group_leader (admin_id, group_id)
  SELECT NEW.id, t.id FROM teams t
   WHERE t.leader_id = NEW.member_id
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
  SELECT a.id, t.id FROM teams t JOIN admin a ON a.member_id = t.leader_id
   WHERE t.group_type IN ('ADV', 'STUDY') AND t.semester_cohort = NEW.id;
END;
