-- 임시 DB 스키마: 회원(동아리원, 반기 등록, 기수별 활동 명단).

-- 동아리원. 스터디원·ADV 팀원·스터디장 후보는 모두 이 테이블의 사람을 가리킨다.
CREATE TABLE users (
  id          INTEGER PRIMARY KEY,                          -- 백엔드처럼 자동 증가 정수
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
  member_id          INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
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
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  term       INTEGER NOT NULL CHECK (term > 0),
  track      TEXT NOT NULL REFERENCES tracks (code),
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, term, track)
);
