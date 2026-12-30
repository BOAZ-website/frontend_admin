-- ─────────────────────────── 리크루팅 ───────────────────────────
-- 모집 공고, 지원서 문항, 지원서와 서류 평가, 사전 알림 신청. 테이블·열 이름은 백엔드 recruitment 도메인과 맞춘다.
-- 기수 중복, 문항 라벨·순서 번호 중복은 임시 API가 백엔드와 같은 오류 코드로 먼저 막는다(recruitmentRoutes.ts).
-- 문항 라벨과 순서 번호에는 백엔드 표처럼 UNIQUE 제약이 없다.

-- 모집 공고. 공고 상태(예정·진행·마감)는 열이 없고 접수 기간으로 계산한다.
CREATE TABLE recruitment (
  id           INTEGER PRIMARY KEY,
  term         INTEGER NOT NULL UNIQUE CHECK (term > 0), -- 모집 기수. 한 기수에 공고 하나
  start_date   TEXT    NOT NULL,                         -- 접수 시작 일시 'YYYY-MM-DDTHH:MM:SS'(한국 시각)
  end_date     TEXT    NOT NULL,                         -- 접수 마감 일시
  schedule     TEXT    NOT NULL,                         -- 전형 일정(JSON 배열). 항목 모양은 검사하지 않는다
  brochure_url TEXT,                                     -- 홍보 책자 PDF 주소
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  CHECK (start_date < end_date)
);

-- 지원서 문항. TEXT는 limit_length, TABLE은 metadata만 채운다.
CREATE TABLE application_question (
  id             INTEGER PRIMARY KEY,
  recruitment_id INTEGER NOT NULL REFERENCES recruitment(id),
  label          TEXT    NOT NULL,                       -- 표기명(예: '공통1'). 같은 공고 안에서 겹치지 않게 임시 API가 검사한다(UNIQUE 없음)
  category       TEXT    NOT NULL CHECK (category IN ('COMMON', 'ANALYSIS', 'VISUALIZATION', 'ENGINEERING')),
  type           TEXT    NOT NULL CHECK (type IN ('TEXT', 'TABLE')),
  content        TEXT    NOT NULL,                       -- 지원자에게 보이는 질문
  description    TEXT,                                   -- 상세 설명
  limit_length   INTEGER CHECK (limit_length > 0),       -- 글자 수 제한(TEXT)
  metadata       TEXT,                                   -- 표 정의(TABLE, JSON): multiple·columns·rows
  order_num      INTEGER NOT NULL CHECK (order_num > 0), -- 같은 공고·같은 분류 안에서 겹치지 않게 임시 API가 검사한다(UNIQUE 없음)
  is_required    INTEGER NOT NULL CHECK (is_required IN (0, 1)),
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- 지원서. 임시저장(DRAFT)도 한 줄이고, 한 사람은 한 공고에 한 번만 지원한다.
CREATE TABLE applicants (
  id                 INTEGER PRIMARY KEY,
  recruitment_id     INTEGER NOT NULL REFERENCES recruitment(id),
  user_id            INTEGER NOT NULL REFERENCES users(id), -- 지원한 소셜 로그인 계정. 부원으로 등록하면 member.source_user_id가 이 계정을 가리킨다
  status             TEXT    NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED')),
  track              TEXT    NOT NULL REFERENCES tracks (code),
  name               TEXT    NOT NULL,
  email              TEXT    NOT NULL,
  phone              TEXT    NOT NULL,
  university         TEXT    NOT NULL,
  major              TEXT,
  minor_double_major TEXT    NOT NULL DEFAULT '[]',       -- JSON 배열
  last_semester      INTEGER,
  -- 화면이 쓰는 네 값. 백엔드는 COMPLETED_OR_EXEMPT, NOT_COMPLETED 두 값이라 실제 API 연동 때 맞춘다.
  military_status    TEXT    CHECK (military_status IN ('COMPLETED', 'EXEMPTED', 'UNFULFILLED', 'NOT_APPLICABLE')),
  birth_date         TEXT,
  graduation_date    TEXT,                                -- 'YYYY-MM'
  grad_school_plan   INTEGER NOT NULL DEFAULT 0 CHECK (grad_school_plan IN (0, 1)),
  final_decision     TEXT    NOT NULL DEFAULT 'PENDING' CHECK (final_decision IN ('PASS', 'FAIL', 'HOLD', 'PENDING')),
  submitted_at       TEXT,                                -- 'YYYY-MM-DDTHH:MM:SS'. 임시저장이면 NULL
  created_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, recruitment_id)
);

-- 문항별 답변. TEXT 문항은 answer_text, TABLE 문항은 answer_json만 채운다. 답하지 않은 문항은 줄이 없다.
CREATE TABLE applicant_answer (
  id           INTEGER PRIMARY KEY,
  applicant_id INTEGER NOT NULL REFERENCES applicants(id),
  question_id  INTEGER NOT NULL REFERENCES application_question(id),
  answer_text  TEXT,
  answer_json  TEXT,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- 운영진 한 명이 지원서 하나에 남긴 서류 평가.
CREATE TABLE applicant_eval (
  id                 INTEGER PRIMARY KEY,
  applicant_id       INTEGER NOT NULL REFERENCES applicants(id),
  -- 임시 API는 계정을 지울 때 행을 지우므로 평가도 함께 지운다(막으면 평가한 운영진 계정을 지울 수 없다).
  -- 백엔드는 계정에 삭제 표시만 하고 평가를 남긴다(ACC-06). 이 CASCADE를 백엔드에 옮기지 않는다.
  admin_id           INTEGER NOT NULL REFERENCES admin(id) ON DELETE CASCADE,
  decision           TEXT    NOT NULL CHECK (decision IN ('PASS', 'FAIL', 'HOLD', 'PENDING')),
  score              INTEGER CHECK (score BETWEEN 1 AND 10),
  memo               TEXT,
  interview_question TEXT,
  created_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (applicant_id, admin_id)
);

-- 사전 알림 신청. 공개 사이트 신청 폼으로만 들어오고, 보관하는 값은 이메일과 신청 시각뿐이다.
CREATE TABLE subscription (
  id         INTEGER PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,                              -- 'YYYY-MM-DDTHH:MM:SS'
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
