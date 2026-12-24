-- 임시 DB 시드: 모집 공고, 지원서 문항, 지원자, 사전 알림 신청.

-- ─────────────────────────── 리크루팅 ───────────────────────────
-- 28기 공고(1번)에는 문항 6개와 지원자 3명이 있고, 27기 공고(2번)에는 문항·지원자가 없다(삭제할 수 있는 공고).
-- 29기 공고(3번)는 모집 중 화면을 보려고 넣은 예시다. 접수 기간·일정을 DB를 만드는 날 기준으로 잡아(접수 시작 10일 뒤, 마감 20일 전)
-- 언제 띄워도 모집 중으로 보인다. 문항은 28기 문항을 그대로 복사하고 지원자는 없다.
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

INSERT INTO application_question (id, recruitment_id, label, category, type, content, description, limit_length, metadata, order_num, is_required) VALUES
  (1, 1, '공통1', 'COMMON', 'TEXT', 'BOAZ에 지원하게 된 동기와 입부 후 활동 목표를 구체적으로 서술해 주세요.', NULL, 800, NULL, 1, 1),
  (2, 1, '공통2', 'COMMON', 'TEXT', '협업 또는 팀 프로젝트 과정에서 발생한 의견 충돌이나 어려움을 주도적으로 해결한 경험을 작성해 주세요.', NULL, 800, NULL, 2, 1),
  -- 표 형식: rows는 답할 항목, columns는 항목마다 고를 선택지다(공식 사이트 지원서 table-question). multiple이면 여러 개를 고른다.
  (3, 1, '분석1', 'ANALYSIS', 'TABLE', '다음 도구를 어디에서 다뤄 보았는지 모두 골라 주세요.', '다뤄 본 적이 없는 도구는 비워 두세요.', NULL,
   '{"multiple":true,"columns":["수업","개인 공부","프로젝트"],"rows":["Python","SQL","R"]}', 1, 1),
  (4, 1, '분석2', 'ANALYSIS', 'TEXT', '머신러닝/딥러닝 모델링 프로젝트 중 가설 설정부터 성능 검증까지의 전 과정을 구체적으로 설명해 주세요.', NULL, 1000, NULL, 2, 1),
  (5, 1, '엔지니어링1', 'ENGINEERING', 'TEXT', '데이터 파이프라인 구축 또는 백엔드/클라우드 인프라 운영 경험을 기술해 주세요.', NULL, 1000, NULL, 1, 1),
  (6, 1, '시각화1', 'VISUALIZATION', 'TEXT', '데이터를 효과적으로 전달하기 위해 UI/UX 또는 대시보드를 직접 기획/개발한 경험을 기술해 주세요.', NULL, 1000, NULL, 1, 1);
INSERT INTO application_question (recruitment_id, label, category, type, content, description, limit_length, metadata, order_num, is_required)
  SELECT 3, label, category, type, content, description, limit_length, metadata, order_num, is_required
    FROM application_question WHERE recruitment_id = 1 ORDER BY id;

-- 지원자 3명(분석·엔지니어링·시각화 한 명씩). 분석2(4번) 문항에는 아직 답변이 없다(삭제할 수 있는 문항).
INSERT INTO applicant (id, recruitment_id) VALUES (1, 1), (2, 1), (3, 1);
INSERT INTO applicant_answer (applicant_id, question_id) VALUES
  (1, 1), (1, 2), (1, 3),
  (2, 1), (2, 2), (2, 5),
  (3, 1), (3, 2), (3, 6);

INSERT INTO subscription (id, email, created_at) VALUES
  (1, 'subscriber01@example.com', '2026-07-25T14:20:00'),
  (2, 'subscriber02@example.com', '2026-07-28T19:10:00'),
  (3, 'subscriber03@example.com', '2026-07-30T11:45:00'),
  (4, 'subscriber04@example.com', '2026-08-01T09:15:00'),
  (5, 'subscriber05@example.com', '2026-08-02T16:30:00');
