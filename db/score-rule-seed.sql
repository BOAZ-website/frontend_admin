-- 임시 DB 시드: 점수 규칙 버전.

-- ── score_rules ────────────────────────────────────────
INSERT INTO score_rules (id, version, term, name, start_date, end_date, status, activated_at, created_by, description,
                         present_score, absent_penalty, unexcused_absent_penalty, late_penalty, early_leave_penalty,
                         unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus, study_leader_bonus) VALUES
  ('rule-27', 3, 27, 'Version 3', '2026-07-01', NULL, 'ACTIVE', '2026-07-01', '27기 대표진',
   '27기 하계 방학 세션 및 2학기 정규활동/스터디 출결 배점 규정', 0, -3, -4, -1, -1, -4, -5, 3, 1, 1),
  ('rule-26', 2, 26, 'Version 2', '2026-01-01', '2026-06-30', 'INACTIVE', '2026-01-01', '26기 대표진',
   '26기 동계 방학 및 1학기 출결 배점 규정 (과거 이력 보존)', 0, -3, -4, -1, -1, -4, -5, 3, 1, 1);
-- 반기마다 그 기수의 점수 규칙을 점수 규칙 버전으로 둔다(백엔드 activity_season.score_rule_set_id).
UPDATE activity_season SET score_rule_set_id = (SELECT rowid FROM score_rules WHERE term = activity_season.id);
