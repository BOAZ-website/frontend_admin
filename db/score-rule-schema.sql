-- 임시 DB 스키마: 점수 규칙 버전과 점수 스냅샷.
-- 점수 스냅샷(score_snapshot)은 반기 등록(member_enrollment)을 가리켜 member-schema.sql 다음에 읽는다.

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
