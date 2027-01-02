-- 임시 DB 시드: 회원(member)과 기수·부문 이력(member_history). 사람은 모두 member 표를 기준으로 참조한다.
-- 기본 시드의 회원은 27기까지라 승격 원본 계정(source_user_id)이 없고, users 행도 넣지 않는다(백엔드 erd/member.md의 백필 기준).
-- 반기 등록(member_enrollment)은 팀 소속을 읽어 만들므로 group-seed.sql에 둔다.

-- ── member ─────────────────────────────────────────────
INSERT INTO member (id, name, term, track) VALUES
  (15, '남민서', 26, 'ENGINEERING'),
  (16, '박서연', 26, 'ANALYSIS'),
  (17, '최지우', 26, 'VISUALIZATION'),
  (18, '김도현', 26, 'ENGINEERING'),
  (45, '문지훈', 27, 'VISUALIZATION'),
  (46, '고준서', 27, 'ANALYSIS'),
  (47, '남소희', 27, 'ENGINEERING'),
  (48, '도현진', 27, 'ANALYSIS'),
  (49, '박성준', 27, 'ANALYSIS'),
  (50, '송하늘', 27, 'VISUALIZATION'),
  (51, '노유진', 27, 'VISUALIZATION'),
  (52, '서진우', 27, 'VISUALIZATION'),
  (53, '이지호', 27, 'ENGINEERING'),
  (71, '김서하', 27, 'ANALYSIS'),
  (72, '정채원', 27, 'ANALYSIS'),
  (73, '오승현', 27, 'ANALYSIS'),
  (74, '강태양', 27, 'ENGINEERING'),
  (75, '이도현', 27, 'ENGINEERING'),
  (76, '임수진', 27, 'ENGINEERING'),
  (77, '백민혁', 27, 'ENGINEERING'),
  (78, '최민혁', 27, 'VISUALIZATION'),
  (79, '한예린', 27, 'VISUALIZATION'),
  (80, '윤재혁', 27, 'VISUALIZATION'),
  (81, '박지훈', 27, 'ANALYSIS'),
  (82, '장나연', 27, 'VISUALIZATION'),
  (83, '이민준', 27, 'ANALYSIS'),
  (84, '마지원', 27, 'ANALYSIS'),
  (85, '신유진', 27, 'ANALYSIS'),
  (86, '안서연', 27, 'ANALYSIS'),
  (87, '조민규', 27, 'ANALYSIS'),
  (88, '원승민', 27, 'VISUALIZATION'),
  (89, '배준호', 27, 'VISUALIZATION'),
  (90, '권나현', 27, 'VISUALIZATION'),
  (91, '하예원', 27, 'VISUALIZATION'),
  (92, '박성훈', 27, 'ENGINEERING'),
  (93, '류현우', 27, 'ENGINEERING'),
  (94, '조영준', 27, 'ENGINEERING'),
  (95, '황지수', 27, 'ENGINEERING'),
  (96, '김민재', 27, 'ENGINEERING'),
  (97, '최현우', 27, 'ENGINEERING'),
  -- 운영진 실제 명단(26·27기)에 있는 회원. 남민서(id 15)는 위에 이미 있다.
  (19, '김윤서', 26, 'ANALYSIS'),
  (20, '엄서희', 26, 'VISUALIZATION'),
  (21, '강민석', 26, 'ENGINEERING'),
  (22, '유현선', 26, 'ANALYSIS'),
  (23, '임혜진', 26, 'VISUALIZATION'),
  (24, '이주영', 26, 'ENGINEERING'),
  (25, '김채우', 26, 'ANALYSIS'),
  (26, '윤택한', 26, 'VISUALIZATION'),
  (27, '손채민', 26, 'ENGINEERING'),
  (28, '성유민', 26, 'ANALYSIS'),
  (29, '정나리', 26, 'VISUALIZATION'),
  (30, '박시은', 26, 'VISUALIZATION'),
  (31, '김민정', 26, 'VISUALIZATION'),
  (32, '양어진', 26, 'ANALYSIS'),
  (33, '유하진', 26, 'ANALYSIS'),
  (34, '장민주', 26, 'ENGINEERING'),
  (35, '윤희원', 26, 'VISUALIZATION'),
  (36, '문유하', 26, 'ANALYSIS'),
  (37, '김대현', 26, 'ENGINEERING'),
  (54, '진소현', 27, 'VISUALIZATION'),
  (55, '박소현', 27, 'ENGINEERING'),
  (56, '최효원', 27, 'ANALYSIS'),
  (57, '이수빈', 27, 'VISUALIZATION'),
  (58, '강신욱', 27, 'ENGINEERING'),
  (59, '염지인', 27, 'ENGINEERING'),
  (60, '유제명', 27, 'VISUALIZATION'),
  (61, '정재훈', 27, 'ANALYSIS'),
  (62, '최우성', 27, 'ENGINEERING'),
  (63, '권준희', 27, 'ENGINEERING'),
  -- 대표진(25기).
  (12, '문혁준', 25, 'ENGINEERING'),
  (13, '우은비', 25, 'VISUALIZATION'),
  (14, '최윤혁', 25, 'ANALYSIS'),
  -- 디자인팀·기획팀 27기. 황희수는 명단에 부문이 비어 있어 임시로 분석으로 둔다.
  (64, '윤다정', 27, 'VISUALIZATION'),
  (65, '진수영', 27, 'VISUALIZATION'),
  (66, '신민아', 27, 'VISUALIZATION'),
  (67, '홍예진', 27, 'ANALYSIS'),
  (68, '황희수', 27, 'ANALYSIS'),
  (69, '형지원', 27, 'ANALYSIS'),
  (70, '전혜린', 27, 'ANALYSIS');

-- 행사 예시에서 쓰는 내부 회원 연락처도 member를 단일 원본으로 삼는다.
UPDATE member SET affiliation = '연세대학교', email = 'seoha.k@example.com', phone = '01055198821' WHERE id = 71;
UPDATE member SET affiliation = '한양대학교', email = 'chaewon.j@example.com', phone = '01099201182' WHERE id = 72;
UPDATE member SET affiliation = '서강대학교', email = 'seunghyun.o@example.com', phone = '01033784912' WHERE id = 73;
UPDATE member SET affiliation = '서울대학교', email = 'taeyang.k@example.com', phone = '01018294720' WHERE id = 74;
UPDATE member SET affiliation = '서울대학교', email = 'dohyun.l@example.com', phone = '01038192910' WHERE id = 75;
UPDATE member SET affiliation = '연세대학교', email = 'sujin.l@example.com', phone = '01088312940' WHERE id = 76;
UPDATE member SET affiliation = '연세대학교', email = 'minhyuk.c@example.com', phone = '01055127019' WHERE id = 78;
UPDATE member SET affiliation = '이화여자대학교', email = 'yerin.h@example.com', phone = '01066293810' WHERE id = 79;
UPDATE member SET affiliation = '성균관대학교', email = 'jaehyuk.y@example.com', phone = '01044901822' WHERE id = 80;
UPDATE member SET affiliation = '서울대학교', email = 'minjun.l@example.com', phone = '01038119021' WHERE id = 83;
UPDATE member SET affiliation = '네이버', email = 'sunghoon.p@example.com', phone = '01091824122' WHERE id = 92;

-- member_history: 회원의 기수·부문 이력
INSERT INTO member_history (id, member_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM member;

-- ── 지난 기수(26기) 스터디 아카이브 샘플 ─────────────────────
-- 26-1 반기에 활동한 회원. 팀과 1~8주차 출결은 group-seed.sql, attendance-seed.sql에 있다. 지난 기수라 모든 주차가 제출·확인 완료 상태다.
INSERT INTO member (id, name, term, track) VALUES
  (6, '이서준', 25, 'ANALYSIS'),
  (7, '한지민', 25, 'ANALYSIS'),
  (8, '오하린', 25, 'VISUALIZATION'),
  (9, '윤재호', 25, 'VISUALIZATION'),
  (10, '배수아', 25, 'ENGINEERING'),
  (11, '조민재', 25, 'ENGINEERING');

-- ── 동아리원 관리 화면 예시 값 ─────────────────────────────
-- 탈동 명단 쪽 넘김(한 쪽 7명)을 볼 수 있게 탈동 회원을 더 넣는다. 팀·반기 명단·출결에는 넣지 않는다.
-- 25기 이하는 모두 수료로 두므로 26기로 넣는다.
INSERT INTO member (id, name, term, track) VALUES
  (38, '김도윤', 26, 'ANALYSIS'),
  (39, '서예린', 26, 'VISUALIZATION'),
  (40, '임하준', 26, 'ENGINEERING'),
  (41, '정유나', 26, 'ANALYSIS'),
  (42, '홍지후', 26, 'VISUALIZATION'),
  (43, '강서우', 26, 'ENGINEERING'),
  (44, '문채원', 26, 'ANALYSIS');
-- 반기 명단에 없는 수료 회원. 반기 관리 「명단」에서 스터디에 참여할 수료 기수로 더해 볼 수 있게 어느 반기에도 등록하지 않는다.
-- 25기 이하는 아래에서 수료(COMPLETED)가 된다.
INSERT INTO member (id, name, term, track) VALUES
  (1, '고은서', 24, 'ANALYSIS'),
  (2, '노태윤', 24, 'VISUALIZATION'),
  (3, '류시아', 24, 'ENGINEERING'),
  (4, '마준혁', 24, 'ANALYSIS'),
  (5, '변소율', 24, 'ENGINEERING');
-- 연락처가 없는 예시 회원에는 형식만 맞춘 임시 이메일·전화번호(하이픈 없는 숫자 11자리)를 채운다.
UPDATE member SET email = 'boaz.' || id || '@example.com' WHERE email = '';
UPDATE member SET phone = printf('0100%03d%04d', term, id) WHERE phone = '';
-- 대학교는 소속(affiliation)에 학교 이름이 적힌 회원만 옮겨 채우고, 그 회원들에게 예시 전공을 넣는다.
UPDATE member SET university = affiliation WHERE affiliation LIKE '%대학교';
UPDATE member SET major = CASE id
  WHEN 71 THEN '응용통계학과'
  WHEN 72 THEN '컴퓨터소프트웨어학부'
  WHEN 73 THEN '경제학과'
  WHEN 74 THEN '컴퓨터공학부'
  WHEN 75 THEN '산업공학과'
  WHEN 76 THEN '컴퓨터과학과'
  WHEN 78 THEN '정보산업공학과'
  WHEN 79 THEN '통계학과'
  WHEN 80 THEN '데이터사이언스융합전공'
  WHEN 83 THEN '통계학과'
  ELSE major
END;
UPDATE member SET status = 'COMPLETED' WHERE term <= 25;
UPDATE member SET status = 'WITHDRAWN' WHERE id IN (
  51, 84,
  38, 39, 40, 41, 42, 43, 44
);
