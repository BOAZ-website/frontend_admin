-- 임시 DB 시드: 회원(users)과 기수별 활동 명단(members). 사람은 모두 users 테이블을 기준으로 참조한다.
-- 반기 등록(member_enrollment)은 팀 소속을 읽어 만들므로 group-seed.sql에 둔다.

-- ── users ──────────────────────────────────────────────
INSERT INTO users (id, name, term, track) VALUES
  ('u_26_01', '남민서', 26, 'ENGINEERING'),
  ('u_26_02', '박서연', 26, 'ANALYSIS'),
  ('u_26_03', '최지우', 26, 'VISUALIZATION'),
  ('u_26_04', '김도현', 26, 'ENGINEERING'),
  ('u_27_01', '문지훈', 27, 'VISUALIZATION'),
  ('u_27_02', '고준서', 27, 'ANALYSIS'),
  ('u_27_03', '남소희', 27, 'ENGINEERING'),
  ('u_27_04', '도현진', 27, 'ANALYSIS'),
  ('u_27_05', '박성준', 27, 'ANALYSIS'),
  ('u_27_06', '송하늘', 27, 'VISUALIZATION'),
  ('u_27_07', '노유진', 27, 'VISUALIZATION'),
  ('u_27_08', '서진우', 27, 'VISUALIZATION'),
  ('u_27_09', '이지호', 27, 'ENGINEERING'),
  ('u_28_01', '김서하', 27, 'ANALYSIS'),
  ('u_28_02', '정채원', 27, 'ANALYSIS'),
  ('u_28_03', '오승현', 27, 'ANALYSIS'),
  ('u_28_04', '강태양', 27, 'ENGINEERING'),
  ('u_28_05', '이도현', 27, 'ENGINEERING'),
  ('u_28_06', '임수진', 27, 'ENGINEERING'),
  ('u_28_07', '백민혁', 27, 'ENGINEERING'),
  ('u_28_08', '최민혁', 27, 'VISUALIZATION'),
  ('u_28_09', '한예린', 27, 'VISUALIZATION'),
  ('u_28_10', '윤재혁', 27, 'VISUALIZATION'),
  ('u_28_11', '박지훈', 27, 'ANALYSIS'),
  ('u_28_12', '장나연', 27, 'VISUALIZATION'),
  ('u_28_13', '이민준', 27, 'ANALYSIS'),
  ('u_28_14', '마지원', 27, 'ANALYSIS'),
  ('u_28_15', '신유진', 27, 'ANALYSIS'),
  ('u_28_16', '안서연', 27, 'ANALYSIS'),
  ('u_28_17', '조민규', 27, 'ANALYSIS'),
  ('u_28_18', '원승민', 27, 'VISUALIZATION'),
  ('u_28_19', '배준호', 27, 'VISUALIZATION'),
  ('u_28_20', '권나현', 27, 'VISUALIZATION'),
  ('u_28_21', '하예원', 27, 'VISUALIZATION'),
  ('u_28_22', '박성훈', 27, 'ENGINEERING'),
  ('u_28_23', '류현우', 27, 'ENGINEERING'),
  ('u_28_24', '조영준', 27, 'ENGINEERING'),
  ('u_28_25', '황지수', 27, 'ENGINEERING'),
  ('u_28_26', '김민재', 27, 'ENGINEERING'),
  ('u_28_27', '최현우', 27, 'ENGINEERING'),
  -- 운영진 실제 명단(26·27기)에 있는 회원. 남민서(u_26_01)는 위에 이미 있다.
  ('u_26_05', '김윤서', 26, 'ANALYSIS'),
  ('u_26_06', '엄서희', 26, 'VISUALIZATION'),
  ('u_26_07', '강민석', 26, 'ENGINEERING'),
  ('u_26_08', '유현선', 26, 'ANALYSIS'),
  ('u_26_09', '임혜진', 26, 'VISUALIZATION'),
  ('u_26_10', '이주영', 26, 'ENGINEERING'),
  ('u_26_11', '김채우', 26, 'ANALYSIS'),
  ('u_26_12', '윤택한', 26, 'VISUALIZATION'),
  ('u_26_13', '손채민', 26, 'ENGINEERING'),
  ('u_26_14', '성유민', 26, 'ANALYSIS'),
  ('u_26_15', '정나리', 26, 'VISUALIZATION'),
  ('u_26_16', '박시은', 26, 'VISUALIZATION'),
  ('u_26_17', '김민정', 26, 'VISUALIZATION'),
  ('u_26_18', '양어진', 26, 'ANALYSIS'),
  ('u_26_19', '유하진', 26, 'ANALYSIS'),
  ('u_26_20', '장민주', 26, 'ENGINEERING'),
  ('u_26_21', '윤희원', 26, 'VISUALIZATION'),
  ('u_26_22', '문유하', 26, 'ANALYSIS'),
  ('u_26_23', '김대현', 26, 'ENGINEERING'),
  ('u_27_10', '진소현', 27, 'VISUALIZATION'),
  ('u_27_11', '박소현', 27, 'ENGINEERING'),
  ('u_27_12', '최효원', 27, 'ANALYSIS'),
  ('u_27_13', '이수빈', 27, 'VISUALIZATION'),
  ('u_27_14', '강신욱', 27, 'ENGINEERING'),
  ('u_27_15', '염지인', 27, 'ENGINEERING'),
  ('u_27_16', '유제명', 27, 'VISUALIZATION'),
  ('u_27_17', '정재훈', 27, 'ANALYSIS'),
  ('u_27_18', '최우성', 27, 'ENGINEERING'),
  ('u_27_19', '권준희', 27, 'ENGINEERING'),
  -- 대표진(25기).
  ('u_25_07', '문혁준', 25, 'ENGINEERING'),
  ('u_25_08', '우은비', 25, 'VISUALIZATION'),
  ('u_25_09', '최윤혁', 25, 'ANALYSIS'),
  -- 디자인팀·기획팀 27기. 황희수는 명단에 부문이 비어 있어 임시로 분석으로 둔다.
  ('u_27_20', '윤다정', 27, 'VISUALIZATION'),
  ('u_27_21', '진수영', 27, 'VISUALIZATION'),
  ('u_27_22', '신민아', 27, 'VISUALIZATION'),
  ('u_27_23', '홍예진', 27, 'ANALYSIS'),
  ('u_27_24', '황희수', 27, 'ANALYSIS'),
  ('u_27_25', '형지원', 27, 'ANALYSIS'),
  ('u_27_26', '전혜린', 27, 'ANALYSIS');

-- 행사 예시에서 쓰는 내부 회원 연락처도 users를 단일 원본으로 삼는다.
UPDATE users SET affiliation = '연세대학교', email = 'seoha.k@yonsei.ac.kr', phone = '01055198821' WHERE id = 'u_28_01';
UPDATE users SET affiliation = '한양대학교', email = 'chaewon.j@hanyang.ac.kr', phone = '01099201182' WHERE id = 'u_28_02';
UPDATE users SET affiliation = '서강대학교', email = 'seunghyun.o@sogang.ac.kr', phone = '01033784912' WHERE id = 'u_28_03';
UPDATE users SET affiliation = '서울대학교', email = 'taeyang.k@snu.ac.kr', phone = '01018294720' WHERE id = 'u_28_04';
UPDATE users SET affiliation = '서울대학교', email = 'dohyun.l@snu.ac.kr', phone = '01038192910' WHERE id = 'u_28_05';
UPDATE users SET affiliation = '연세대학교', email = 'sujin.l@yonsei.ac.kr', phone = '01088312940' WHERE id = 'u_28_06';
UPDATE users SET affiliation = '연세대학교', email = 'minhyuk.c@yonsei.ac.kr', phone = '01055127019' WHERE id = 'u_28_08';
UPDATE users SET affiliation = '이화여자대학교', email = 'yerin.h@ewha.ac.kr', phone = '01066293810' WHERE id = 'u_28_09';
UPDATE users SET affiliation = '성균관대학교', email = 'jaehyuk.y@skku.edu', phone = '01044901822' WHERE id = 'u_28_10';
UPDATE users SET affiliation = '서울대학교', email = 'minjun.l@snu.ac.kr', phone = '01038119021' WHERE id = 'u_28_13';
UPDATE users SET affiliation = '네이버', email = 'sunghoon.p@naver.com', phone = '01091824122' WHERE id = 'u_28_22';

-- members: 로그인 계정과 분리된 기수별 동아리원 명단
INSERT INTO members (id, user_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM users;

-- ── 지난 기수(26기) 스터디 아카이브 샘플 ─────────────────────
-- 활동 기수(teams.cohort)가 26인 팀과 그 팀의 1~8주차 출결. 지난 기수라 모든 주차가 제출·확인 완료 상태다.
INSERT INTO users (id, name, term, track) VALUES
  ('u_25_01', '이서준', 25, 'ANALYSIS'),
  ('u_25_02', '한지민', 25, 'ANALYSIS'),
  ('u_25_03', '오하린', 25, 'VISUALIZATION'),
  ('u_25_04', '윤재호', 25, 'VISUALIZATION'),
  ('u_25_05', '배수아', 25, 'ENGINEERING'),
  ('u_25_06', '조민재', 25, 'ENGINEERING');

-- ── 동아리원 관리 화면 예시 값 ─────────────────────────────
-- 탈동 명단 쪽 넘김(한 쪽 7명)을 볼 수 있게 탈동 회원을 더 넣는다. 팀·반기 명단·출결에는 넣지 않는다.
-- 25기 이하는 모두 수료로 두므로 26기로 넣는다.
INSERT INTO users (id, name, term, track) VALUES
  ('u_26_24', '김도윤', 26, 'ANALYSIS'),
  ('u_26_25', '서예린', 26, 'VISUALIZATION'),
  ('u_26_26', '임하준', 26, 'ENGINEERING'),
  ('u_26_27', '정유나', 26, 'ANALYSIS'),
  ('u_26_28', '홍지후', 26, 'VISUALIZATION'),
  ('u_26_29', '강서우', 26, 'ENGINEERING'),
  ('u_26_30', '문채원', 26, 'ANALYSIS');
-- 반기 명단에 없는 수료 회원. 반기 관리 「명단」에서 스터디에 참여할 수료 기수로 더해 볼 수 있게 어느 반기에도 등록하지 않는다.
-- 25기 이하는 아래에서 수료(COMPLETED)가 된다.
INSERT INTO users (id, name, term, track) VALUES
  ('u_24_01', '고은서', 24, 'ANALYSIS'),
  ('u_24_02', '노태윤', 24, 'VISUALIZATION'),
  ('u_24_03', '류시아', 24, 'ENGINEERING'),
  ('u_24_04', '마준혁', 24, 'ANALYSIS'),
  ('u_24_05', '변소율', 24, 'ENGINEERING');
-- 연락처가 없는 예시 회원에는 형식만 맞춘 임시 이메일·전화번호(하이픈 없는 숫자 11자리)를 채운다.
UPDATE users SET email = 'boaz.' || substr(id, 3) || '@example.com' WHERE email = '';
UPDATE users SET phone = printf('0100%03d%04d', term, rowid) WHERE phone = '';
-- 대학교는 소속(affiliation)에 학교 이름이 적힌 회원만 옮겨 채우고, 그 회원들에게 예시 전공을 넣는다.
UPDATE users SET university = affiliation WHERE affiliation LIKE '%대학교';
UPDATE users SET major = CASE id
  WHEN 'u_28_01' THEN '응용통계학과'
  WHEN 'u_28_02' THEN '컴퓨터소프트웨어학부'
  WHEN 'u_28_03' THEN '경제학과'
  WHEN 'u_28_04' THEN '컴퓨터공학부'
  WHEN 'u_28_05' THEN '산업공학과'
  WHEN 'u_28_06' THEN '컴퓨터과학과'
  WHEN 'u_28_08' THEN '정보산업공학과'
  WHEN 'u_28_09' THEN '통계학과'
  WHEN 'u_28_10' THEN '데이터사이언스융합전공'
  WHEN 'u_28_13' THEN '통계학과'
  ELSE major
END;
UPDATE users SET club_status = 'COMPLETED' WHERE term <= 25;
UPDATE users SET club_status = 'WITHDRAWN' WHERE id IN (
  'u_27_07', 'u_28_14',
  'u_26_24', 'u_26_25', 'u_26_26', 'u_26_27', 'u_26_28', 'u_26_29', 'u_26_30'
);
