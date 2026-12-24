-- 개발용 시드: 개발용 계정의 회원, 28기 회원, 명단 추가 후보 회원, 스터디 점수 예시 회원과 그 반기 등록.
-- 확정 자동 등록(ATT-82)은 26-2 스터디 예시를 만든 뒤에 돌려야 해서 group-seed-dev.sql 끝에 둔다.

--1. 회원 정보 생성(test_user는 이름, boaz_dev_all은 id)
INSERT INTO users (id, name, term, track, club_role)
VALUES ('u_dev_full_access', 'test_user', '27','ENGINEERING', 'OPERATOR');

-- 28기 회원(가짜 이름). 분석 부문 회원은 화면에서 'AI'로 보인다.
INSERT INTO users (id, name, term, track) VALUES
  ('u_dev28_01', '김하린', 28, 'ANALYSIS'),
  ('u_dev28_02', '이준서', 28, 'ANALYSIS'),
  ('u_dev28_03', '박소율', 28, 'ANALYSIS'),
  ('u_dev28_04', '최윤호', 28, 'VISUALIZATION'),
  ('u_dev28_05', '정다온', 28, 'VISUALIZATION'),
  ('u_dev28_06', '한지율', 28, 'ENGINEERING'),
  ('u_dev28_07', '오시우', 28, 'ENGINEERING');
INSERT INTO members (id, user_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM users WHERE id LIKE 'u_dev28_%';

-- 25-2 반기 명단: 25기는 BASE, 24기는 ADV.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role, parallel_track)
SELECT u.id, 25, CASE WHEN u.term = 25 THEN 'BASE' ELSE 'ADV' END, u.parallel_track
  FROM users u WHERE u.term IN (24, 25);

-- 회원 예시(가짜 이름): 28·26·23기 15명씩, 27기 20명. 23기는 수료 회원(club_status=COMPLETED)이다.
-- 활동 회원은 group-seed-dev.sql 끝의 확정 자동 등록(ATT-82)으로 BASE·ADV 기수인 반기 명단에 들어가고, 그 밖의 반기에서는 명단 추가 후보가 된다.
--   26-2(BASE 27기·ADV 26기): 27·26기는 명단에 있고, 28기·23기가 후보
--   27-1(BASE 28기·ADV 27기): 28·27기는 명단에 있고, 26기·23기가 후보
INSERT INTO users (id, name, term, track) VALUES
  ('u_dev_add_27_01', '문가온', 27, 'ANALYSIS'),
  ('u_dev_add_27_02', '배새봄', 27, 'VISUALIZATION'),
  ('u_dev_add_27_03', '백별하', 27, 'ENGINEERING'),
  ('u_dev_add_27_04', '허솔빈', 27, 'ANALYSIS'),
  ('u_dev_add_27_05', '남보람', 27, 'VISUALIZATION'),
  ('u_dev_add_27_06', '노로운', 27, 'ENGINEERING'),
  ('u_dev_add_27_07', '곽한결', 27, 'ANALYSIS'),
  ('u_dev_add_27_08', '성라희', 27, 'VISUALIZATION'),
  ('u_dev_add_27_09', '차다인', 27, 'ENGINEERING'),
  ('u_dev_add_27_10', '변이든', 27, 'ANALYSIS'),
  ('u_dev_add_27_11', '문라희', 27, 'VISUALIZATION'),
  ('u_dev_add_27_12', '배다인', 27, 'ENGINEERING'),
  ('u_dev_add_27_13', '백이든', 27, 'ANALYSIS'),
  ('u_dev_add_27_14', '허가온', 27, 'VISUALIZATION'),
  ('u_dev_add_27_15', '남새봄', 27, 'ENGINEERING'),
  ('u_dev_add_27_16', '노별하', 27, 'ANALYSIS'),
  ('u_dev_add_27_17', '곽솔빈', 27, 'VISUALIZATION'),
  ('u_dev_add_27_18', '성보람', 27, 'ENGINEERING'),
  ('u_dev_add_27_19', '차로운', 27, 'ANALYSIS'),
  ('u_dev_add_27_20', '변한결', 27, 'VISUALIZATION'),
  ('u_dev_add_28_01', '김예린', 28, 'ANALYSIS'),
  ('u_dev_add_28_02', '윤민재', 28, 'VISUALIZATION'),
  ('u_dev_add_28_03', '권하윤', 28, 'ENGINEERING'),
  ('u_dev_add_28_04', '이은호', 28, 'ANALYSIS'),
  ('u_dev_add_28_05', '장도윤', 28, 'VISUALIZATION'),
  ('u_dev_add_28_06', '황서아', 28, 'ENGINEERING'),
  ('u_dev_add_28_07', '박지안', 28, 'ANALYSIS'),
  ('u_dev_add_28_08', '임준우', 28, 'VISUALIZATION'),
  ('u_dev_add_28_09', '안나은', 28, 'ENGINEERING'),
  ('u_dev_add_28_10', '최도현', 28, 'ANALYSIS'),
  ('u_dev_add_28_11', '한지유', 28, 'VISUALIZATION'),
  ('u_dev_add_28_12', '송채아', 28, 'ENGINEERING'),
  ('u_dev_add_28_13', '정하람', 28, 'ANALYSIS'),
  ('u_dev_add_28_14', '오시후', 28, 'VISUALIZATION'),
  ('u_dev_add_28_15', '류수아', 28, 'ENGINEERING'),
  ('u_dev_add_26_01', '한서진', 26, 'ANALYSIS'),
  ('u_dev_add_26_02', '송현서', 26, 'VISUALIZATION'),
  ('u_dev_add_26_03', '정태오', 26, 'ENGINEERING'),
  ('u_dev_add_26_04', '오유준', 26, 'ANALYSIS'),
  ('u_dev_add_26_05', '류예린', 26, 'VISUALIZATION'),
  ('u_dev_add_26_06', '강민재', 26, 'ENGINEERING'),
  ('u_dev_add_26_07', '서하윤', 26, 'ANALYSIS'),
  ('u_dev_add_26_08', '홍은호', 26, 'VISUALIZATION'),
  ('u_dev_add_26_09', '조도윤', 26, 'ENGINEERING'),
  ('u_dev_add_26_10', '신서아', 26, 'ANALYSIS'),
  ('u_dev_add_26_11', '김지안', 26, 'VISUALIZATION'),
  ('u_dev_add_26_12', '윤준우', 26, 'ENGINEERING'),
  ('u_dev_add_26_13', '권나은', 26, 'ANALYSIS'),
  ('u_dev_add_26_14', '이도현', 26, 'VISUALIZATION'),
  ('u_dev_add_26_15', '장지유', 26, 'ENGINEERING'),
  ('u_dev_add_23_01', '황지유', 23, 'ANALYSIS'),
  ('u_dev_add_23_02', '박채아', 23, 'VISUALIZATION'),
  ('u_dev_add_23_03', '임하람', 23, 'ENGINEERING'),
  ('u_dev_add_23_04', '안시후', 23, 'ANALYSIS'),
  ('u_dev_add_23_05', '최수아', 23, 'VISUALIZATION'),
  ('u_dev_add_23_06', '한건우', 23, 'ENGINEERING'),
  ('u_dev_add_23_07', '송서진', 23, 'ANALYSIS'),
  ('u_dev_add_23_08', '정현서', 23, 'VISUALIZATION'),
  ('u_dev_add_23_09', '오태오', 23, 'ENGINEERING'),
  ('u_dev_add_23_10', '류유준', 23, 'ANALYSIS'),
  ('u_dev_add_23_11', '강예린', 23, 'VISUALIZATION'),
  ('u_dev_add_23_12', '서민재', 23, 'ENGINEERING'),
  ('u_dev_add_23_13', '홍하윤', 23, 'ANALYSIS'),
  ('u_dev_add_23_14', '조은호', 23, 'VISUALIZATION'),
  ('u_dev_add_23_15', '신도윤', 23, 'ENGINEERING');
UPDATE users SET club_status = 'COMPLETED' WHERE id LIKE 'u_dev_add_23_%';
INSERT INTO members (id, user_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM users WHERE id LIKE 'u_dev_add_%';

-- ─────────────────────────── 스터디 점수 현황 예시(26-1, #174) ───────────────────────────
-- 운영지원팀 확인용 스터디 집계 예시(가짜 이름)를 옮겼다. 멘멘 6조, 일반 스터디 5개, 스터디가 없는 회원 1명이다.
-- 예시의 26기는 25기(ADV), 27기는 26기(BASE)로 바꿨다. 다른 반기 명단에 들어가지 않게 수료 회원으로 둔다.
-- 일반 스터디의 계획 회차는 예시의 진행 회차(4~8회) 그대로라 최소 회차(방학 7회)보다 적은 스터디가 있다.
INSERT INTO users (id, name, term, track, club_status) VALUES
  ('u_dev_std_01', '김가온', 25, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_02', '이나래', 25, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_03', '박다솜', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_04', '최라온', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_05', '정마루', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_06', '윤바다', 25, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_07', '장사랑', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_08', '임아름', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_09', '오자람', 25, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_10', '서하람', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_11', '신누리', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_12', '한빛솔', 25, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_13', '구슬기', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_14', '나은별', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_15', '도해솔', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_16', '강두리', 25, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_17', '문새봄', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_18', '배한결', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_19', '류보람', 25, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_20', '송다온', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_21', '양초롱', 26, 'ANALYSIS', 'COMPLETED'),
  ('u_dev_std_22', '홍여름', 26, 'ANALYSIS', 'COMPLETED');
INSERT INTO members (id, user_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM users WHERE id LIKE 'u_dev_std_%';
INSERT INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT id, 26, CASE WHEN term = 26 THEN 'BASE' ELSE 'ADV' END FROM users WHERE id LIKE 'u_dev_std_%';
