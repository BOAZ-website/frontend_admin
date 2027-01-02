-- 개발용 시드: 27-1, 26-2, 26-1, 25-2의 ADV 팀, 병행 부문, 반기 명단. 스터디 예시는 study-seed-dev.sql에 있다.

-- 반기 확정 때의 명단 자동 등록(ATT-82). group-seed.sql 끝과 같은 문장을, 개발용 시드에서 더한 반기·회원에도 돌린다.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT u.id, s.id, CASE WHEN u.term = s.base_term THEN 'BASE' ELSE 'ADV' END
  FROM activity_season s JOIN member u ON u.term IN (s.base_term, s.adv_term)
 WHERE s.status IN ('DRAFT', 'ACTIVE') AND u.status = 'ACTIVE' AND u.deleted_at IS NULL;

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

-- ─────────────────────────── ADV 팀 예시 ───────────────────────────
-- 출결은 attendance-seed-dev.sql에 있다. 25-2(111~113번)는 대체로 잘 끝난 반기, 26-1(114~117번)은 결석과 감점이 많은 반기다.
-- 27-1(110번)은 진행 예정 반기에서 그룹 화면을 보려고 넣는다(#177).
-- 26-2는 기본 시드의 ADV 팀이 모두 27기라, 26기(ADV)로 된 팀(118~120번)을 부문마다 하나씩 둔다.
INSERT INTO activity_group (id, activity_season_id, group_type, name, track, planned_sessions) VALUES
  (110, 28, 'ADV_TEAM', '수요 예측 프로젝트', 'ANALYSIS', NULL),
  (111, 25, 'ADV_TEAM', '고객 이탈 예측', 'ANALYSIS', NULL),
  (112, 25, 'ADV_TEAM', '공공데이터 대시보드', 'VISUALIZATION', NULL),
  (113, 25, 'ADV_TEAM', '로그 수집 파이프라인', 'ENGINEERING', NULL),
  (114, 26, 'ADV_TEAM', '리뷰 감성 분석', 'ANALYSIS', NULL),
  (115, 26, 'ADV_TEAM', '수요 예측 모델', 'ANALYSIS', NULL),
  (116, 26, 'ADV_TEAM', '교통 흐름 시각화', 'VISUALIZATION', NULL),
  (117, 26, 'ADV_TEAM', '데이터 레이크 구축', 'ENGINEERING', NULL),
  (118, 27, 'ADV_TEAM', '추천 모델 평가', 'ANALYSIS', NULL),
  (119, 27, 'ADV_TEAM', '도시 데이터 지도', 'VISUALIZATION', NULL),
  (120, 27, 'ADV_TEAM', '피처 스토어 구축', 'ENGINEERING', NULL);

-- 구성원(구성원 id, 그룹 id, 회원 id).
WITH seed (id, group_id, member_id) AS (VALUES
  (1037, 110, 48), (1038, 110, 49),
  (1039, 111, 1), (1040, 111, 4),
  (1041, 112, 2),
  (1042, 113, 3), (1043, 113, 5),
  (1044, 114, 6), (1045, 114, 7), (1046, 114, 1074),
  (1047, 115, 1075), (1048, 115, 1079),
  (1049, 116, 8), (1050, 116, 9), (1051, 116, 1082), (1052, 116, 1085),
  (1053, 117, 10), (1054, 117, 11), (1055, 117, 1089), (1056, 117, 1092),
  (1057, 118, 25), (1058, 118, 28), (1059, 118, 32), (1060, 118, 33), (1061, 118, 36),
  (1062, 119, 29), (1063, 119, 30), (1064, 119, 31), (1065, 119, 35),
  (1066, 120, 34), (1067, 120, 37), (1068, 120, 27)
)
INSERT INTO group_membership (id, group_id, enrollment_id)
SELECT seed.id, seed.group_id, e.id
  FROM seed JOIN activity_group g ON g.id = seed.group_id
  JOIN member_enrollment e ON e.member_id = seed.member_id AND e.activity_season_id = g.activity_season_id;

-- 팀장(그룹 id, 회원 id).
WITH seed (group_id, member_id) AS (VALUES
  (110, 48), (111, 1), (112, 2), (113, 3), (114, 6), (115, 1075), (116, 8), (117, 10), (118, 25), (119, 29), (120, 34)
)
INSERT INTO admin_group_leader (group_id, enrollment_id, activity_season_id, assigned_at)
SELECT seed.group_id, e.id, e.activity_season_id,
       CASE e.activity_season_id WHEN 25 THEN '2025-07-01' WHEN 26 THEN '2025-12-24' WHEN 27 THEN '2026-07-01' ELSE '2027-01-01' END || ' 00:00:00'
  FROM seed JOIN activity_group g ON g.id = seed.group_id
  JOIN member_enrollment e ON e.member_id = seed.member_id AND e.activity_season_id = g.activity_season_id;
