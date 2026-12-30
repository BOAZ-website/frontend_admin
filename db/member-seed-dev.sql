-- 개발용 시드: 개발용 계정의 회원, 28기 회원, 명단 추가 후보 회원, 스터디 점수 예시 회원과 그 반기 등록.
-- 확정 자동 등록(ATT-82)은 26-2 스터디 예시를 만든 뒤에 돌려야 해서 group-seed-dev.sql 끝에 둔다.

-- 1. 개발용 시험 계정(boaz_dev_all)의 회원. 이름을 로그인 아이디와 같게 둔다.
INSERT INTO member (id, name, term, track, club_role)
VALUES (1073, 'boaz_dev_all', '27','ENGINEERING', 'OPERATOR');

-- 28기 회원(가짜 이름). 분석 부문 회원은 화면에서 'AI'로 보인다.
INSERT INTO member (id, name, term, track) VALUES
  (1001, '김하린', 28, 'ANALYSIS'),
  (1002, '이준서', 28, 'ANALYSIS'),
  (1003, '박소율', 28, 'ANALYSIS'),
  (1004, '최윤호', 28, 'VISUALIZATION'),
  (1005, '정다온', 28, 'VISUALIZATION'),
  (1006, '한지율', 28, 'ENGINEERING'),
  (1007, '오시우', 28, 'ENGINEERING');
INSERT INTO member_history (id, member_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM member WHERE id BETWEEN 1001 AND 1007;

-- 25-2 반기 명단: 25기는 BASE, 24기는 ADV.
INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT u.id, 25, CASE WHEN u.term = 25 THEN 'BASE' ELSE 'ADV' END
  FROM member u WHERE u.term IN (24, 25);

-- 회원 예시(가짜 이름): 28·26·23기 15명씩, 27기 20명. 23기는 수료 회원(status=COMPLETED)이다.
-- 활동 회원은 group-seed-dev.sql 끝의 확정 자동 등록(ATT-82)으로 BASE·ADV 기수인 반기 명단에 들어가고, 그 밖의 반기에서는 명단 추가 후보가 된다.
--   26-2(BASE 27기·ADV 26기): 27·26기는 명단에 있고, 28기·23기가 후보
--   27-1(BASE 28기·ADV 27기): 28·27기는 명단에 있고, 26기·23기가 후보
INSERT INTO member (id, name, term, track) VALUES
  (1038, '문가온', 27, 'ANALYSIS'),
  (1039, '배새봄', 27, 'VISUALIZATION'),
  (1040, '백별하', 27, 'ENGINEERING'),
  (1041, '허솔빈', 27, 'ANALYSIS'),
  (1042, '남보람', 27, 'VISUALIZATION'),
  (1043, '노로운', 27, 'ENGINEERING'),
  (1044, '곽한결', 27, 'ANALYSIS'),
  (1045, '성라희', 27, 'VISUALIZATION'),
  (1046, '차다인', 27, 'ENGINEERING'),
  (1047, '변이든', 27, 'ANALYSIS'),
  (1048, '문라희', 27, 'VISUALIZATION'),
  (1049, '배다인', 27, 'ENGINEERING'),
  (1050, '백이든', 27, 'ANALYSIS'),
  (1051, '허가온', 27, 'VISUALIZATION'),
  (1052, '남새봄', 27, 'ENGINEERING'),
  (1053, '노별하', 27, 'ANALYSIS'),
  (1054, '곽솔빈', 27, 'VISUALIZATION'),
  (1055, '성보람', 27, 'ENGINEERING'),
  (1056, '차로운', 27, 'ANALYSIS'),
  (1057, '변한결', 27, 'VISUALIZATION'),
  (1058, '김예린', 28, 'ANALYSIS'),
  (1059, '윤민재', 28, 'VISUALIZATION'),
  (1060, '권하윤', 28, 'ENGINEERING'),
  (1061, '이은호', 28, 'ANALYSIS'),
  (1062, '장도윤', 28, 'VISUALIZATION'),
  (1063, '황서아', 28, 'ENGINEERING'),
  (1064, '박지안', 28, 'ANALYSIS'),
  (1065, '임준우', 28, 'VISUALIZATION'),
  (1066, '안나은', 28, 'ENGINEERING'),
  (1067, '최도현', 28, 'ANALYSIS'),
  (1068, '한지유', 28, 'VISUALIZATION'),
  (1069, '송채아', 28, 'ENGINEERING'),
  (1070, '정하람', 28, 'ANALYSIS'),
  (1071, '오시후', 28, 'VISUALIZATION'),
  (1072, '류수아', 28, 'ENGINEERING'),
  (1023, '한서진', 26, 'ANALYSIS'),
  (1024, '송현서', 26, 'VISUALIZATION'),
  (1025, '정태오', 26, 'ENGINEERING'),
  (1026, '오유준', 26, 'ANALYSIS'),
  (1027, '류예린', 26, 'VISUALIZATION'),
  (1028, '강민재', 26, 'ENGINEERING'),
  (1029, '서하윤', 26, 'ANALYSIS'),
  (1030, '홍은호', 26, 'VISUALIZATION'),
  (1031, '조도윤', 26, 'ENGINEERING'),
  (1032, '신서아', 26, 'ANALYSIS'),
  (1033, '김지안', 26, 'VISUALIZATION'),
  (1034, '윤준우', 26, 'ENGINEERING'),
  (1035, '권나은', 26, 'ANALYSIS'),
  (1036, '이도현', 26, 'VISUALIZATION'),
  (1037, '장지유', 26, 'ENGINEERING'),
  (1008, '황지유', 23, 'ANALYSIS'),
  (1009, '박채아', 23, 'VISUALIZATION'),
  (1010, '임하람', 23, 'ENGINEERING'),
  (1011, '안시후', 23, 'ANALYSIS'),
  (1012, '최수아', 23, 'VISUALIZATION'),
  (1013, '한건우', 23, 'ENGINEERING'),
  (1014, '송서진', 23, 'ANALYSIS'),
  (1015, '정현서', 23, 'VISUALIZATION'),
  (1016, '오태오', 23, 'ENGINEERING'),
  (1017, '류유준', 23, 'ANALYSIS'),
  (1018, '강예린', 23, 'VISUALIZATION'),
  (1019, '서민재', 23, 'ENGINEERING'),
  (1020, '홍하윤', 23, 'ANALYSIS'),
  (1021, '조은호', 23, 'VISUALIZATION'),
  (1022, '신도윤', 23, 'ENGINEERING');
UPDATE member SET status = 'COMPLETED' WHERE id BETWEEN 1008 AND 1022;
INSERT INTO member_history (id, member_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM member WHERE id BETWEEN 1008 AND 1072;

-- ─────────────────────────── 스터디 점수 현황 예시(26-1, #174) ───────────────────────────
-- 운영지원팀 확인용 스터디 집계 예시(가짜 이름)를 옮겼다. 멘멘 6조, 일반 스터디 5개, 스터디가 없는 회원 1명이다.
-- 예시의 26기는 25기(ADV), 27기는 26기(BASE)로 바꿨다. 다른 반기 명단에 들어가지 않게 수료 회원으로 둔다.
-- 일반 스터디의 계획 회차는 예시의 진행 회차(4~8회) 그대로라 최소 회차(방학 7회)보다 적은 스터디가 있다.
INSERT INTO member (id, name, term, track, status) VALUES
  (1074, '김가온', 25, 'ANALYSIS', 'COMPLETED'),
  (1075, '이나래', 25, 'ANALYSIS', 'COMPLETED'),
  (1076, '박다솜', 26, 'ANALYSIS', 'COMPLETED'),
  (1077, '최라온', 26, 'ANALYSIS', 'COMPLETED'),
  (1078, '정마루', 26, 'ANALYSIS', 'COMPLETED'),
  (1079, '윤바다', 25, 'ANALYSIS', 'COMPLETED'),
  (1080, '장사랑', 26, 'ANALYSIS', 'COMPLETED'),
  (1081, '임아름', 26, 'ANALYSIS', 'COMPLETED'),
  (1082, '오자람', 25, 'VISUALIZATION', 'COMPLETED'),
  (1083, '서하람', 26, 'VISUALIZATION', 'COMPLETED'),
  (1084, '신누리', 26, 'VISUALIZATION', 'COMPLETED'),
  (1085, '한빛솔', 25, 'VISUALIZATION', 'COMPLETED'),
  (1086, '구슬기', 26, 'VISUALIZATION', 'COMPLETED'),
  (1087, '나은별', 26, 'VISUALIZATION', 'COMPLETED'),
  (1088, '도해솔', 26, 'VISUALIZATION', 'COMPLETED'),
  (1089, '강두리', 25, 'ENGINEERING', 'COMPLETED'),
  (1090, '문새봄', 26, 'ENGINEERING', 'COMPLETED'),
  (1091, '배한결', 26, 'ENGINEERING', 'COMPLETED'),
  (1092, '류보람', 25, 'ENGINEERING', 'COMPLETED'),
  (1093, '송다온', 26, 'ENGINEERING', 'COMPLETED'),
  (1094, '양초롱', 26, 'ENGINEERING', 'COMPLETED'),
  (1095, '홍여름', 26, 'ANALYSIS', 'COMPLETED');
INSERT INTO member_history (id, member_id, term, track, name)
SELECT 'member_' || id, id, term, track, name FROM member WHERE id BETWEEN 1074 AND 1095;
INSERT INTO member_enrollment (member_id, activity_season_id, season_role)
SELECT id, 26, CASE WHEN term = 26 THEN 'BASE' ELSE 'ADV' END FROM member WHERE id BETWEEN 1074 AND 1095;

-- 28기 회원은 합격자 승격으로 들어온 회원이라 원본 계정(users)이 있다(백엔드 erd/user.md). 계정 id는 회원 id와 다른 값이다.
UPDATE member SET source_user_id = id + 1000 WHERE term = 28;
INSERT INTO users (id, provider, provider_id, member_type, name, track, term)
SELECT source_user_id, 'kakao', 'dev-' || source_user_id, 'MEMBER', name, track, term
  FROM member WHERE source_user_id IS NOT NULL;
