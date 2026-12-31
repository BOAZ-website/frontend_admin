-- 개발용 시드: 27-1, 26-2, 26-1, 25-2의 BASE 트랙과 ADV 팀, 병행 부문, 반기 명단. 스터디 예시는 study-seed-dev.sql에 있다.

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

-- ─────────────────────────── 종료 반기 25-2, 26-1과 진행 반기 26-2의 BASE, ADV 예시 ───────────────────────────
-- 출결은 attendance-seed-dev.sql에 있다. 25-2는 대체로 잘 끝난 반기, 26-1은 결석과 감점이 많은 반기다.
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('base_25_analysis', 'BASE', 25, 25, 'ANALYSIS', '분석', '분석', NULL, '미정', '방학', 'GENERAL', '데이터 분석 & 머신러닝', '2025-07-01'),
  ('base_25_vis', 'BASE', 25, 25, 'VISUALIZATION', '시각화', '시각화', NULL, '미정', '방학', 'GENERAL', '데이터 시각화 & 대시보드', '2025-07-01'),
  ('base_25_eng', 'BASE', 25, 25, 'ENGINEERING', '엔지니어링', '엔지니어링', NULL, '미정', '방학', 'GENERAL', '데이터 엔지니어링 & MLOps', '2025-07-01'),
  ('dev25_adv_analysis_1', 'ADV', 24, 25, 'ANALYSIS', '분석 1팀', '고객 이탈 예측', 1, '매주 화요일 19:00', '방학', 'GENERAL', '', '2025-07-01'),
  ('dev25_adv_vis_1', 'ADV', 24, 25, 'VISUALIZATION', '시각화 1팀', '공공데이터 대시보드', 2, '매주 수요일 20:00', '방학', 'GENERAL', '', '2025-07-01'),
  ('dev25_adv_eng_1', 'ADV', 24, 25, 'ENGINEERING', '엔지 1팀', '로그 수집 파이프라인', 3, '매주 목요일 19:30', '방학', 'GENERAL', '', '2025-07-01'),
  ('dev26_adv_analysis_1', 'ADV', 25, 26, 'ANALYSIS', '분석 1팀', '리뷰 감성 분석', 6, '매주 화요일 19:00', '방학', 'GENERAL', '', '2025-12-24'),
  ('dev26_adv_analysis_2', 'ADV', 25, 26, 'ANALYSIS', '분석 2팀', '수요 예측 모델', 1075, '매주 수요일 19:00', '방학', 'GENERAL', '', '2025-12-24'),
  ('dev26_adv_vis_1', 'ADV', 25, 26, 'VISUALIZATION', '시각화 1팀', '교통 흐름 시각화', 8, '매주 수요일 20:00', '방학', 'GENERAL', '', '2025-12-24'),
  ('dev26_adv_eng_1', 'ADV', 25, 26, 'ENGINEERING', '엔지 1팀', '데이터 레이크 구축', 10, '매주 목요일 19:30', '방학', 'GENERAL', '', '2025-12-24'),
  -- 26-2: 기본 시드의 ADV 팀은 모두 27기라, 26기(ADV)로 된 팀을 부문마다 하나씩 둔다.
  ('dev27_adv_analysis_4', 'ADV', 26, 27, 'ANALYSIS', '분석 4팀', '추천 모델 평가', 25, '매주 화요일 19:00', '방학', 'GENERAL', '', '2026-07-01'),
  ('dev27_adv_vis_4', 'ADV', 26, 27, 'VISUALIZATION', '시각화 4팀', '도시 데이터 지도', 29, '매주 수요일 20:00', '방학', 'GENERAL', '', '2026-07-01'),
  ('dev27_adv_eng_4', 'ADV', 26, 27, 'ENGINEERING', '엔지 4팀', '피처 스토어 구축', 34, '매주 목요일 19:30', '방학', 'GENERAL', '', '2026-07-01');

-- 팀원(회원 id, 순서). 병행 회원은 본래 부문과 병행 부문 BASE 트랙에 모두 넣는다.
WITH seed (team_id, user_id, sort_order) AS (VALUES
  ('base_25_analysis', 6, 0), ('base_25_analysis', 7, 1), ('base_25_analysis', 14, 2),
  ('base_25_vis', 8, 0), ('base_25_vis', 9, 1), ('base_25_vis', 13, 2),
  ('base_25_eng', 10, 0), ('base_25_eng', 11, 1), ('base_25_eng', 12, 2), ('base_25_eng', 14, 3),
  ('dev25_adv_analysis_1', 1, 0), ('dev25_adv_analysis_1', 4, 1),
  ('dev25_adv_vis_1', 2, 0),
  ('dev25_adv_eng_1', 3, 0), ('dev25_adv_eng_1', 5, 1),
  ('base_26_analysis', 1076, 4), ('base_26_analysis', 1077, 5), ('base_26_analysis', 1078, 6), ('base_26_analysis', 1095, 7),
  ('base_26_analysis', 1084, 8), ('base_26_analysis', 1094, 9),
  ('base_26_vis', 1083, 3), ('base_26_vis', 1084, 4), ('base_26_vis', 1087, 5),
  ('base_26_eng', 1090, 3), ('base_26_eng', 1093, 4), ('base_26_eng', 1094, 5), ('base_26_eng', 1087, 6),
  ('dev26_adv_analysis_1', 6, 0), ('dev26_adv_analysis_1', 7, 1), ('dev26_adv_analysis_1', 1074, 2),
  ('dev26_adv_analysis_2', 1075, 0), ('dev26_adv_analysis_2', 1079, 1),
  ('dev26_adv_vis_1', 8, 0), ('dev26_adv_vis_1', 9, 1), ('dev26_adv_vis_1', 1082, 2), ('dev26_adv_vis_1', 1085, 3),
  ('dev26_adv_eng_1', 10, 0), ('dev26_adv_eng_1', 11, 1), ('dev26_adv_eng_1', 1089, 2), ('dev26_adv_eng_1', 1092, 3),
  ('base_27_analysis', 48, 7), ('base_27_analysis', 49, 8), ('base_27_analysis', 56, 9), ('base_27_analysis', 86, 10),
  ('base_27_analysis', 87, 11), ('base_27_analysis', 97, 12),
  ('base_27_vis', 50, 5), ('base_27_vis', 89, 6), ('base_27_vis', 91, 7), ('base_27_vis', 87, 8),
  ('base_27_eng', 97, 7), ('base_27_eng', 86, 8),
  ('dev27_adv_analysis_4', 25, 0), ('dev27_adv_analysis_4', 28, 1), ('dev27_adv_analysis_4', 32, 2),
  ('dev27_adv_analysis_4', 33, 3), ('dev27_adv_analysis_4', 36, 4),
  ('dev27_adv_vis_4', 29, 0), ('dev27_adv_vis_4', 30, 1), ('dev27_adv_vis_4', 31, 2), ('dev27_adv_vis_4', 35, 3),
  ('dev27_adv_eng_4', 34, 0), ('dev27_adv_eng_4', 37, 1), ('dev27_adv_eng_4', 27, 2)
)
INSERT INTO team_members (id, team_id, user_id, sort_order)
SELECT team_id || '_' || user_id, team_id, user_id, sort_order FROM seed;

-- 병행 부문. 완료(25-2 14번, 26-1 1084번), 결석 초과(26-1 1094번), 진행 중(26-2 87번), 포기(26-1 1087번, 26-2 86번), 불가항력(26-2 97번).
WITH seed (season_id, member_id, track, quit_on, quit_type, quit_reason) AS (VALUES
  (25, 14, 'ENGINEERING', NULL, NULL, NULL),
  (26, 1084, 'ANALYSIS', NULL, NULL, NULL),
  (26, 1094, 'ANALYSIS', NULL, NULL, NULL),
  (26, 1087, 'ENGINEERING', '2026-02-09', 'GIVE_UP', '본래 부문 활동에 집중하려고 포기'),
  (27, 86, 'ENGINEERING', '2026-07-20', 'GIVE_UP', '본래 부문 활동에 집중하려고 포기'),
  (27, 87, 'VISUALIZATION', NULL, NULL, NULL),
  (27, 97, 'ANALYSIS', '2026-07-20', 'FORCE_MAJEURE', '불가항력 사유로 병행 중단')
)
UPDATE member_enrollment
   SET parallel_track = seed.track, parallel_quit_on = seed.quit_on,
       parallel_quit_type = seed.quit_type, parallel_quit_reason = seed.quit_reason
  FROM seed
 WHERE member_enrollment.activity_season_id = seed.season_id AND member_enrollment.member_id = seed.member_id;

-- 수료 회원도 일반 스터디에 참여하고 스터디장을 맡을 수 있어, 26-2 명단에 23기 수료 회원 한 명을 둔다(스터디는 study-seed-dev.sql 41번).
INSERT INTO member_enrollment (member_id, activity_season_id, season_role) VALUES (1008, 27, 'COMPLETED');
