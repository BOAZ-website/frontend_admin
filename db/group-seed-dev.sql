-- 개발용 시드: 27-1 BASE 트랙과 출결 그룹, 26-1 스터디 점수 예시 그룹, 26-2 스터디 예시 그룹.
-- 확정 자동 등록(ATT-82)은 26-2 스터디 예시가 그 전의 반기 명단을 읽으므로 이 파일의 예시 다음에 둔다.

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
  ('base_28_vis_51', 'base_28_vis', 51, 2),
  ('base_28_eng_1006', 'base_28_eng', 1006, 0),
  ('base_28_eng_1007', 'base_28_eng', 1007, 1),
  ('base_28_eng_53', 'base_28_eng', 53, 2);

-- 27-1 반기 명단(28기 BASE, 27기 ADV)은 파일 끝의 확정 자동 등록(ATT-82)이 넣는다.

-- 27-1 출결 그룹 예시(#177): 진행 예정 반기에서 스터디 설정 창(그룹 API)을 보려고 넣는다. 멘멘 1조, 일반 스터디 1개, ADV 1팀이다.
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, period, kind, planned_sessions, created_at) VALUES
  ('dev28_mm_analysis_1', 'STUDY', 28, 28, 'ANALYSIS', '분석 A조', '분석 A조', 1001, '방학', 'MENTORING', 7, '2027-01-01'),
  ('dev28_gen_1', 'STUDY', 28, 28, 'VISUALIZATION', '시각화 포트폴리오', '시각화 포트폴리오', 1004, '방학', 'GENERAL', 8, '2027-01-01'),
  ('dev28_adv_analysis_1', 'ADV', 27, 28, 'ANALYSIS', '분석 1팀', '수요 예측 프로젝트', 48, '방학', 'GENERAL', NULL, '2027-01-01');
INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('dev28_mm_analysis_1_1001', 'dev28_mm_analysis_1', 1001, 0),
  ('dev28_mm_analysis_1_1002', 'dev28_mm_analysis_1', 1002, 1),
  ('dev28_mm_analysis_1_49', 'dev28_mm_analysis_1', 49, 2),
  ('dev28_gen_1_1004', 'dev28_gen_1', 1004, 0),
  ('dev28_gen_1_1005', 'dev28_gen_1', 1005, 1),
  ('dev28_adv_analysis_1_48', 'dev28_adv_analysis_1', 48, 0),
  ('dev28_adv_analysis_1_49', 'dev28_adv_analysis_1', 49, 1);

-- 스터디 점수 현황 예시(26-1, #174)의 멘멘 6조와 일반 스터디 5개. 회원은 member-seed-dev.sql에 있다.
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, period, kind, planned_sessions, created_at) VALUES
  ('dev_std_mm_analysis_1', 'STUDY', 26, 26, 'ANALYSIS', '분석 A조', '분석 A조', 1076, '방학', 'MENTORING', 7, '2026-01-12'),
  ('dev_std_mm_analysis_2', 'STUDY', 26, 26, 'ANALYSIS', '분석 B조', '분석 B조', 1080, '방학', 'MENTORING', 7, '2026-01-12'),
  ('dev_std_mm_visualization_1', 'STUDY', 26, 26, 'VISUALIZATION', '시각화 A조', '시각화 A조', 1083, '방학', 'MENTORING', 7, '2026-01-12'),
  ('dev_std_mm_visualization_2', 'STUDY', 26, 26, 'VISUALIZATION', '시각화 B조', '시각화 B조', 1086, '방학', 'MENTORING', 7, '2026-01-12'),
  ('dev_std_mm_engineering_1', 'STUDY', 26, 26, 'ENGINEERING', '엔지니어링 A조', '엔지니어링 A조', 1090, '방학', 'MENTORING', 7, '2026-01-12'),
  ('dev_std_mm_engineering_2', 'STUDY', 26, 26, 'ENGINEERING', '엔지니어링 B조', '엔지니어링 B조', 1093, '방학', 'MENTORING', 7, '2026-01-12'),
  ('dev_std_gen_1', 'STUDY', 26, 26, 'ANALYSIS', 'SQL 기초', 'SQL 기초', 1074, '방학', 'GENERAL', 7, '2026-01-12'),
  ('dev_std_gen_2', 'STUDY', 26, 26, 'ANALYSIS', 'Kaggle 실전', 'Kaggle 실전', 1089, '방학', 'GENERAL', 6, '2026-01-12'),
  ('dev_std_gen_3', 'STUDY', 26, 26, 'ANALYSIS', 'LLM 논문 읽기', 'LLM 논문 읽기', 1086, '방학', 'GENERAL', 8, '2026-01-12'),
  ('dev_std_gen_4', 'STUDY', 26, 26, 'ANALYSIS', '추천 시스템', '추천 시스템', 1077, '방학', 'GENERAL', 5, '2026-01-12'),
  ('dev_std_gen_5', 'STUDY', 26, 26, 'ANALYSIS', '데이터 시각화 실습', '데이터 시각화 실습', 1082, '방학', 'GENERAL', 4, '2026-01-12');
INSERT INTO team_members (id, team_id, user_id, member_id, sort_order, is_mentor) VALUES
  ('dev_std_mm_analysis_1_1074', 'dev_std_mm_analysis_1', 1074, 'member_1074', 0, 1),
  ('dev_std_mm_analysis_1_1075', 'dev_std_mm_analysis_1', 1075, 'member_1075', 1, 1),
  ('dev_std_mm_analysis_1_1076', 'dev_std_mm_analysis_1', 1076, 'member_1076', 2, 0),
  ('dev_std_mm_analysis_1_1077', 'dev_std_mm_analysis_1', 1077, 'member_1077', 3, 0),
  ('dev_std_mm_analysis_1_1078', 'dev_std_mm_analysis_1', 1078, 'member_1078', 4, 0),
  ('dev_std_mm_analysis_2_1079', 'dev_std_mm_analysis_2', 1079, 'member_1079', 0, 1),
  ('dev_std_mm_analysis_2_1080', 'dev_std_mm_analysis_2', 1080, 'member_1080', 1, 0),
  ('dev_std_mm_analysis_2_1081', 'dev_std_mm_analysis_2', 1081, 'member_1081', 2, 0),
  ('dev_std_mm_visualization_1_1082', 'dev_std_mm_visualization_1', 1082, 'member_1082', 0, 1),
  ('dev_std_mm_visualization_1_1083', 'dev_std_mm_visualization_1', 1083, 'member_1083', 1, 0),
  ('dev_std_mm_visualization_1_1084', 'dev_std_mm_visualization_1', 1084, 'member_1084', 2, 0),
  ('dev_std_mm_visualization_2_1085', 'dev_std_mm_visualization_2', 1085, 'member_1085', 0, 1),
  ('dev_std_mm_visualization_2_1086', 'dev_std_mm_visualization_2', 1086, 'member_1086', 1, 0),
  ('dev_std_mm_visualization_2_1087', 'dev_std_mm_visualization_2', 1087, 'member_1087', 2, 0),
  ('dev_std_mm_visualization_2_1088', 'dev_std_mm_visualization_2', 1088, 'member_1088', 3, 0),
  ('dev_std_mm_engineering_1_1089', 'dev_std_mm_engineering_1', 1089, 'member_1089', 0, 1),
  ('dev_std_mm_engineering_1_1090', 'dev_std_mm_engineering_1', 1090, 'member_1090', 1, 0),
  ('dev_std_mm_engineering_1_1091', 'dev_std_mm_engineering_1', 1091, 'member_1091', 2, 0),
  ('dev_std_mm_engineering_2_1092', 'dev_std_mm_engineering_2', 1092, 'member_1092', 0, 1),
  ('dev_std_mm_engineering_2_1093', 'dev_std_mm_engineering_2', 1093, 'member_1093', 1, 0),
  ('dev_std_mm_engineering_2_1094', 'dev_std_mm_engineering_2', 1094, 'member_1094', 2, 0),
  ('dev_std_gen_1_1074', 'dev_std_gen_1', 1074, 'member_1074', 0, 0),
  ('dev_std_gen_1_1079', 'dev_std_gen_1', 1079, 'member_1079', 1, 0),
  ('dev_std_gen_1_1076', 'dev_std_gen_1', 1076, 'member_1076', 2, 0),
  ('dev_std_gen_1_1090', 'dev_std_gen_1', 1090, 'member_1090', 3, 0),
  ('dev_std_gen_2_1089', 'dev_std_gen_2', 1089, 'member_1089', 0, 0),
  ('dev_std_gen_2_1075', 'dev_std_gen_2', 1075, 'member_1075', 1, 0),
  ('dev_std_gen_2_1083', 'dev_std_gen_2', 1083, 'member_1083', 2, 0),
  ('dev_std_gen_2_1090', 'dev_std_gen_2', 1090, 'member_1090', 3, 0),
  ('dev_std_gen_3_1086', 'dev_std_gen_3', 1086, 'member_1086', 0, 0),
  ('dev_std_gen_3_1079', 'dev_std_gen_3', 1079, 'member_1079', 1, 0),
  ('dev_std_gen_3_1085', 'dev_std_gen_3', 1085, 'member_1085', 2, 0),
  ('dev_std_gen_3_1089', 'dev_std_gen_3', 1089, 'member_1089', 3, 0),
  ('dev_std_gen_4_1077', 'dev_std_gen_4', 1077, 'member_1077', 0, 0),
  ('dev_std_gen_4_1078', 'dev_std_gen_4', 1078, 'member_1078', 1, 0),
  ('dev_std_gen_4_1087', 'dev_std_gen_4', 1087, 'member_1087', 2, 0),
  ('dev_std_gen_5_1082', 'dev_std_gen_5', 1082, 'member_1082', 0, 0),
  ('dev_std_gen_5_1088', 'dev_std_gen_5', 1088, 'member_1088', 1, 0),
  ('dev_std_gen_5_1075', 'dev_std_gen_5', 1075, 'member_1075', 2, 0);

-- ─────────────────────────── 26-2 스터디 예시 늘리기 ───────────────────────────
-- 스터디 점수 집계 표가 적어 보이지 않게, 진행 반기 26-2(activity_season 27)의 반기 명단에서 멘멘 조와 일반 스터디를 더 만든다.
-- 기존 멘멘 조를 포함해 부문마다 A~D조를 만든다. 신규 조는 ADV 멘토 1명과 BASE 4명까지 배정한다.
-- 출결은 방학 1~7회차를 제출 완료로 두고, 회원마다 결석을 일정한 규칙으로 섞는다.
CREATE TEMP TABLE dev27_pick AS
SELECT u.id AS user_id, u.track, e.season_role AS role,
       ROW_NUMBER() OVER (PARTITION BY u.track, e.season_role ORDER BY u.id) AS rn
  FROM member_enrollment e JOIN users u ON u.id = e.member_id
 WHERE e.activity_season_id = 27 AND e.season_role IN ('BASE', 'ADV') AND e.deleted_at IS NULL
   AND u.deleted_at IS NULL AND u.club_status = 'ACTIVE'
   AND u.id NOT IN (SELECT tm.user_id FROM team_members tm JOIN teams t ON t.id = tm.team_id
                     WHERE t.semester_cohort = 27 AND t.kind = 'MENTORING');
-- 기본 시드의 분석 A조와 시각화 B조를 유지한다.
UPDATE teams SET team_name = '분석 A조', study_name = '분석 A조' WHERE id = 'study_a';
UPDATE teams SET team_name = '시각화 B조', study_name = '시각화 B조' WHERE id = 'study_m2';
-- ADV는 rn번째 조의 멘토, BASE는 4명씩 같은 조에 배정한다.
CREATE TEMP TABLE dev27_mm AS
SELECT user_id, track, role, CASE WHEN role = 'ADV' THEN rn ELSE (rn - 1) / 4 + 1 END AS grp, rn
  FROM dev27_pick
 WHERE rn <= (CASE track WHEN 'ENGINEERING' THEN 4 ELSE 3 END) *
             (CASE role WHEN 'ADV' THEN 1 ELSE 4 END);
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, period, kind, planned_sessions, created_at)
SELECT 'dev27_mm_' || lower(track) || '_' || grp, 'STUDY', 27, 27, track, (CASE track WHEN 'ANALYSIS' THEN '분석' WHEN 'VISUALIZATION' THEN '시각화' ELSE '엔지니어링' END) || ' ' || substr(CASE track WHEN 'ANALYSIS' THEN 'BCD' WHEN 'VISUALIZATION' THEN 'ACD' ELSE 'ABCD' END, grp, 1) || '조', (CASE track WHEN 'ANALYSIS' THEN '분석' WHEN 'VISUALIZATION' THEN '시각화' ELSE '엔지니어링' END) || ' ' || substr(CASE track WHEN 'ANALYSIS' THEN 'BCD' WHEN 'VISUALIZATION' THEN 'ACD' ELSE 'ABCD' END, grp, 1) || '조',
       (SELECT m2.user_id FROM dev27_mm m2 WHERE m2.track = m.track AND m2.grp = m.grp
         ORDER BY CASE m2.role WHEN 'ADV' THEN 0 ELSE 1 END, m2.rn LIMIT 1),
       '방학', 'MENTORING', 7, '2026-07-06'
  FROM dev27_mm m GROUP BY track, grp;
INSERT INTO team_members (id, team_id, user_id, member_id, sort_order, is_mentor)
SELECT 'dev27_mm_' || lower(track) || '_' || grp || '_' || user_id, 'dev27_mm_' || lower(track) || '_' || grp,
       user_id, 'member_' || user_id, CASE role WHEN 'ADV' THEN 0 ELSE rn END, CASE role WHEN 'ADV' THEN 1 ELSE 0 END
  FROM dev27_mm;
-- 일반 스터디: 부문마다 2개. BASE 회원 6명씩(앞 6명, 다음 6명)
CREATE TEMP TABLE dev27_gen_def(id TEXT, track TEXT, name TEXT, slot INTEGER);
INSERT INTO dev27_gen_def VALUES
  ('dev27_gen_analysis_1', 'ANALYSIS', 'SQL 심화', 0), ('dev27_gen_analysis_2', 'ANALYSIS', '논문 읽기 모임', 1),
  ('dev27_gen_visualization_1', 'VISUALIZATION', 'Tableau 실습', 0), ('dev27_gen_visualization_2', 'VISUALIZATION', 'D3.js 입문', 1),
  ('dev27_gen_engineering_1', 'ENGINEERING', 'Airflow 스터디', 0), ('dev27_gen_engineering_2', 'ENGINEERING', 'Spark 입문', 1);
INSERT INTO teams (id, group_type, cohort, semester_cohort, track, team_name, study_name, leader_id, period, kind, planned_sessions, created_at)
SELECT d.id, 'STUDY', 27, 27, d.track, d.name, d.name,
       (SELECT p.user_id FROM dev27_pick p WHERE p.track = d.track AND p.role = 'BASE' AND p.rn = d.slot * 6 + 1),
       '방학', 'GENERAL', 7, '2026-07-06'
  FROM dev27_gen_def d
 WHERE EXISTS (SELECT 1 FROM dev27_pick p WHERE p.track = d.track AND p.role = 'BASE' AND p.rn = d.slot * 6 + 1);
INSERT INTO team_members (id, team_id, user_id, member_id, sort_order)
SELECT d.id || '_' || p.user_id, d.id, p.user_id, 'member_' || p.user_id, p.rn - d.slot * 6
  FROM dev27_gen_def d JOIN dev27_pick p ON p.track = d.track AND p.role = 'BASE'
                                       AND p.rn BETWEEN d.slot * 6 + 1 AND d.slot * 6 + 6
 WHERE d.id IN (SELECT id FROM teams);

DROP TABLE dev27_gen_def;
DROP TABLE dev27_mm;
DROP TABLE dev27_pick;

-- 반기 확정 때의 명단 자동 등록(ATT-82). group-seed.sql 끝과 같은 문장을, 개발용 시드에서 더한 반기·회원에도 돌린다.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT u.id, s.id, CASE WHEN u.term = s.base_term THEN 'BASE' ELSE 'ADV' END
  FROM activity_season s JOIN users u ON u.term IN (s.base_term, s.adv_term)
 WHERE s.status IN ('DRAFT', 'ACTIVE') AND u.club_status = 'ACTIVE' AND u.deleted_at IS NULL;


-- 부문별 예시 조의 화면 이름. 그룹의 고유 이름과 스터디 조 표기를 분리한다.
UPDATE teams SET study_name = substr(team_name, instr(team_name, ' ') + 1)
WHERE kind = 'MENTORING' AND (
  id IN ('study_a', 'study_m2', 'dev28_mm_analysis_1')
  OR id GLOB 'dev27_mm_*' OR id GLOB 'dev_std_mm_*'
);
