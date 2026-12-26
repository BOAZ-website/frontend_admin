-- 개발용 시드: 27-1 BASE 트랙과 ADV 팀, 반기 명단. 스터디 예시는 study-seed-dev.sql에 있다.

-- BASE 트랙: 28기 회원에 27기 회원 몇 명을 함께 넣어, AI 묶음에 28기(AI)와 27기(분석)가 같이 보이게 한다.
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('base_28_analysis', 'BASE', 28, 28, 'ANALYSIS', 'AI', 'AI', NULL, '미정', '방학', 'GENERAL', '데이터 분석 & 머신러닝', '2027-01-01'),
  ('base_28_vis', 'BASE', 28, 28, 'VISUALIZATION', '시각화', '시각화', NULL, '미정', '방학', 'GENERAL', '데이터 시각화 & 대시보드', '2027-01-01'),
  ('base_28_eng', 'BASE', 28, 28, 'ENGINEERING', '엔지니어링', '엔지니어링', NULL, '미정', '방학', 'GENERAL', '데이터 엔지니어링 & MLOps', '2027-01-01');
INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('base_28_analysis_1001', 'base_28_analysis', 1001, 0),
  ('base_28_analysis_1002', 'base_28_analysis', 1002, 1),
  ('base_28_analysis_1003', 'base_28_analysis', 1003, 2),
  ('base_28_analysis_48', 'base_28_analysis', 48, 3),
  ('base_28_analysis_49', 'base_28_analysis', 49, 4),
  ('base_28_vis_1004', 'base_28_vis', 1004, 0),
  ('base_28_vis_1005', 'base_28_vis', 1005, 1),
  ('base_28_vis_52', 'base_28_vis', 52, 2),
  ('base_28_eng_1006', 'base_28_eng', 1006, 0),
  ('base_28_eng_1007', 'base_28_eng', 1007, 1),
  ('base_28_eng_53', 'base_28_eng', 53, 2);

-- 27-1 반기 명단(28기 BASE, 27기 ADV)은 파일 끝의 확정 자동 등록(ATT-82)이 넣는다.

-- 27-1 출결 그룹 예시(#177): 진행 예정 반기에서 스터디 설정 창(그룹 API)을 보려고 넣는다. ADV 1팀이고 스터디는 study-seed-dev.sql에 있다.
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, period, kind, created_at) VALUES
  ('dev28_adv_analysis_1', 'ADV', 27, 28, 'ANALYSIS', '분석 1팀', '수요 예측 프로젝트', 48, '방학', 'GENERAL', '2027-01-01');
INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('dev28_adv_analysis_1_48', 'dev28_adv_analysis_1', 48, 0),
  ('dev28_adv_analysis_1_49', 'dev28_adv_analysis_1', 49, 1);

-- 반기 확정 때의 명단 자동 등록(ATT-82). group-seed.sql 끝과 같은 문장을, 개발용 시드에서 더한 반기·회원에도 돌린다.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT u.id, s.id, CASE WHEN u.term = s.base_term THEN 'BASE' ELSE 'ADV' END
  FROM activity_season s JOIN member u ON u.term IN (s.base_term, s.adv_term)
 WHERE s.status IN ('DRAFT', 'ACTIVE') AND u.status = 'ACTIVE' AND u.deleted_at IS NULL;
