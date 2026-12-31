-- 개발용 시드: 27-1, 25-2 반기의 점수 규칙 버전과, 아직 어느 반기도 고르지 않은 버전.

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
-- 규칙 하나를 여러 반기가 쓰는 예시: Version 3은 26-2·26-1, Version 2는 25-2, Version 1은 25-1·24-2.
UPDATE activity_season SET score_rule_set_id = (SELECT rowid FROM score_rules WHERE id = 'rule-27') WHERE id = 26;
UPDATE activity_season SET score_rule_set_id = (SELECT rowid FROM score_rules WHERE id = 'rule-26') WHERE id = 25;
UPDATE activity_season SET score_rule_set_id = (SELECT rowid FROM score_rules WHERE id = 'rule-25') WHERE id IN (24, 23);

-- 점수 규칙: 만들었지만 아직 어느 반기도 고르지 않은 버전(규정 화면의 "미지정"). DRAFT라 날짜로 규칙을 찾는 점수 계산에는 쓰이지 않는다.
INSERT INTO score_rules (id, version, term, name, start_date, end_date, status, activated_at, created_by, description,
                         present_score, absent_penalty, unexcused_absent_penalty, late_penalty, early_leave_penalty,
                         unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus, study_leader_bonus)
SELECT 'rule-unassigned', version + 1, term, 'Version 5', '2027-01-01', NULL, 'DRAFT', NULL, '28기 대표진',
       '반기에 아직 지정하지 않은 출결 배점 규정(개발용 예시)', present_score, absent_penalty, unexcused_absent_penalty,
       late_penalty, early_leave_penalty, unexcused_late_penalty, study_fail_penalty, study_perfect_bonus, study_pass_bonus,
       study_leader_bonus
  FROM score_rules WHERE id = 'rule-28';
