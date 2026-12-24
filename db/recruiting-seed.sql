-- 임시 DB 시드: 모집 공고, 지원서 문항, 지원자, 서류 평가, 사전 알림 신청.

-- ─────────────────────────── 리크루팅 ───────────────────────────
-- 28기 공고(1번)에는 문항 9개와 지원자 6명이 있고, 27기 공고(2번)에는 문항·지원자가 없다(삭제할 수 있는 공고).
-- 29기 공고(3번)는 모집 중 화면을 보려고 넣은 예시다. 접수 기간·일정을 DB를 만드는 날 기준으로 잡아(접수 시작 10일 뒤, 마감 20일 전)
-- 언제 띄워도 모집 중으로 보인다. 문항은 6개이고 지원자는 없다(답변이 없어 삭제할 수 있는 문항).
-- 홍보 책자(brochure_url)는 실제 운영처럼 구글 드라이브 공유 링크 형식의 예시 주소를 넣는다(열리는 파일은 없음).
INSERT INTO recruitment (id, term, start_date, end_date, schedule, brochure_url) VALUES
  (3, 29, date('now', 'localtime', '-10 days') || 'T00:00:00', date('now', 'localtime', '+20 days') || 'T23:59:59',
   '[{"step":"서류 모집","start":"' || date('now', 'localtime', '-10 days') || '","end":"' || date('now', 'localtime', '+20 days') || '","sequence":1},{"step":"서류 합격 발표","start":"' || date('now', 'localtime', '+23 days') || '","end":"' || date('now', 'localtime', '+23 days') || '","sequence":2},{"step":"면접","start":"' || date('now', 'localtime', '+25 days') || '","end":"' || date('now', 'localtime', '+28 days') || '","sequence":3},{"step":"최종 합격 발표","start":"' || date('now', 'localtime', '+30 days') || '","end":"' || date('now', 'localtime', '+30 days') || '","sequence":4},{"step":"OT","start":"' || date('now', 'localtime', '+44 days') || '","end":"' || date('now', 'localtime', '+44 days') || '","sequence":5},{"step":"컨퍼런스","start":"' || date('now', 'localtime', '+58 days') || '","end":"' || date('now', 'localtime', '+58 days') || '","sequence":6}]',
   'https://drive.google.com/file/d/1BoAz29BrochureExampleFileId0000/view?usp=sharing'),
  (1, 28, '2026-08-01T00:00:00', '2026-08-25T23:59:59',
   '[{"step":"서류 모집","start":"2026-08-01","end":"2026-08-25","sequence":1},{"step":"서류 합격 발표","start":"2026-08-28","end":"2026-08-28","sequence":2},{"step":"면접","start":"2026-08-30","end":"2026-09-02","sequence":3},{"step":"최종 합격 발표","start":"2026-09-04","end":"2026-09-04","sequence":4},{"step":"OT","start":"2026-09-18","end":"2026-09-18","sequence":5},{"step":"컨퍼런스","start":"2026-10-02","end":"2026-10-02","sequence":6}]',
   'https://drive.google.com/file/d/1BoAz28BrochureExampleFileId0000/view?usp=sharing'),
  (2, 27, '2026-01-05T00:00:00', '2026-01-28T23:59:59',
   '[{"step":"서류 모집","start":"2026-01-05","end":"2026-01-28","sequence":1},{"step":"서류 합격 발표","start":"2026-01-31","end":"2026-01-31","sequence":2},{"step":"면접","start":"2026-02-02","end":"2026-02-05","sequence":3},{"step":"최종 합격 발표","start":"2026-02-07","end":"2026-02-07","sequence":4},{"step":"OT","start":"2026-02-21","end":"2026-02-21","sequence":5},{"step":"컨퍼런스","start":"2026-03-07","end":"2026-03-07","sequence":6}]',
   NULL);

-- 28기 문항. {Track}은 조회할 때 지원서 부문 이름으로 바뀐다. 공통 문항이 먼저 보이도록 부문 문항의 순서 번호는 10부터 쓴다.
-- 표 형식: rows는 답할 항목, columns는 항목마다 고를 선택지다(공식 사이트 지원서 table-question). multiple이면 여러 개를 고른다.
INSERT INTO application_question (id, recruitment_id, label, category, type, content, description, limit_length, metadata, order_num, is_required) VALUES
  (1, 1, '공통0', 'COMMON', 'TEXT', '면접 가능 일정을 선택해 주세요.', NULL, 800, NULL, 1, 1),
  (2, 1, '공통1', 'COMMON', 'TEXT', '자기소개와 BOAZ에 지원한 동기를 서술해주세요.', NULL, 800, NULL, 2, 1),
  (3, 1, '공통2', 'COMMON', 'TEXT', 'BOAZ {Track} 부문에서 활동하며 이루고 싶은 목표와, 그 목표를 위해 한 학기 동안 투자할 수 있는 시간을 구체적으로 작성해 주세요.', NULL, 800, NULL, 3, 1),
  (10, 1, '분석1', 'ANALYSIS', 'TABLE', '데이터 분석 관련 주요 기술 스택과 활용 경험', NULL, NULL, '{"multiple":true,"columns":["수업","개인 공부","프로젝트"],"rows":["Python","SQL","통계"]}', 10, 1),
  (11, 1, '분석2', 'ANALYSIS', 'TEXT', '[데이터 분석] 가설을 세우고 통계적 검정 또는 모델링으로 검증한 경험을 작성해 주세요.', NULL, 1000, NULL, 11, 1),
  (20, 1, '시각화1', 'VISUALIZATION', 'TABLE', '데이터 시각화 관련 도구와 활용 경험', NULL, NULL, '{"multiple":true,"columns":["수업","개인 공부","프로젝트"],"rows":["Tableau","D3.js","Figma"]}', 20, 1),
  (21, 1, '시각화2', 'VISUALIZATION', 'TEXT', '[데이터 시각화] 대시보드나 시각화 결과물로 의사결정을 도운 경험을 작성해 주세요.', NULL, 1000, NULL, 21, 1),
  (30, 1, '엔지니어링1', 'ENGINEERING', 'TABLE', '엔지니어링 관련 주요 기술 스택 및 프로젝트 활용 경험', NULL, NULL, '{"multiple":true,"columns":["수업","개인 공부","프로젝트"],"rows":["Kafka","Spark / PySpark","Docker / Kubernetes"]}', 30, 1),
  (31, 1, '엔지니어링2', 'ENGINEERING', 'TEXT', '[엔지니어링] RDBMS/NoSQL 모델링 또는 분산 데이터 파이프라인(Kafka, Spark 등) 구축 및 인프라 운용 경험을 작성해 주세요.', NULL, 1000, NULL, 31, 1);

-- 29기 문항.
INSERT INTO application_question (id, recruitment_id, label, category, type, content, description, limit_length, metadata, order_num, is_required) VALUES
  (41, 3, '공통1', 'COMMON', 'TEXT', 'BOAZ에 지원하게 된 동기와 입부 후 활동 목표를 구체적으로 서술해 주세요.', NULL, 800, NULL, 1, 1),
  (42, 3, '공통2', 'COMMON', 'TEXT', '협업 또는 팀 프로젝트 과정에서 발생한 의견 충돌이나 어려움을 주도적으로 해결한 경험을 작성해 주세요.', NULL, 800, NULL, 2, 1),
  (43, 3, '분석1', 'ANALYSIS', 'TABLE', '다음 도구를 어디에서 다뤄 보았는지 모두 골라 주세요.', '다뤄 본 적이 없는 도구는 비워 두세요.', NULL,
   '{"multiple":true,"columns":["수업","개인 공부","프로젝트"],"rows":["Python","SQL","R"]}', 1, 1),
  (44, 3, '분석2', 'ANALYSIS', 'TEXT', '머신러닝/딥러닝 모델링 프로젝트 중 가설 설정부터 성능 검증까지의 전 과정을 구체적으로 설명해 주세요.', NULL, 1000, NULL, 2, 1),
  (45, 3, '엔지니어링1', 'ENGINEERING', 'TEXT', '데이터 파이프라인 구축 또는 백엔드/클라우드 인프라 운영 경험을 기술해 주세요.', NULL, 1000, NULL, 1, 1),
  (46, 3, '시각화1', 'VISUALIZATION', 'TEXT', '데이터를 효과적으로 전달하기 위해 UI/UX 또는 대시보드를 직접 기획/개발한 경험을 기술해 주세요.', NULL, 1000, NULL, 1, 1);

-- 지원자의 소셜 로그인 계정(users). 부원으로 등록하기 전이라 개인정보 칸은 비어 있다(백엔드 erd/user.md).
INSERT INTO users (id, provider, provider_id, member_type) VALUES
  (955, 'kakao', 'applicant-955', 'OUTSIDER'),
  (956, 'kakao', 'applicant-956', 'OUTSIDER'),
  (957, 'kakao', 'applicant-957', 'OUTSIDER'),
  (958, 'kakao', 'applicant-958', 'OUTSIDER'),
  (959, 'kakao', 'applicant-959', 'OUTSIDER'),
  (960, 'kakao', 'applicant-960', 'OUTSIDER');

-- 28기 지원자 6명(엔지니어링 4명 중 1명은 임시저장, 분석 1명, 시각화 1명).
INSERT INTO applicants (id, recruitment_id, user_id, status, track, name, email, phone, university, major, minor_double_major, last_semester, military_status, birth_date, graduation_date, grad_school_plan, final_decision, submitted_at) VALUES
  (101, 1, 955, 'SUBMITTED', 'ENGINEERING', '조은결', 'eungyeol.jo@example.com', '01000000011', '서울대학교', '컴퓨터공학과', '["통계학 (복수전공)"]', 6, 'COMPLETED', '2002-05-14', '2028-02', 0, 'PASS', '2026-08-15T19:20:00'),
  (102, 1, 956, 'SUBMITTED', 'ENGINEERING', '배성윤', 'seongyun.bae@example.com', '01000000012', '고려대학교', '컴퓨터학과', '[]', 7, 'COMPLETED', '2001-08-20', '2027-08', 1, 'PENDING', '2026-08-16T10:15:00'),
  (103, 1, 957, 'SUBMITTED', 'ENGINEERING', '이지원', 'jiwon.lee@example.com', '01000000013', '서울대학교', '전기정보공학부', '[]', 5, 'NOT_APPLICABLE', '2003-02-11', '2028-02', 0, 'PENDING', '2026-08-16T11:30:00'),
  (104, 1, 958, 'SUBMITTED', 'ANALYSIS', '유가은', 'gaeun.yu@example.com', '01000000014', '연세대학교', '경영학과', '["응용통계학"]', 6, 'NOT_APPLICABLE', '2002-09-22', '2027-08', 1, 'PASS', '2026-08-16T11:30:00'),
  (105, 1, 959, 'SUBMITTED', 'VISUALIZATION', '민지후', 'jihu.min@example.com', '01000000015', '연세대학교', '산업공학과', '["시각디자인"]', 8, 'COMPLETED', '2001-11-03', '2027-02', 0, 'PENDING', '2026-08-16T14:00:00'),
  (106, 1, 960, 'DRAFT', 'ENGINEERING', '한소희', 'sohee.han@example.com', '01000000016', '고려대학교', NULL, '[]', NULL, 'NOT_APPLICABLE', '2004-03-12', NULL, 0, 'PENDING', NULL);

-- 103번 지원자는 답변이 없고, 다른 지원자도 일부 문항만 답했다.
INSERT INTO applicant_answer (applicant_id, question_id, answer_text, answer_json) VALUES
  (101, 1, '7월 4일(토) 13:00~15:00, 11:00~13:00 / 7월 5일(일) 13:00~15:00', NULL),
  (101, 2, '저는 시스템 인프라를 직접 구성하고 운영하며 동작 원리를 파고드는 것을 즐깁니다.

AIOps 플랫폼을 개발하며 실시간 분산 파이프라인의 안정성이 서비스의 생명임을 배웠고, BOAZ에서 대규모 트래픽을 다루는 엔지니어들과 함께 성장하고 싶습니다.', NULL),
  (101, 3, '스트리밍 파이프라인을 처음부터 끝까지 설계해 보는 것이 목표입니다.
학기 중에는 주 10시간, 방학에는 주 20시간을 투자할 수 있습니다.', NULL),
  (101, 30, NULL, '{"Kafka": "3노드 클러스터 구축, 파티셔닝 최적화 (숙련도: 상)", "Spark / PySpark": "대규모 배치 데이터 집계 파이프라인 구축 (숙련도: 중)", "Docker / Kubernetes": "컨테이너 오케스트레이션 및 모니터링 구성 (숙련도: 중)"}'),
  (101, 31, 'Kafka 3노드 클러스터를 기반으로 분당 5만 건의 로그를 Elasticsearch로 색인하는 실시간 파이프라인을 구축했습니다.

처음에는 Consumer 지연이 피크 시간마다 10분 이상 쌓였습니다. 원인을 추적해 보니 파티션 수가 Consumer 수보다 적어 일부 Consumer가 놀고 있었고, Batch Size가 작아 네트워크 왕복이 지나치게 많았습니다.

파티션을 12개로 늘려 Consumer 그룹을 재분배하고, Batch Size와 linger.ms를 조정해 지연을 30초 이내로 줄였습니다. 이후 Grafana 대시보드로 지연 지표를 상시 확인하도록 운영 절차를 바꿨습니다.', NULL),
  (102, 2, '분산 스토리지 시스템 최적화 연구에 깊은 관심이 있습니다.', NULL),
  (102, 31, 'Spark 배치 집계 파이프라인의 셔플 단계를 줄여 실행 시간을 40% 단축한 프로젝트를 완수했습니다.', NULL),
  (104, 1, '7월 5일(일) 11:00~13:00', NULL),
  (104, 2, '데이터 기반의 그로스 실험과 비즈니스 인사이트 도출을 전공했습니다.', NULL),
  (104, 3, '분석 부문에서 실험 설계와 인과 추론을 깊이 공부하고 싶습니다. 주 12시간 정도 투자할 수 있습니다.', NULL),
  (104, 10, NULL, '{"Python": "pandas, scikit-learn으로 전처리와 모델링 (숙련도: 상)", "SQL": "윈도 함수와 CTE로 지표 집계 (숙련도: 중)", "통계": "가설 검정, 회귀 분석 수업 수강"}'),
  (104, 11, '이커머스 결제 전환율 개선을 위해 결제 버튼 문구 A/B 테스트를 설계했습니다.
표본 크기를 사전에 계산하고, 2주간 실험해 전환율이 1.8%p 오른 것을 확인했습니다.
이어서 LightGBM으로 고객 이탈 예측 모델을 만들어 재방문 쿠폰 대상 선정에 활용했습니다.', NULL),
  (105, 1, '7월 4일(토) 11:00~13:00', NULL),
  (105, 2, '복잡한 데이터를 한눈에 읽히는 화면으로 바꾸는 일에 보람을 느낍니다.', NULL),
  (105, 20, NULL, '{"Tableau": "매출 대시보드 제작 및 사내 배포 (숙련도: 상)", "D3.js": "인터랙티브 지도 시각화 (숙련도: 중)", "Figma": "대시보드 화면 설계"}'),
  (105, 21, '학과 행정 데이터를 Tableau 대시보드로 정리해, 수강 신청 기간의 강의실 배정 문제를 한 화면에서 확인할 수 있게 했습니다.', NULL),
  (106, 1, '7월 4일(토) 13:00~15:00', NULL);

-- 서류 평가. 평가한 사람은 운영진 계정(db/admin-seed.sql)이고, 평가하지 않은 운영진은 줄이 없다.
INSERT INTO applicant_eval (applicant_id, admin_id, decision, score, memo, interview_question) VALUES
  (101, 9, 'HOLD', 8, 'AIOps 실시간 파이프라인 경험 우수. 트래픽 장애 대응 확인 필요', 'Kafka 파티션 분배 전략 및 트래픽 폭증 시 데이터 유실 방지 아키텍처는?'),
  (101, 34, 'PASS', 9, '카프카 파티셔닝 이해도 매우 높음', 'Elasticsearch 인덱스 설계 시 샤드(Shard) 수 결정 기준은?'),
  (101, 5, 'PASS', 6, '성실하게 서류 작성함', NULL),
  (104, 9, 'PASS', 9, '비즈니스 인사이트 및 그로스 분석 경험 우수', 'A/B 테스트 시 p-value 해석과 표본 크기 산정 기준은?'),
  (104, 4, 'PASS', 9, '통계적 가설 검증과 모델링 기초 탄탄함', NULL),
  (104, 14, 'PASS', 9, '포트폴리오 완성도 최상', NULL);

INSERT INTO subscription (id, email, created_at) VALUES
  (1, 'subscriber01@example.com', '2026-07-25T14:20:00'),
  (2, 'subscriber02@example.com', '2026-07-28T19:10:00'),
  (3, 'subscriber03@example.com', '2026-07-30T11:45:00'),
  (4, 'subscriber04@example.com', '2026-08-01T09:15:00'),
  (5, 'subscriber05@example.com', '2026-08-02T16:30:00');
