-- 임시 DB 스키마: 회원(소셜 로그인 계정, 동아리원, 반기 등록, 기수·부문 이력).

-- 소셜 로그인 계정(백엔드 users). 이름부터 term까지의 개인정보는 동아리원으로 승격할 때 채운다. 관리자 콘솔 로그인 계정은 admin이다.
CREATE TABLE users (
  id          INTEGER PRIMARY KEY,
  provider    TEXT NOT NULL CHECK (provider IN ('kakao', 'google', 'naver')),
  provider_id TEXT NOT NULL,                                -- 제공자가 준 사용자 고유 ID
  nickname    TEXT,
  member_type TEXT NOT NULL CHECK (member_type IN ('OUTSIDER', 'MEMBER')),
  name        TEXT,
  email       TEXT,
  phone       TEXT,
  university  TEXT,
  major       TEXT,
  minor_double_major TEXT,                                  -- JSON 배열
  last_semester INTEGER,
  military_status TEXT CHECK (military_status IN ('COMPLETED_OR_EXEMPT', 'NOT_COMPLETED')),
  birth_date  TEXT CHECK (birth_date IS NULL OR birth_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  graduation_date TEXT CHECK (graduation_date IS NULL OR graduation_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  grad_school_plan INTEGER CHECK (grad_school_plan IN (0, 1)),
  track       TEXT REFERENCES tracks (code),
  term        INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (provider, provider_id)
);

-- 동아리원(백엔드 member). 소셜 로그인 여부와 관계없이 관리하는 명단이고, 이름·기수·부문의 기준이다.
-- 스터디원·ADV 팀원·스터디장 후보·운영진 계정 주인은 모두 이 표의 사람을 가리킨다. API의 member_id, userId가 이 표의 id다.
CREATE TABLE member (
  id          INTEGER PRIMARY KEY,                          -- 백엔드처럼 자동 증가 정수
  term        INTEGER NOT NULL,                             -- 입부 기수 (예: 26)
  track       TEXT    NOT NULL REFERENCES tracks (code),    -- 부문
  name        TEXT    NOT NULL,
  -- 동명이인 구분값: 같은 기수·부문·이름의 회원이 있을 때만 출생연도 끝 두 자리를 붙인다.
  name_suffix TEXT CHECK (name_suffix IS NULL OR name_suffix GLOB '[0-9][0-9]'),
  -- 백엔드는 연락처·학교·전공이 없으면 NULL이다. 임시 DB는 ''로 두고 회원 API가 null로 바꿔 준다.
  phone       TEXT    NOT NULL DEFAULT '',
  email       TEXT    NOT NULL DEFAULT '',
  birth_date  TEXT CHECK (birth_date IS NULL OR birth_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), -- 생년월일
  university  TEXT    NOT NULL DEFAULT '',                  -- 대학교
  major       TEXT    NOT NULL DEFAULT '',                  -- 전공
  source_user_id INTEGER UNIQUE,                            -- 승격 원본 계정(users.id). 백엔드처럼 외래 키가 없다. 27기까지와 직접 등록한 회원은 NULL
  -- 활동 상태(ACTIVE 활동기수, COMPLETED 수료, NOT_COMPLETED 미수료, WITHDRAWN 탈동, EXPELLED 제명). 백엔드에는 기본값이 없다.
  status      TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'NOT_COMPLETED', 'WITHDRAWN', 'EXPELLED')),
  version     INTEGER NOT NULL DEFAULT 0,                   -- 회원 수정(MEM-03)의 낙관적 잠금
  -- 아래 두 열은 백엔드 member에 없다. 회원 목록 응답(GET /api/v1/users)과 운영진 표시가 쓴다.
  affiliation TEXT    NOT NULL DEFAULT '',                  -- 학교·회사 등 소속
  club_role   TEXT NOT NULL DEFAULT 'MEMBER' CHECK (club_role IN ('MEMBER', 'OPERATOR')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at  TEXT                                      -- 잘못 등록해 지운 회원(soft delete). 값이 있으면 목록에서 뺀다
);
-- 같은 기수·부문·이름의 회원은 name_suffix로 구분한다(백엔드 erd/member.md). 이름·기수 UNIQUE는 두지 않는다.
CREATE INDEX idx_member_identity ON member (term, track, name) WHERE deleted_at IS NULL;

-- 반기 등록(백엔드 member_enrollment): 출결·점수 시스템이 쓰는 반기별 명단. member는 반기와 무관한 전체 명단이고,
-- 등록이 살아 있는(deleted_at IS NULL) 사람만 해당 반기의 팀원·팀장 후보로 조회된다. 새 반기는 빈 명단으로 시작한다.
CREATE TABLE member_enrollment (
  id                 INTEGER PRIMARY KEY,
  -- 이름·기수·부문은 복사하지 않고 member에서 읽는다.
  member_id          INTEGER NOT NULL REFERENCES member (id) ON DELETE RESTRICT,
  activity_season_id INTEGER NOT NULL REFERENCES activity_season (id) ON DELETE CASCADE,
  -- 이번 반기 구분. 등록할 때 회원 기수로 정한다(반기의 BASE 기수 BASE, ADV 기수 ADV, 그 밖 수료 기수 COMPLETED).
  season_role        TEXT    NOT NULL CHECK (season_role IN ('BASE', 'ADV', 'COMPLETED')),
  menmen_joined      INTEGER NOT NULL DEFAULT 1 CHECK (menmen_joined IN (0, 1)),
  parallel_track     TEXT    REFERENCES tracks (code),     -- 이번 반기 병행 부문. 없으면 NULL
  -- 병행 포기(백엔드 ATT-21). 세 값은 모두 있거나 모두 없다. 포기해도 parallel_track은 지우지 않는다.
  parallel_quit_on     TEXT,                               -- 포기일(YYYY-MM-DD)
  parallel_quit_type   TEXT CHECK (parallel_quit_type IN ('GIVE_UP', 'FORCE_MAJEURE')), -- 포기(감점), 불가항력(감점 없음)
  parallel_quit_reason TEXT,
  note               TEXT,
  version            INTEGER NOT NULL DEFAULT 0,
  deleted_at         TEXT,                                 -- 등록 취소(명단에서 뺌). 다시 넣으면 비운다
  UNIQUE (activity_season_id, member_id),
  UNIQUE (id, activity_season_id),
  CHECK ((parallel_quit_on IS NULL) = (parallel_quit_type IS NULL)
     AND (parallel_quit_on IS NULL) = (parallel_quit_reason IS NULL)),
  CHECK (parallel_quit_on IS NULL OR parallel_track IS NOT NULL)
);
CREATE INDEX idx_member_enrollment_member ON member_enrollment (member_id);
CREATE INDEX idx_member_enrollment_role ON member_enrollment (activity_season_id, season_role);

-- 회원의 기수·부문 이력. 팀에 넣을 때의 기수·부문을 회원이 바뀐 뒤에도 보여 주려고 둔다(team_members.member_id가 가리킨다).
-- 백엔드에는 대응하는 표가 없다. 동아리원 명단(member)과 헷갈리지 않게 이름에 history를 붙인다.
CREATE TABLE member_history (
  id         TEXT PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES member (id) ON DELETE CASCADE,
  term       INTEGER NOT NULL CHECK (term > 0),
  track      TEXT NOT NULL REFERENCES tracks (code),
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (member_id, term, track)
);
