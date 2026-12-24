-- ─────────────────────────── 보안 감사 로그 ───────────────────────────
-- 관리자의 쓰기 작업 하나가 한 줄이다(docs/spec/04-evaluation.md §4.5 공용 감사 테이블, SYS-LOG가 조회).
-- 대상이 지워져도 기록은 남아야 하므로 외래 키를 걸지 않는다. detail에는 식별자와 바꾼 항목 이름만 담고,
-- 사람의 이름·연락처는 담지 않는다(대상 이름은 조회할 때 users·admin에서 찾는다).
CREATE TABLE audit_log (
  id             INTEGER PRIMARY KEY,
  occurred_at    TEXT    NOT NULL,                 -- 'YYYY-MM-DD HH:MM:SS'
  actor_admin_id INTEGER,                          -- 수행자 운영진 계정 id(admin.id). 계정이 지워져도 남는다. HOST가 했으면 NULL
  actor_user_id  TEXT,                             -- 수행자 회원 id(users.id). 계정이 지워져도 이름·기수·부문을 찾는다
  actor_role     TEXT CHECK (actor_role IN ('MASTER', 'SUPER', 'TEAM', 'HOST')), -- 기록할 때의 수행자 등급
  action         TEXT    NOT NULL,                 -- 액션 유형(src/entities/audit-log/model/types.ts의 AUDIT_ACTIONS)
  target_type    TEXT    NOT NULL,                 -- 대상 종류: ADMIN·USER·HOST·TEAM·EVENT·SCORE_RULE·SEMESTER·CONTENT·RECRUITMENT·APPLICATION
  target_ids     TEXT    NOT NULL DEFAULT '[]',    -- 대상 id 목록(JSON 배열)
  api_method     TEXT,                             -- 호출한 API의 메서드(POST·PUT·PATCH·DELETE). API 연결 전 예시 기록은 NULL
  api_path       TEXT,                             -- 호출한 API의 경로(예: /api/v1/club-members/u_28_01)
  detail         TEXT,                             -- 부가 정보(JSON). 보낸 값(request, 개인정보 값은 가림)·바뀌기 전후(changes)·이름(label)
  ip             TEXT
);
CREATE INDEX idx_audit_log_occurred ON audit_log (occurred_at);
CREATE INDEX idx_audit_log_actor ON audit_log (actor_admin_id);
