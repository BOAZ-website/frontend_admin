-- 임시 DB 시드: 반기 명단과 ADV 팀, 팀원, 팀장. 스터디는 study-seed.sql에 있다.

-- ─────────────────────────── 반기별 출결 회원 명단 ───────────────────────────
-- 구분은 회원 기수로 정한다(반기의 BASE 기수 BASE, ADV 기수 ADV, 그 밖 COMPLETED). 병행 부문은 비운다.
-- 등록 id(1~49번)를 다른 시드와 테스트가 가리키므로 순서를 바꾸지 않는다.
INSERT INTO member_enrollment (member_id, activity_season_id, season_role) VALUES
  (46, 27, 'BASE'), (71, 27, 'BASE'), (72, 27, 'BASE'), (83, 27, 'BASE'), (48, 27, 'BASE'), (56, 27, 'BASE'),
  (73, 27, 'BASE'), (81, 27, 'BASE'), (49, 27, 'BASE'), (85, 27, 'BASE'), (86, 27, 'BASE'), (87, 27, 'BASE'),
  (45, 27, 'BASE'), (78, 27, 'BASE'), (79, 27, 'BASE'), (82, 27, 'BASE'), (50, 27, 'BASE'), (57, 27, 'BASE'),
  (80, 27, 'BASE'), (88, 27, 'BASE'), (52, 27, 'BASE'), (89, 27, 'BASE'), (90, 27, 'BASE'), (91, 27, 'BASE'),
  (47, 27, 'BASE'), (74, 27, 'BASE'), (75, 27, 'BASE'), (76, 27, 'BASE'), (77, 27, 'BASE'), (92, 27, 'BASE'),
  (93, 27, 'BASE'), (94, 27, 'BASE'), (53, 27, 'BASE'), (95, 27, 'BASE'), (96, 27, 'BASE'), (97, 27, 'BASE'),
  (6, 26, 'ADV'), (7, 26, 'ADV'), (15, 26, 'BASE'), (16, 26, 'BASE'), (10, 26, 'ADV'), (11, 26, 'ADV'),
  (18, 26, 'BASE'), (8, 26, 'ADV'), (9, 26, 'ADV'), (17, 26, 'BASE'),
  -- 스터디에만 속한 26-2 ADV 기수 회원. 아래 자동 등록으로도 들어가지만, 등록 id가 바뀌지 않게 먼저 넣는다.
  (15, 27, 'ADV'), (18, 27, 'ADV'), (17, 27, 'ADV');

-- ── 반기 확정 때의 명단 자동 등록(ATT-82) ─────────────────────
-- 확정한 반기(진행 예정 DRAFT·진행 ACTIVE)는 BASE 기수의 활동 회원을 BASE로, ADV 기수의 활동 회원을 ADV로 명단에 넣는다.
-- 수료 기수 등 그 밖의 사람은 반기 관리 「명단 추가」로 더한다(ATT-19). 병행 부문은 비운다.
-- group-seed-dev.sql도 회원을 더한 뒤 같은 문장을 다시 돌린다.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT u.id, s.id, CASE WHEN u.term = s.base_term THEN 'BASE' ELSE 'ADV' END
  FROM activity_season s JOIN member u ON u.term IN (s.base_term, s.adv_term)
 WHERE s.status IN ('DRAFT', 'ACTIVE') AND u.status = 'ACTIVE' AND u.deleted_at IS NULL;

-- 병행 부문(다른 부문을 함께 듣는 사람). BASE, ADV 출결 표의 병행 표시가 이 값을 읽는다.
UPDATE member_enrollment SET parallel_track = 'ENGINEERING' WHERE activity_season_id = 27 AND member_id IN (71, 72);
UPDATE member_enrollment SET parallel_track = 'ANALYSIS' WHERE activity_season_id = 27 AND member_id = 78;

-- ── ADV 팀 ──────────────────────────────────────────────
-- 그룹 id는 스터디(1번부터)와 겹치지 않게 101번부터, 구성원 id는 1001번부터 쓴다.
-- shortcut: 26-2 예시 팀의 팀원은 27기(BASE)다. 그룹 API(ATT-26, 29)로는 만들 수 없는 모양이라 ADV 기수 회원으로 바꿀 때 출결 시드도 함께 고친다.
INSERT INTO activity_group (id, activity_season_id, group_type, name, track, planned_sessions) VALUES
  (101, 27, 'ADV_TEAM', 'LLM Agentic 워크플로우', 'ANALYSIS', NULL),
  (102, 27, 'ADV_TEAM', '시계열 예측 솔루션', 'ANALYSIS', NULL),
  (103, 27, 'ADV_TEAM', '금융 FDS 이상거래 탐지 AI', 'ANALYSIS', NULL),
  (104, 27, 'ADV_TEAM', '인터랙티브 웹 시각화 대시보드', 'VISUALIZATION', NULL),
  (105, 27, 'ADV_TEAM', '지리공간 맵핑 & 인포그래픽', 'VISUALIZATION', NULL),
  (106, 27, 'ADV_TEAM', '3D 바이오 메디컬 시각화', 'VISUALIZATION', NULL),
  (107, 27, 'ADV_TEAM', '실시간 분산 스트리밍 추천: Kafka 기반 초개인화 추천 엔진과 대규모 트래픽 운영 실습', 'ENGINEERING', NULL),
  (108, 27, 'ADV_TEAM', '멀티모달 헬스케어 AI 솔루션', 'ENGINEERING', NULL),
  (109, 27, 'ADV_TEAM', '엔터프라이즈 RAG MLOps 파이프라인', 'ENGINEERING', NULL);

-- 구성원(구성원 id, 그룹 id, 회원 id).
WITH seed (id, group_id, member_id) AS (VALUES
  (1001, 101, 46), (1002, 101, 71), (1003, 101, 83), (1004, 101, 72),
  (1005, 102, 81), (1006, 102, 73), (1007, 102, 48), (1008, 102, 56),
  (1009, 103, 49), (1010, 103, 85), (1011, 103, 86), (1012, 103, 87),
  (1013, 104, 78), (1014, 104, 79), (1015, 104, 45), (1016, 104, 82),
  (1017, 105, 80), (1018, 105, 50), (1019, 105, 57), (1020, 105, 88),
  (1021, 106, 89), (1022, 106, 90), (1023, 106, 52), (1024, 106, 91),
  (1025, 107, 74), (1026, 107, 75), (1027, 107, 76), (1028, 107, 47),
  (1029, 108, 92), (1030, 108, 77), (1031, 108, 93), (1032, 108, 94),
  (1033, 109, 95), (1034, 109, 96), (1035, 109, 53), (1036, 109, 97)
)
INSERT INTO group_membership (id, group_id, enrollment_id)
SELECT seed.id, seed.group_id, e.id
  FROM seed JOIN activity_group g ON g.id = seed.group_id
  JOIN member_enrollment e ON e.member_id = seed.member_id AND e.activity_season_id = g.activity_season_id;

-- 팀장(그룹 id, 회원 id). 반드시 그 팀의 구성원이어야 한다. 처음 지정한 날(assigned_at)은 팀을 만든 날로도 쓴다.
WITH seed (group_id, member_id) AS (VALUES
  (101, 46), (102, 81), (103, 49), (104, 78), (105, 50), (106, 89), (107, 74), (108, 92), (109, 95)
)
INSERT INTO admin_group_leader (group_id, enrollment_id, activity_season_id, assigned_at)
SELECT seed.group_id, e.id, e.activity_season_id, '2026-07-01 00:00:00'
  FROM seed JOIN activity_group g ON g.id = seed.group_id
  JOIN member_enrollment e ON e.member_id = seed.member_id AND e.activity_season_id = g.activity_season_id;
