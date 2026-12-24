-- 임시 DB 시드: 출결 그룹(스터디, ADV 팀, BASE 트랙)과 팀원.
-- 반기 등록(member_enrollment)은 팀 소속과 반기를 읽어 만들므로 회원 시드가 아니라 이 파일 끝에 둔다.

-- ── teams ──────────────────────────────────────────────
-- 멘멘 스터디: 'A조', 'B조'처럼 조 이름만 쓴다 (kind=MENTORING, 부문 track 필수, 팀원마다 멘멘/친바 두 줄 출결)
INSERT INTO teams (id, group_type, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('study_a', 'STUDY', 'ANALYSIS', 'A조', 'A조', 'u_26_01', '매주 화요일 19:00', '방학', 'MENTORING', '논문 리뷰 및 캐글 경진대회 베이스라인 구축', '2026-08-01'),
  ('study_m2', 'STUDY', 'VISUALIZATION', 'B조', 'B조', 'u_27_06', '매주 수요일 20:00', '방학', 'MENTORING', '시각화 논문 리뷰 및 대시보드 프로젝트', '2026-08-01');

-- 일반 스터디: '테라폼 스터디'처럼 스터디 이름만 쓴다 (kind=GENERAL)
-- study_c와 ADV 팀 adv_t7의 이름은 그룹 이름 최대 길이(50자, ATT-26)로 둬서 화면이 가장 긴 이름을 어떻게 보이는지 확인한다.
INSERT INTO teams (id, group_type, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('study_b', 'STUDY', 'ENGINEERING', '테라폼 스터디', '테라폼 스터디', 'u_28_04', '매주 목요일 19:30', '방학', 'GENERAL', '테라폼(IaC) 기반 클라우드 인프라 자동화 실습', '2026-08-01'),
  ('study_c', 'STUDY', 'VISUALIZATION', '태블로 & D3.js 스터디: 인터랙티브 웹 데이터 시각화와 대시보드 설계 실습 및 발표회', '태블로 & D3.js 스터디: 인터랙티브 웹 데이터 시각화와 대시보드 설계 실습 및 발표회', 'u_27_01', '매주 수요일 20:00', '학기', 'GENERAL', '인터랙티브 웹 데이터 시각화 & 대시보드', '2026-08-01'),
  ('study_d', 'STUDY', 'ANALYSIS', 'LLM Agent & RAG 스터디', 'LLM Agent & RAG 스터디', 'u_27_02', '매주 토요일 14:00', '학기', 'GENERAL', 'LangChain & LlamaIndex 기반 프로덕션 RAG', '2026-08-01'),
  ('study_e', 'STUDY', 'ENGINEERING', '쿠버네티스 스터디', '쿠버네티스 스터디', 'u_28_04', '매주 금요일 19:00', '방학', 'GENERAL', '컨테이너 오케스트레이션과 쿠버네티스 클러스터 운영 실습', '2026-08-01');

-- ADV 프로젝트 팀 (group_type=ADV). 팀장(leader_id)은 반드시 아래 team_members에 있는 그 팀의 팀원이어야 한다.
INSERT INTO teams (id, group_type, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('adv_t1', 'ADV', 'ANALYSIS', '분석 1팀', 'LLM Agentic 워크플로우', 'u_27_02', '매주 화요일 19:00', '방학', 'GENERAL', 'LangGraph 기반 다중 에이전트 협업 시스템 구축', '2026-08-15'),
  ('adv_t2', 'ADV', 'ANALYSIS', '분석 2팀', '시계열 예측 솔루션', 'u_28_11', '매주 수요일 19:00', '방학', 'GENERAL', '금융 및 이상탐지 시계열 파운데이션 모델링', '2026-08-15'),
  ('adv_t3', 'ADV', 'ANALYSIS', '분석 3팀', '금융 FDS 이상거래 탐지 AI', 'u_27_05', '매주 목요일 19:00', '방학', 'GENERAL', '그래프 신경망 기반 금융 사기 및 이상 거래 실시간 탐지', '2026-08-15'),
  ('adv_t4', 'ADV', 'VISUALIZATION', '시각화 1팀', '인터랙티브 웹 시각화 대시보드', 'u_28_08', '매주 수요일 20:00', '방학', 'GENERAL', 'Next.js & D3.js 기반 엔터프라이즈 데이터 시각화', '2026-08-15'),
  ('adv_t5', 'ADV', 'VISUALIZATION', '시각화 2팀', '지리공간 맵핑 & 인포그래픽', 'u_27_06', '매주 목요일 20:00', '방학', 'GENERAL', 'Mapbox & Deck.gl 기반 공간 데이터 시각화', '2026-08-15'),
  ('adv_t6', 'ADV', 'VISUALIZATION', '시각화 3팀', '3D 바이오 메디컬 시각화', 'u_28_19', '매주 금요일 20:00', '방학', 'GENERAL', 'Three.js 기반 인체 장기 3D 렌더링 및 헬스케어 차트', '2026-08-15'),
  ('adv_t7', 'ADV', 'ENGINEERING', '엔지 1팀', '실시간 분산 스트리밍 추천: Kafka 기반 초개인화 추천 엔진과 대규모 트래픽 운영 실습', 'u_28_04', '매주 목요일 19:30', '방학', 'GENERAL', 'Kafka & Redis 기반 초개인화 실시간 추천 엔진', '2026-08-15'),
  ('adv_t8', 'ADV', 'ENGINEERING', '엔지 2팀', '멀티모달 헬스케어 AI 솔루션', 'u_28_22', '매주 금요일 19:30', '방학', 'GENERAL', '의료 영상 및 EMR 텍스트 통합 분석 솔루션', '2026-08-15'),
  ('adv_t9', 'ADV', 'ENGINEERING', '엔지 3팀', '엔터프라이즈 RAG MLOps 파이프라인', 'u_28_25', '매주 토요일 14:00', '방학', 'GENERAL', 'vLLM 및 Ray 기반 고성능 분산 서빙 인프라 구축', '2026-08-15');

-- ── team_members ───────────────────────────────────────
INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('a1', 'study_a', 'u_26_01', 0),
  ('a2', 'study_a', 'u_28_01', 1),
  ('a3', 'study_a', 'u_28_02', 2),
  ('a4', 'study_a', 'u_28_03', 3),
  ('b1', 'study_b', 'u_28_04', 0),
  ('b2', 'study_b', 'u_28_05', 1),
  ('b3', 'study_b', 'u_28_06', 2),
  ('b4', 'study_b', 'u_28_07', 3),
  ('c1', 'study_c', 'u_27_01', 0),
  ('c2', 'study_c', 'u_28_08', 1),
  ('c3', 'study_c', 'u_28_09', 2),
  ('c4', 'study_c', 'u_28_10', 3),
  ('d1', 'study_d', 'u_27_02', 0),
  ('d2', 'study_d', 'u_27_03', 1),
  ('d3', 'study_d', 'u_28_11', 2),
  ('d4', 'study_d', 'u_28_12', 3),
  ('adv_1_1', 'adv_t1', 'u_27_02', 0),
  ('adv_1_2', 'adv_t1', 'u_28_01', 1),
  ('adv_1_3', 'adv_t1', 'u_28_13', 2),
  ('adv_1_4', 'adv_t1', 'u_28_02', 3),
  ('adv_2_1', 'adv_t2', 'u_28_11', 0),
  ('adv_2_2', 'adv_t2', 'u_28_03', 1),
  ('adv_2_3', 'adv_t2', 'u_27_04', 2),
  ('adv_2_4', 'adv_t2', 'u_28_14', 3),
  ('adv_3_1', 'adv_t3', 'u_27_05', 0),
  ('adv_3_2', 'adv_t3', 'u_28_15', 1),
  ('adv_3_3', 'adv_t3', 'u_28_16', 2),
  ('adv_3_4', 'adv_t3', 'u_28_17', 3),
  ('adv_4_1', 'adv_t4', 'u_28_08', 0),
  ('adv_4_2', 'adv_t4', 'u_28_09', 1),
  ('adv_4_3', 'adv_t4', 'u_27_01', 2),
  ('adv_4_4', 'adv_t4', 'u_28_12', 3),
  ('adv_5_1', 'adv_t5', 'u_28_10', 0),
  ('adv_5_2', 'adv_t5', 'u_27_06', 1),
  ('adv_5_3', 'adv_t5', 'u_27_07', 2),
  ('adv_5_4', 'adv_t5', 'u_28_18', 3),
  ('adv_6_1', 'adv_t6', 'u_28_19', 0),
  ('adv_6_2', 'adv_t6', 'u_28_20', 1),
  ('adv_6_3', 'adv_t6', 'u_27_08', 2),
  ('adv_6_4', 'adv_t6', 'u_28_21', 3),
  ('adv_7_1', 'adv_t7', 'u_28_04', 0),
  ('adv_7_2', 'adv_t7', 'u_28_05', 1),
  ('adv_7_3', 'adv_t7', 'u_28_06', 2),
  ('adv_7_4', 'adv_t7', 'u_27_03', 3),
  ('adv_8_1', 'adv_t8', 'u_28_22', 0),
  ('adv_8_2', 'adv_t8', 'u_28_07', 1),
  ('adv_8_3', 'adv_t8', 'u_28_23', 2),
  ('adv_8_4', 'adv_t8', 'u_28_24', 3),
  ('adv_9_1', 'adv_t9', 'u_28_25', 0),
  ('adv_9_2', 'adv_t9', 'u_28_26', 1),
  ('adv_9_3', 'adv_t9', 'u_27_09', 2),
  ('adv_9_4', 'adv_t9', 'u_28_27', 3),
  ('bj1', 'study_m2', 'u_27_06', 0),
  ('bj2', 'study_m2', 'u_27_07', 1),
  ('bj3', 'study_m2', 'u_27_08', 2),
  ('bj4', 'study_m2', 'u_26_03', 3),
  ('e1', 'study_e', 'u_26_04', 0),
  ('e2', 'study_e', 'u_27_09', 1),
  ('e3', 'study_e', 'u_27_03', 2),
  ('e4', 'study_e', 'u_28_06', 3),
  -- 강태양은 테라폼 스터디장이면서 쿠버네티스 스터디장도 맡는다(스터디 여러 개를 맡은 예시).
  ('e5', 'study_e', 'u_28_04', 4);

-- ── 지난 기수(26기) 스터디 아카이브 샘플 ─────────────────────
INSERT INTO teams (id, group_type, cohort, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('study_26a', 'STUDY', 26, 'ANALYSIS', 'A조', 'A조', 'u_26_01', '매주 화요일 19:00', '방학', 'MENTORING', '통계 기반 데이터 분석 논문 리뷰', '2025-07-01'),
  ('study_26b', 'STUDY', 26, 'ENGINEERING', '데이터 파이프라인 스터디', '데이터 파이프라인 스터디', 'u_26_04', '매주 목요일 19:30', '학기', 'GENERAL', 'Airflow · Spark 기반 배치 파이프라인 구축', '2025-07-01'),
  ('study_26c', 'STUDY', 26, 'VISUALIZATION', '태블로 대시보드 스터디', '태블로 대시보드 스터디', 'u_26_03', '매주 수요일 20:00', '방학', 'GENERAL', 'Tableau 기반 KPI 대시보드 설계', '2025-07-01');

INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('y26a1', 'study_26a', 'u_26_01', 0),
  ('y26a2', 'study_26a', 'u_25_01', 1),
  ('y26a3', 'study_26a', 'u_25_02', 2),
  ('y26a4', 'study_26a', 'u_26_02', 3),
  ('y26b1', 'study_26b', 'u_26_04', 0),
  ('y26b2', 'study_26b', 'u_25_05', 1),
  ('y26b3', 'study_26b', 'u_25_06', 2),
  ('y26c1', 'study_26c', 'u_26_03', 0),
  ('y26c2', 'study_26c', 'u_25_03', 1),
  ('y26c3', 'study_26c', 'u_25_04', 2);

-- ── BASE Term: 기수별 트랙 · 트랙원 · 1~8주차 출결 ───────────────────────
-- BASE 출결 화면(전체 주차·주차별·생성·수정·제출)은 모두 이 데이터를 읽고 쓴다.
-- 27기(현재)는 1·2주차 종료·제출 완료, 3주차 진행 중(미제출·미정), 4~8주차 진행 예정이다. 26기는 지난 기수라 전 주차 제출 완료다.
INSERT INTO teams (id, group_type, cohort, track, team_name, study_name, leader_id, schedule, period, kind, description, created_at) VALUES
  ('base_27_analysis', 'BASE', 27, 'ANALYSIS', '분석', '분석', NULL, '미정', '방학', 'GENERAL', '데이터 분석 & 머신러닝', '2026-07-01'),
  ('base_27_vis', 'BASE', 27, 'VISUALIZATION', '시각화', '시각화', NULL, '미정', '방학', 'GENERAL', '데이터 시각화 & 대시보드', '2026-07-01'),
  ('base_27_eng', 'BASE', 27, 'ENGINEERING', '엔지니어링', '엔지니어링', NULL, '미정', '방학', 'GENERAL', '데이터 엔지니어링 & MLOps', '2026-07-01'),
  ('base_26_analysis', 'BASE', 26, 'ANALYSIS', '분석', '분석', NULL, '미정', '방학', 'GENERAL', '데이터 분석 & 머신러닝', '2025-07-01'),
  ('base_26_vis', 'BASE', 26, 'VISUALIZATION', '시각화', '시각화', NULL, '미정', '방학', 'GENERAL', '데이터 시각화 & 대시보드', '2025-07-01'),
  ('base_26_eng', 'BASE', 26, 'ENGINEERING', '엔지니어링', '엔지니어링', NULL, '미정', '방학', 'GENERAL', '데이터 엔지니어링 & MLOps', '2025-07-01');

INSERT INTO team_members (id, team_id, user_id, sort_order) VALUES
  ('base_27_analysis_u_28_01', 'base_27_analysis', 'u_28_01', 0),
  ('base_27_analysis_u_28_02', 'base_27_analysis', 'u_28_02', 1),
  ('base_27_analysis_u_28_11', 'base_27_analysis', 'u_28_11', 2),
  ('base_27_analysis_u_28_13', 'base_27_analysis', 'u_28_13', 3),
  ('base_27_analysis_u_27_02', 'base_27_analysis', 'u_27_02', 4),
  ('base_27_analysis_u_28_03', 'base_27_analysis', 'u_28_03', 5),
  ('base_27_vis_u_28_08', 'base_27_vis', 'u_28_08', 0),
  ('base_27_vis_u_28_09', 'base_27_vis', 'u_28_09', 1),
  ('base_27_vis_u_28_10', 'base_27_vis', 'u_28_10', 2),
  ('base_27_vis_u_27_01', 'base_27_vis', 'u_27_01', 3),
  ('base_27_vis_u_28_12', 'base_27_vis', 'u_28_12', 4),
  ('base_27_eng_u_28_04', 'base_27_eng', 'u_28_04', 0),
  ('base_27_eng_u_28_05', 'base_27_eng', 'u_28_05', 1),
  ('base_27_eng_u_28_06', 'base_27_eng', 'u_28_06', 2),
  ('base_27_eng_u_28_07', 'base_27_eng', 'u_28_07', 3),
  ('base_27_eng_u_27_03', 'base_27_eng', 'u_27_03', 4),
  ('base_26_analysis_u_26_01', 'base_26_analysis', 'u_26_01', 0),
  ('base_26_analysis_u_26_02', 'base_26_analysis', 'u_26_02', 1),
  ('base_26_analysis_u_25_01', 'base_26_analysis', 'u_25_01', 2),
  ('base_26_analysis_u_25_02', 'base_26_analysis', 'u_25_02', 3),
  ('base_26_vis_u_26_03', 'base_26_vis', 'u_26_03', 0),
  ('base_26_vis_u_25_03', 'base_26_vis', 'u_25_03', 1),
  ('base_26_vis_u_25_04', 'base_26_vis', 'u_25_04', 2),
  ('base_26_eng_u_26_04', 'base_26_eng', 'u_26_04', 0),
  ('base_26_eng_u_25_05', 'base_26_eng', 'u_25_05', 1),
  ('base_26_eng_u_25_06', 'base_26_eng', 'u_25_06', 2);

-- ── ADV 프로젝트 팀은 26기까지 만들어져 있다(27기 ADV 팀은 아직 개설 전) ─────────
UPDATE teams SET cohort = 26 WHERE group_type = 'ADV';

-- ─────────────────────────── 반기별 출결 회원 명단 ───────────────────────────
-- 기존 시드 팀도 반기를 직접 가리키게 정규화한다. ADV의 cohort는 회원 기수라 adv_term으로 변환한다.
UPDATE teams
   SET semester_cohort = CASE
     WHEN group_type = 'ADV' THEN COALESCE(
       (SELECT c.cohort FROM cohorts c WHERE c.adv_term = teams.cohort),
       (SELECT cohort FROM cohorts WHERE is_current = 1)
     )
     ELSE cohort
   END;

-- 지난 반기는 실제 팀 소속 이력으로 복원한다. 확정한 반기(진행·진행 예정)의 활동 기수 자동 등록은 파일 끝에서 한다.
-- 구분은 회원 기수로 정한다(반기의 BASE 기수 BASE, ADV 기수 ADV, 그 밖 COMPLETED). 병행 부문은 동아리원 명단 값을 복사한다.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role, parallel_track)
SELECT tm.user_id, ts.semester_cohort,
       CASE WHEN u.term = c.cohort THEN 'BASE' WHEN u.term = c.adv_term THEN 'ADV' ELSE 'COMPLETED' END,
       u.parallel_track
  FROM team_members tm
  JOIN team_semesters ts ON ts.team_id = tm.team_id
  JOIN users u ON u.id = tm.user_id
  JOIN cohorts c ON c.cohort = ts.semester_cohort
 WHERE ts.semester_cohort IS NOT NULL;

-- ── 반기 확정 때의 명단 자동 등록(ATT-82) ─────────────────────
-- 확정한 반기(진행 예정 DRAFT·진행 ACTIVE)는 BASE 기수의 활동 회원을 BASE로, ADV 기수의 활동 회원을 ADV로 명단에 넣는다.
-- 수료 기수 등 그 밖의 사람은 반기 관리 「명단 추가」로 더한다(ATT-19). 병행 부문은 비운다.
-- 회원 상태를 모두 정한 뒤에 돌리도록 파일 끝에 둔다. group-seed-dev.sql도 회원을 더한 뒤 같은 문장을 다시 돌린다.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT u.id, s.id, CASE WHEN u.term = s.base_term THEN 'BASE' ELSE 'ADV' END
  FROM activity_season s JOIN users u ON u.term IN (s.base_term, s.adv_term)
 WHERE s.status IN ('DRAFT', 'ACTIVE') AND u.club_status = 'ACTIVE' AND u.deleted_at IS NULL;

-- 스터디 계획 회차 예시. 기간 최소(방학 7, 학기 10) 이상에서 스터디마다 다르게 둔다.
-- 27기 방학 스터디는 모든 회차 확정이 끝난 예시라 7회차 그대로 둔다.
UPDATE teams SET planned_sessions = CASE id
    WHEN 'study_c' THEN 16
    WHEN 'study_d' THEN 12
    WHEN 'study_26b' THEN 14
    WHEN 'study_26c' THEN 10
  END
WHERE kind = 'GENERAL' AND id IN ('study_c', 'study_d', 'study_26b', 'study_26c');
