-- 개발용 시드: 27-1, 25-2 반기의 점수 규칙 버전.

-- 점수 규칙: 27기 규칙을 그대로 28기 버전으로 두고, 반기가 시작하면 적용되게 예약해 둔다.
INSERT INTO score_rules (id, version, term, name, start_date, end_date, status, activated_at, created_by, description,
                         present_score, absent_penalty, unexcused_absent_penalty, late_penalty, early_leave_penalty,
                         unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus, study_leader_bonus)
SELECT 'rule-28', version + 1, 28, 'Version 4', '2027-01-01', NULL, 'SCHEDULED', NULL, '28기 대표진',
       '28기 동계 방학 세션 및 1학기 출결 배점 규정(개발용 예시)', present_score, absent_penalty, unexcused_absent_penalty,
       late_penalty, early_leave_penalty, unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus,
       study_leader_bonus
  FROM score_rules WHERE id = 'rule-27';
UPDATE activity_season SET score_rule_set_id = (SELECT rowid FROM score_rules WHERE id = 'rule-28') WHERE id = 28;

-- 점수 규칙: 26기 규칙을 그대로 25기 버전으로 둔다.
INSERT INTO score_rules (id, version, term, name, start_date, end_date, status, activated_at, created_by, description,
                         present_score, absent_penalty, unexcused_absent_penalty, late_penalty, early_leave_penalty,
                         unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus, study_leader_bonus)
SELECT 'rule-25', 1, 25, 'Version 1', '2025-07-01', '2025-12-31', 'INACTIVE', '2025-07-01', '25기 대표진',
       '25기 하계 방학 세션 및 2학기 출결 배점 규정(개발용 예시)', present_score, absent_penalty, unexcused_absent_penalty,
       late_penalty, early_leave_penalty, unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus,
       study_leader_bonus
  FROM score_rules WHERE id = 'rule-26';
UPDATE activity_season SET score_rule_set_id = (SELECT rowid FROM score_rules WHERE id = 'rule-25') WHERE id = 25;
