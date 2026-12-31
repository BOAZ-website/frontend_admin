-- 개발용 시드: 스터디 예시 그룹(27-1 진행 예정 10, 11번. 26-1 점수 예시 12~22번. 26-2 예시 23~42번. 25-2 예시 43~48번. 26-1 학기 예시 49번)과 출결, 제출 완료 예시.

-- 26-1 분석 A조는 기본 시드(7번)에 있어 여기서는 B조부터 둔다.
WITH seed (id, season_id, period_type, study_kind, name, track, planned_sessions) AS (VALUES
  (10, 28, 'VACATION', 'MENMEN', 'A조', 'ANALYSIS', 7),
  (11, 28, 'VACATION', 'GENERAL', '시각화 포트폴리오', NULL, 8),
  (12, 26, 'VACATION', 'MENMEN', 'B조', 'ANALYSIS', 7),
  (13, 26, 'VACATION', 'MENMEN', 'C조', 'ANALYSIS', 7),
  (14, 26, 'VACATION', 'MENMEN', 'A조', 'VISUALIZATION', 7),
  (15, 26, 'VACATION', 'MENMEN', 'B조', 'VISUALIZATION', 7),
  (16, 26, 'VACATION', 'MENMEN', 'A조', 'ENGINEERING', 7),
  (17, 26, 'VACATION', 'MENMEN', 'B조', 'ENGINEERING', 7),
  (18, 26, 'VACATION', 'GENERAL', 'SQL 기초', NULL, 7),
  (19, 26, 'VACATION', 'GENERAL', 'Kaggle 실전', NULL, 6),
  (20, 26, 'VACATION', 'GENERAL', 'LLM 논문 읽기', NULL, 8),
  (21, 26, 'VACATION', 'GENERAL', '추천 시스템', NULL, 5),
  (22, 26, 'VACATION', 'GENERAL', '데이터 시각화 실습', NULL, 4),
  (23, 27, 'VACATION', 'MENMEN', 'B조', 'ANALYSIS', 7),
  (24, 27, 'VACATION', 'MENMEN', 'C조', 'ANALYSIS', 7),
  (25, 27, 'VACATION', 'MENMEN', 'D조', 'ANALYSIS', 7),
  (26, 27, 'VACATION', 'MENMEN', 'A조', 'ENGINEERING', 7),
  (27, 27, 'VACATION', 'MENMEN', 'B조', 'ENGINEERING', 7),
  (28, 27, 'VACATION', 'MENMEN', 'C조', 'ENGINEERING', 7),
  (29, 27, 'VACATION', 'MENMEN', 'D조', 'ENGINEERING', 7),
  (30, 27, 'VACATION', 'MENMEN', 'A조', 'VISUALIZATION', 7),
  (31, 27, 'VACATION', 'MENMEN', 'C조', 'VISUALIZATION', 7),
  (32, 27, 'VACATION', 'MENMEN', 'D조', 'VISUALIZATION', 7),
  (33, 27, 'VACATION', 'GENERAL', 'SQL 심화', NULL, 7),
  (34, 27, 'VACATION', 'GENERAL', '논문 읽기 모임', NULL, 7),
  (35, 27, 'VACATION', 'GENERAL', 'Tableau 실습', NULL, 7),
  (36, 27, 'VACATION', 'GENERAL', 'D3.js 입문', NULL, 7),
  (37, 27, 'VACATION', 'GENERAL', 'Airflow 스터디', NULL, 7),
  (38, 27, 'VACATION', 'GENERAL', 'Spark 입문', NULL, 7),
  -- 26-2 학기: 최소 회차로 끝남, 13회차 진행 중, 전부 승인 전, 회차마다 다른 처리 상태. 4번과 5번은 기록이 없는 채로 둔다.
  (39, 27, 'SEMESTER', 'GENERAL', '데이터 모델링 기초', NULL, 10),
  (40, 27, 'SEMESTER', 'GENERAL', '머신러닝 실전', NULL, 13),
  (41, 27, 'SEMESTER', 'GENERAL', '통계 다시 보기', NULL, 10),
  (42, 27, 'SEMESTER', 'GENERAL', '클라우드 실습', NULL, 10),
  (43, 25, 'VACATION', 'MENMEN', 'A조', 'ANALYSIS', 7),
  (44, 25, 'VACATION', 'MENMEN', 'A조', 'VISUALIZATION', 7),
  (45, 25, 'VACATION', 'MENMEN', 'A조', 'ENGINEERING', 7),
  (46, 25, 'VACATION', 'GENERAL', 'SQL 기초', NULL, 7),
  (47, 25, 'SEMESTER', 'GENERAL', '추천 시스템 심화', NULL, 13),
  (48, 25, 'SEMESTER', 'GENERAL', 'MLOps 입문', NULL, 10),
  (49, 26, 'SEMESTER', 'GENERAL', 'NLP 논문 구현', NULL, 10)
)
INSERT INTO activity_group (id, activity_season_id, season_period_id, group_type, study_kind, name, track, planned_sessions)
SELECT s.id, s.season_id, p.id, 'STUDY', s.study_kind, s.name, s.track, s.planned_sessions
  FROM seed s JOIN season_period p ON p.activity_season_id = s.season_id AND p.period_type = s.period_type
 ORDER BY s.id;

-- 구성원(회원 id). 출결 문자열의 자리 순서와 같다.
WITH seed (id, group_id, member_id) AS (VALUES
  (36, 10, 49), (37, 10, 1001), (38, 10, 1002),
  (39, 11, 1004), (40, 11, 1005),
  (41, 12, 1074), (42, 12, 1075), (43, 12, 1076), (44, 12, 1077), (45, 12, 1078),
  (46, 13, 1079), (47, 13, 1080), (48, 13, 1081),
  (49, 14, 1082), (50, 14, 1083), (51, 14, 1084),
  (52, 15, 1085), (53, 15, 1086), (54, 15, 1087), (55, 15, 1088),
  (56, 16, 1089), (57, 16, 1090), (58, 16, 1091),
  (59, 17, 1092), (60, 17, 1093), (61, 17, 1094),
  (62, 18, 1074), (63, 18, 1076), (64, 18, 1079), (65, 18, 1090),
  (66, 19, 1075), (67, 19, 1083), (68, 19, 1089), (69, 19, 1090),
  (70, 20, 1079), (71, 20, 1085), (72, 20, 1086), (73, 20, 1089),
  (74, 21, 1077), (75, 21, 1078), (76, 21, 1087),
  (77, 22, 1075), (78, 22, 1082), (79, 22, 1088),
  (80, 23, 16), (81, 23, 46), (82, 23, 48), (83, 23, 49), (84, 23, 56),
  (85, 24, 19), (86, 24, 61), (87, 24, 67), (88, 24, 68), (89, 24, 69),
  (90, 25, 22), (91, 25, 70), (92, 25, 81), (93, 25, 83), (94, 25, 85),
  (95, 26, 18), (96, 26, 47), (97, 26, 53), (98, 26, 55), (99, 26, 58),
  (100, 27, 21), (101, 27, 59), (102, 27, 62), (103, 27, 63), (104, 27, 74),
  (105, 28, 24), (106, 28, 75), (107, 28, 76), (108, 28, 77), (109, 28, 92),
  (110, 29, 27), (111, 29, 93), (112, 29, 94), (113, 29, 95), (114, 29, 96),
  (115, 30, 20), (116, 30, 45), (117, 30, 54), (118, 30, 57), (119, 30, 60),
  (120, 31, 23), (121, 31, 64), (122, 31, 65), (123, 31, 66), (124, 31, 78),
  (125, 32, 26), (126, 32, 79), (127, 32, 80), (128, 32, 82), (129, 32, 88),
  (130, 33, 46), (131, 33, 48), (132, 33, 49), (133, 33, 56), (134, 33, 61), (135, 33, 67),
  (136, 34, 68), (137, 34, 69), (138, 34, 70), (139, 34, 81), (140, 34, 83), (141, 34, 85),
  (142, 35, 45), (143, 35, 54), (144, 35, 57), (145, 35, 60), (146, 35, 64), (147, 35, 65),
  (148, 36, 66), (149, 36, 78), (150, 36, 79), (151, 36, 80), (152, 36, 82), (153, 36, 88),
  (154, 37, 47), (155, 37, 53), (156, 37, 55), (157, 37, 58), (158, 37, 59), (159, 37, 62),
  (160, 38, 63), (161, 38, 74), (162, 38, 75), (163, 38, 76), (164, 38, 77), (165, 38, 92),
  (166, 39, 48), (167, 39, 56), (168, 39, 61), (169, 39, 67),
  (170, 40, 68), (171, 40, 69), (172, 40, 70), (173, 40, 83),
  (174, 41, 1008), (175, 41, 85), (176, 41, 93), (177, 41, 94),
  (178, 42, 58), (179, 42, 59), (180, 42, 62), (181, 42, 63),
  (182, 43, 1), (183, 43, 6), (184, 43, 7), (185, 43, 14),
  (186, 44, 2), (187, 44, 8), (188, 44, 9), (189, 44, 13),
  (190, 45, 3), (191, 45, 10), (192, 45, 11), (193, 45, 12),
  (194, 46, 6), (195, 46, 8), (196, 46, 10),
  (197, 47, 11), (198, 47, 4), (199, 47, 7), (200, 47, 9),
  (201, 48, 14), (202, 48, 12), (203, 48, 13),
  (204, 49, 1080), (205, 49, 1086), (206, 49, 1091), (207, 49, 1088)
)
INSERT INTO group_membership (id, group_id, enrollment_id)
SELECT s.id, s.group_id, e.id
  FROM seed s JOIN activity_group g ON g.id = s.group_id
  JOIN member_enrollment e ON e.member_id = s.member_id AND e.activity_season_id = g.activity_season_id
 ORDER BY s.id;

-- 그룹장(회원 id)
WITH seed (group_id, member_id) AS (VALUES
  (10, 1001), (11, 1004), (12, 1076), (13, 1080), (14, 1083), (15, 1086), (16, 1090), (17, 1093),
  (18, 1074), (19, 1089), (20, 1086), (21, 1077), (22, 1082), (23, 16), (24, 19), (25, 22),
  (26, 18), (27, 21), (28, 24), (29, 27), (30, 20), (31, 23), (32, 26), (33, 46),
  (34, 68), (35, 45), (36, 66), (37, 47), (38, 63),
  (39, 48), (40, 68), (41, 1008), (42, 58), (43, 1), (44, 2), (45, 3), (46, 6), (47, 11), (48, 14), (49, 1080)
)
INSERT INTO admin_group_leader (group_id, enrollment_id, activity_season_id)
SELECT s.group_id, e.id, e.activity_season_id
  FROM seed s JOIN activity_group g ON g.id = s.group_id
  JOIN member_enrollment e ON e.member_id = s.member_id AND e.activity_season_id = g.activity_season_id
 ORDER BY s.group_id;

-- 출결. 한 자리가 구성원 한 명이고 O 출석, X 결석, - 기록 없음이다. main은 멘멘(또는 일반) 줄, chinba는 친바 줄이다.
-- 26-2 방학은 끝난 활동 기간이라 1, 2, 3, 6번도 남은 회차와 빈 칸을 채운다.
CREATE TEMP TABLE study_seed_round (group_id INTEGER, round_no INTEGER, main TEXT, chinba TEXT);
INSERT INTO study_seed_round VALUES
  (1, 4, 'OOOO', 'OOOO'), (1, 5, 'OOOO', 'OOOO'), (1, 6, 'OOOO', 'OOOO'), (1, 7, 'OOOO', 'OOOO'),
  (2, 3, 'OOOO', 'OOOO'), (2, 4, 'OOOO', 'OOOO'), (2, 5, 'OOOO', 'OOOO'), (2, 6, 'OOOO', 'OOOO'), (2, 7, 'OOOO', 'OOOO'),
  (3, 4, 'OOOO', NULL), (3, 5, 'OOOO', NULL), (3, 6, 'OOOO', NULL), (3, 7, 'OOOO', NULL),
  (6, 1, '---O-', NULL), (6, 2, '---O-', NULL), (6, 3, 'OOOOO', NULL), (6, 4, 'OOOOO', NULL), (6, 5, 'OOOOO', NULL), (6, 6, 'OOOOO', NULL), (6, 7, 'OOOOO', NULL),
  (12, 1, 'OOOOO', 'OOOOO'), (12, 2, 'OOOOX', 'OOOOO'), (12, 3, 'OOOOO', 'OOOOO'), (12, 4, 'OOOOX', 'OOOOO'), (12, 5, 'OOOXO', 'OOOOX'), (12, 6, 'OOOOX', 'OOOOX'), (12, 7, 'OOOOO', 'OXOOX'),
  (13, 1, 'OOO', 'OOO'), (13, 2, 'OXO', 'OOO'), (13, 3, 'OOO', 'OOO'), (13, 4, 'OOO', 'OOO'), (13, 5, 'OOO', 'OOO'), (13, 6, 'XOO', 'XOO'), (13, 7, 'OOO', 'XOX'),
  (14, 1, 'OOO', 'OOO'), (14, 2, 'OOO', 'OOO'), (14, 3, 'OOO', 'OOO'), (14, 4, 'OOX', 'OOO'), (14, 5, 'OOO', 'OOO'), (14, 6, 'OOO', 'OOO'), (14, 7, 'OXO', 'XXO'),
  (15, 1, 'OOOO', 'OOOO'), (15, 2, 'OOXO', 'OOOO'), (15, 3, 'OOOO', 'OOOO'), (15, 4, 'OOOO', 'OOOO'), (15, 5, 'OOXO', 'OOOO'), (15, 6, 'OOOO', 'OOXO'), (15, 7, 'OOOO', 'OOXX'),
  (16, 1, 'OOO', 'OOO'), (16, 2, 'OOO', 'OOO'), (16, 3, 'OXO', 'OOO'), (16, 4, 'OOO', 'OOO'), (16, 5, 'OOO', 'OOO'), (16, 6, 'OOO', 'OOX'), (16, 7, 'OOO', 'OXX'),
  (17, 1, 'OOX', 'OOO'), (17, 2, 'OOO', 'OOO'), (17, 3, 'OOX', 'OOO'), (17, 4, 'OOO', 'OOX'), (17, 5, 'OOX', 'OOX'), (17, 6, 'XOO', 'OOX'), (17, 7, 'OOO', 'XOX'),
  (18, 1, 'OOOO', NULL), (18, 2, 'OOXO', NULL), (18, 3, 'OOOO', NULL), (18, 4, 'OXOO', NULL), (18, 5, 'OOXO', NULL), (18, 6, 'OOOO', NULL), (18, 7, 'OOOO', NULL),
  (19, 1, 'OXOO', NULL), (19, 2, 'OOOX', NULL), (19, 3, 'XXOO', NULL), (19, 4, 'OOOO', NULL), (19, 5, 'OXOO', NULL), (19, 6, 'OOOX', NULL),
  (20, 1, 'OXOO', NULL), (20, 2, 'OOOO', NULL), (20, 3, 'OXOO', NULL), (20, 4, 'OOOO', NULL), (20, 5, 'OXOO', NULL), (20, 6, 'OOOX', NULL), (20, 7, 'OXOO', NULL), (20, 8, 'OOOO', NULL),
  (21, 1, 'OOO', NULL), (21, 2, 'OOX', NULL), (21, 3, 'OOX', NULL), (21, 4, 'OOO', NULL), (21, 5, 'XOO', NULL),
  (22, 1, 'OOO', NULL), (22, 2, 'OOX', NULL), (22, 3, 'OOX', NULL), (22, 4, 'OOX', NULL),
  (23, 1, 'OOOOX', 'OOOOX'), (23, 2, 'OOOXO', 'OOOXO'), (23, 3, 'OOXOO', 'OOXOO'), (23, 4, 'OXOOO', 'OXOOO'), (23, 5, 'XOOOO', 'XOOOO'), (23, 6, 'OOOOX', 'OOOOX'), (23, 7, 'OOOXO', 'OOOXO'),
  (24, 1, 'OOOOO', 'OOOOO'), (24, 2, 'OOOOX', 'OOOOX'), (24, 3, 'OOOXO', 'OOOXO'), (24, 4, 'OOXOO', 'OOXOO'), (24, 5, 'XXOOO', 'XXOOO'), (24, 6, 'OOOOO', 'OOOOO'), (24, 7, 'OOOOX', 'OOOOX'),
  (25, 1, 'OXOOO', 'OXOOO'), (25, 2, 'OOOOO', 'OOOOO'), (25, 3, 'OOOOX', 'OOOOX'), (25, 4, 'OOOXO', 'OOOXO'), (25, 5, 'XOXOO', 'XOXOO'), (25, 6, 'OXOOO', 'OXOOO'), (25, 7, 'OOOOO', 'OOOOO'),
  (26, 1, 'OOOOX', 'OOOOX'), (26, 2, 'OOOXO', 'OOOXO'), (26, 3, 'OOXOO', 'OOXOO'), (26, 4, 'OXOOO', 'OXOOO'), (26, 5, 'XOOOO', 'XOOOO'), (26, 6, 'OOOOX', 'OOOOX'), (26, 7, 'OOOXO', 'OOOXO'),
  (27, 1, 'OOOOO', 'OOOOO'), (27, 2, 'OOOOX', 'OOOOX'), (27, 3, 'OOOXO', 'OOOXO'), (27, 4, 'OOXOO', 'OOXOO'), (27, 5, 'XXOOO', 'XXOOO'), (27, 6, 'OOOOO', 'OOOOO'), (27, 7, 'OOOOX', 'OOOOX'),
  (28, 1, 'OXOOO', 'OXOOO'), (28, 2, 'OOOOO', 'OOOOO'), (28, 3, 'OOOOX', 'OOOOX'), (28, 4, 'OOOXO', 'OOOXO'), (28, 5, 'XOXOO', 'XOXOO'), (28, 6, 'OXOOO', 'OXOOO'), (28, 7, 'OOOOO', 'OOOOO'),
  (29, 1, 'OOXOO', 'OOXOO'), (29, 2, 'OXOOO', 'OXOOO'), (29, 3, 'OOOOO', 'OOOOO'), (29, 4, 'OOOOX', 'OOOOX'), (29, 5, 'XOOXO', 'XOOXO'), (29, 6, 'OOXOO', 'OOXOO'), (29, 7, 'OXOOO', 'OXOOO'),
  (30, 1, 'OOOOX', 'OOOOX'), (30, 2, 'OOOXO', 'OOOXO'), (30, 3, 'OOXOO', 'OOXOO'), (30, 4, 'OXOOO', 'OXOOO'), (30, 5, 'XOOOO', 'XOOOO'), (30, 6, 'OOOOX', 'OOOOX'), (30, 7, 'OOOXO', 'OOOXO'),
  (31, 1, 'OOOOO', 'OOOOO'), (31, 2, 'OOOOX', 'OOOOX'), (31, 3, 'OOOXO', 'OOOXO'), (31, 4, 'OOXOO', 'OOXOO'), (31, 5, 'XXOOO', 'XXOOO'), (31, 6, 'OOOOO', 'OOOOO'), (31, 7, 'OOOOX', 'OOOOX'),
  (32, 1, 'OXOOO', 'OXOOO'), (32, 2, 'OOOOO', 'OOOOO'), (32, 3, 'OOOOX', 'OOOOX'), (32, 4, 'OOOXO', 'OOOXO'), (32, 5, 'XOXOO', 'XOXOO'), (32, 6, 'OXOOO', 'OXOOO'), (32, 7, 'OOOOO', 'OOOOO'),
  (33, 1, 'OOOXOO', NULL), (33, 2, 'OOXOOO', NULL), (33, 3, 'OXOOOO', NULL), (33, 4, 'XOOOOX', NULL), (33, 5, 'OOOOXO', NULL), (33, 6, 'OOOXOO', NULL), (33, 7, 'OOXOOO', NULL),
  (34, 1, 'OOOXOO', NULL), (34, 2, 'OOXOOO', NULL), (34, 3, 'OXOOOO', NULL), (34, 4, 'XOOOOX', NULL), (34, 5, 'OOOOXO', NULL), (34, 6, 'OOOXOO', NULL), (34, 7, 'OOXOOO', NULL),
  (35, 1, 'OOOXOO', NULL), (35, 2, 'OOXOOO', NULL), (35, 3, 'OXOOOO', NULL), (35, 4, 'XOOOOX', NULL), (35, 5, 'OOOOXO', NULL), (35, 6, 'OOOXOO', NULL), (35, 7, 'OOXOOO', NULL),
  (36, 1, 'OOOXOO', NULL), (36, 2, 'OOXOOO', NULL), (36, 3, 'OXOOOO', NULL), (36, 4, 'XOOOOX', NULL), (36, 5, 'OOOOXO', NULL), (36, 6, 'OOOXOO', NULL), (36, 7, 'OOXOOO', NULL),
  (37, 1, 'OOOXOO', NULL), (37, 2, 'OOXOOO', NULL), (37, 3, 'OXOOOO', NULL), (37, 4, 'XOOOOX', NULL), (37, 5, 'OOOOXO', NULL), (37, 6, 'OOOXOO', NULL), (37, 7, 'OOXOOO', NULL),
  (38, 1, 'OOOXOO', NULL), (38, 2, 'OOXOOO', NULL), (38, 3, 'OXOOOO', NULL), (38, 4, 'XOOOOX', NULL), (38, 5, 'OOOOXO', NULL), (38, 6, 'OOOXOO', NULL), (38, 7, 'OOXOOO', NULL),
  -- 45번은 마지막 7회차를 내지 않고 끝났다.
  (39, 1, 'OOOX', NULL), (39, 2, 'OOXO', NULL), (39, 3, 'OOOX', NULL), (39, 4, 'OXOX', NULL), (39, 5, 'OOXO', NULL), (39, 6, 'OOOO', NULL), (39, 7, 'OOOX', NULL), (39, 8, 'OXOO', NULL), (39, 9, 'OOXX', NULL), (39, 10, 'OOOO', NULL),
  (40, 1, 'OOOO', NULL), (40, 2, 'OOXO', NULL), (40, 3, 'OXOO', NULL), (40, 4, 'OOOO', NULL), (40, 5, 'OOXO', NULL), (40, 6, 'OOOX', NULL), (40, 7, 'OOOO', NULL),
  (42, 1, 'OOXO', NULL),
  (43, 1, 'OOOO', 'OOOO'), (43, 2, 'OOOO', 'OOOO'), (43, 3, 'OOOO', 'OOOO'), (43, 4, 'OOOO', 'OOOO'), (43, 5, 'OOXO', 'OOOO'), (43, 6, 'OOOO', 'OOOO'), (43, 7, 'OOOO', 'OOXO'),
  (44, 1, 'OOOO', 'OOOO'), (44, 2, 'OOOX', 'OOOO'), (44, 3, 'OOOO', 'OOOO'), (44, 4, 'OOOO', 'OXOO'), (44, 5, 'OOOO', 'OOOO'), (44, 6, 'OOOO', 'OOOO'), (44, 7, 'OOOO', 'OOOO'),
  (45, 1, 'OOOO', 'OOOO'), (45, 2, 'OOOO', 'OOOO'), (45, 3, 'OOXO', 'OOOO'), (45, 4, 'OOOO', 'OOOO'), (45, 5, 'OOOO', 'OOOX'), (45, 6, 'OOOO', 'OOOO'),
  (46, 1, 'OOO', NULL), (46, 2, 'OOO', NULL), (46, 3, 'OOO', NULL), (46, 4, 'OOO', NULL), (46, 5, 'OOO', NULL), (46, 6, 'OOO', NULL), (46, 7, 'OOO', NULL),
  (47, 1, 'OOOO', NULL), (47, 2, 'OOOO', NULL), (47, 3, 'OOOX', NULL), (47, 4, 'OOOO', NULL), (47, 5, 'OXOO', NULL), (47, 6, 'OOOO', NULL), (47, 7, 'OOOO', NULL), (47, 8, 'OOOX', NULL), (47, 9, 'OOOO', NULL), (47, 10, 'OOOO', NULL), (47, 11, 'OOOO', NULL), (47, 12, 'OXOO', NULL), (47, 13, 'OOOO', NULL),
  (48, 1, 'OOX', NULL), (48, 2, 'OOO', NULL), (48, 3, 'OOO', NULL), (48, 4, 'OOX', NULL), (48, 5, 'OOX', NULL), (48, 6, 'OOO', NULL), (48, 7, 'OOX', NULL), (48, 8, 'OXO', NULL), (48, 9, 'OOO', NULL), (48, 10, 'OOX', NULL),
  (49, 1, 'OOOX', NULL), (49, 2, 'OXOX', NULL), (49, 3, 'OOXO', NULL), (49, 4, 'OOOX', NULL), (49, 5, 'OXOX', NULL), (49, 6, 'OOOO', NULL);

-- 학기 스터디의 n회차 진행일은 학기 스터디 시작일이 든 주부터 휴강을 뺀 n번째 주다. 요일은 시작일과 같다.
CREATE TEMP TABLE study_seed_date AS
SELECT s.id AS season_id, ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY w.week_no) AS round_no,
       date(w.start_date, '+' || ((strftime('%w', s.semester_study_start_on) + 6) % 7) || ' days') AS held_on
  FROM activity_season s JOIN season_week w ON w.activity_season_id = s.id
  JOIN season_period p ON p.id = w.period_id AND p.period_type = 'SEMESTER'
 WHERE w.is_void = 0 AND w.end_date >= s.semester_study_start_on;
INSERT INTO study_round (group_id, round_no, held_on)
SELECT s.group_id, s.round_no, d.held_on
  FROM study_seed_round s JOIN activity_group g ON g.id = s.group_id
  JOIN season_period p ON p.id = g.season_period_id AND p.period_type = 'SEMESTER'
  JOIN study_seed_date d ON d.season_id = g.activity_season_id AND d.round_no = s.round_no
 ORDER BY s.group_id, s.round_no;
-- 방학 진행일은 기간 시작일부터 한 주씩이다.
INSERT OR IGNORE INTO study_round (group_id, round_no, held_on)
SELECT s.group_id, s.round_no, date(p.start_date, '+' || ((s.round_no - 1) * 7) || ' days')
  FROM study_seed_round s JOIN activity_group g ON g.id = s.group_id
  JOIN season_period p ON p.id = g.season_period_id
 ORDER BY s.group_id, s.round_no;
INSERT OR IGNORE INTO attendance_session (activity_season_id, activity_type, study_round_id, study_row)
SELECT g.activity_season_id, 'STUDY', r.id, x.study_row
  FROM study_seed_round s JOIN activity_group g ON g.id = s.group_id
  JOIN study_round r ON r.group_id = s.group_id AND r.round_no = s.round_no
  JOIN (SELECT 'MENMEN' AS study_row UNION ALL SELECT 'CHINBA' UNION ALL SELECT 'GENERAL') x
    ON x.study_row = g.study_kind OR (g.study_kind = 'MENMEN' AND x.study_row = 'CHINBA')
 ORDER BY r.id, x.study_row DESC;
WITH member AS (
  SELECT group_id, enrollment_id, ROW_NUMBER() OVER (PARTITION BY group_id ORDER BY id) AS seat FROM group_membership
), cell AS (
  SELECT a.id AS session_id, m.enrollment_id, m.seat,
         substr(CASE a.study_row WHEN 'CHINBA' THEN s.chinba ELSE s.main END, m.seat, 1) AS mark
    FROM study_seed_round s JOIN study_round r ON r.group_id = s.group_id AND r.round_no = s.round_no
    JOIN attendance_session a ON a.study_round_id = r.id JOIN member m ON m.group_id = s.group_id
)
INSERT INTO attendance_record (session_id, enrollment_id, status, source)
SELECT session_id, enrollment_id, CASE mark WHEN 'O' THEN 'PRESENT' ELSE 'ABSENT_STUDY' END, 'DIRECT'
  FROM cell WHERE mark <> '-' ORDER BY session_id, seat;
DROP TABLE study_seed_round;

-- 위 회차에 모두 승인된 HOST 제출과 증빙을 붙인다. 승인되지 않은 회차는 파일 끝에서 넣는다. 제출자는 그룹장 계정이고 계정이 없으면 회장(1번)이다.
-- 아래 시각은 한국 시각이고, 시각을 적지 않은 회차는 진행일 낮 12시다. 저장은 제출 API와 같은 UTC 형식(toISOString)으로 한다.
WITH submitted (group_id, round_no, submitted_at) AS (VALUES
  (1, 1, '2026-08-04 21:15'), (1, 2, '2026-08-11 20:47'), (1, 3, '2026-08-18 19:32'),
  (2, 1, '2026-08-04 21:30'), (2, 2, '2026-08-11 20:50'),
  (3, 1, '2026-08-04 21:15'), (3, 2, '2026-08-11 20:47'), (3, 3, '2026-08-18 19:32'),
  (6, 1, '2026-08-07 20:10'), (6, 2, '2026-08-14 19:55')
), filled AS (
  SELECT r.group_id, w.id AS week_id, r.round_no, COALESCE(a.id, 1) AS submitted_by,
         strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(s.submitted_at, r.held_on || ' 12:00') || '+09:00') AS submitted_at
    FROM study_round r JOIN activity_group g ON g.id = r.group_id
    JOIN season_week w ON w.activity_season_id = g.activity_season_id AND r.held_on BETWEEN w.start_date AND w.end_date
    JOIN admin_group_leader l ON l.current_group_id = g.id
    JOIN member_enrollment e ON e.id = l.enrollment_id
    LEFT JOIN admin a ON a.member_id = e.member_id
    LEFT JOIN submitted s ON s.group_id = r.group_id AND s.round_no = r.round_no
)
INSERT INTO attendance_submission (group_id, week_id, round_no, status, submitted_by, submitted_at, reviewed_by, reviewed_at)
SELECT group_id, week_id, round_no, 'CONFIRMED', submitted_by, submitted_at, 1, submitted_at
  FROM filled ORDER BY group_id, round_no;
INSERT INTO submission_item (submission_id, slot_key, round_no, held_on, study_row, enrollment_id, status)
SELECT sub.id, 'R' || r.round_no || ':' || s.study_row, r.round_no,
       CASE WHEN s.study_row = 'GENERAL' THEN r.held_on END, s.study_row, rec.enrollment_id, rec.status
  FROM attendance_submission sub JOIN study_round r ON r.group_id = sub.group_id AND r.round_no = sub.round_no
  JOIN attendance_session s ON s.study_round_id = r.id JOIN attendance_record rec ON rec.session_id = s.id;
-- 마지막 회차가 아닌 멘멘 제출에는 활동 보고서(PDF)도 있다.
INSERT INTO submission_evidence (submission_id, evidence_type, s3_key, content_type, file_size)
SELECT id, 'PHOTO', '/images/study/sample-study-photo.jpg', 'image/jpeg', 24853 FROM attendance_submission
UNION ALL
SELECT sub.id, 'PDF', '/files/study/sample-mentoring-report.pdf', 'application/pdf', 16792
  FROM attendance_submission sub JOIN activity_group g ON g.id = sub.group_id
 WHERE g.study_kind = 'MENMEN' AND sub.round_no < g.planned_sessions;
UPDATE attendance_record SET source = 'SUBMISSION'
 WHERE session_id IN (SELECT id FROM attendance_session WHERE activity_type = 'STUDY');

-- 승인된 제출이 없는 일반 스터디 회차. 한 자리가 구성원 한 명이고 표시는 위와 같다.
-- PENDING은 검토 대기 제출, DIRECT는 운영진 직접 입력(일부만 있으면 일부 입력, 모두 -이면 미제출)이다.
-- submitted_at은 한국 시각이고 없으면 진행일 21시다. 42번 5회차와 49번 10회차는 그 주가 지난 뒤 낸 지각 제출이다.
CREATE TEMP TABLE study_seed_open (group_id INTEGER, round_no INTEGER, kind TEXT, marks TEXT, submitted_at TEXT);
INSERT INTO study_seed_open VALUES
  (40, 8, 'PENDING', 'OOXO', NULL),
  (41, 1, 'PENDING', 'OOOO', NULL), (41, 2, 'PENDING', 'OXOO', NULL), (41, 3, 'PENDING', 'OOOX', NULL),
  (42, 2, 'DIRECT', 'OOOX', NULL), (42, 3, 'DIRECT', 'OO--', NULL), (42, 4, 'DIRECT', '----', NULL),
  (42, 5, 'PENDING', 'OOOO', '2026-10-22 22:10'), (42, 6, 'PENDING', 'OXOO', NULL),
  (49, 7, 'DIRECT', 'OOOX', NULL), (49, 8, 'DIRECT', 'OX--', NULL), (49, 9, 'DIRECT', '----', NULL),
  (49, 10, 'PENDING', 'OOXO', '2026-05-18 22:10');
INSERT INTO study_round (group_id, round_no, held_on)
SELECT o.group_id, o.round_no, d.held_on
  FROM study_seed_open o JOIN activity_group g ON g.id = o.group_id
  JOIN study_seed_date d ON d.season_id = g.activity_season_id AND d.round_no = o.round_no
 WHERE o.kind = 'DIRECT';
INSERT INTO attendance_session (activity_season_id, activity_type, study_round_id, study_row)
SELECT g.activity_season_id, 'STUDY', r.id, 'GENERAL'
  FROM study_seed_open o JOIN activity_group g ON g.id = o.group_id
  JOIN study_round r ON r.group_id = o.group_id AND r.round_no = o.round_no
 WHERE o.kind = 'DIRECT';
INSERT INTO attendance_submission (group_id, week_id, round_no, status, submitted_by, submitted_at)
SELECT o.group_id, w.id, o.round_no, 'PENDING', COALESCE(a.id, 1),
       strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(o.submitted_at, d.held_on || ' 21:00') || '+09:00')
  FROM study_seed_open o JOIN activity_group g ON g.id = o.group_id
  JOIN study_seed_date d ON d.season_id = g.activity_season_id AND d.round_no = o.round_no
  JOIN season_week w ON w.activity_season_id = g.activity_season_id AND d.held_on BETWEEN w.start_date AND w.end_date
  JOIN admin_group_leader l ON l.current_group_id = g.id
  JOIN member_enrollment e ON e.id = l.enrollment_id
  LEFT JOIN admin a ON a.member_id = e.member_id
 WHERE o.kind = 'PENDING';
CREATE TEMP TABLE study_seed_cell AS
SELECT o.group_id, o.round_no, o.kind, m.enrollment_id, d.held_on, substr(o.marks, m.seat, 1) AS mark
  FROM study_seed_open o JOIN activity_group g ON g.id = o.group_id
  JOIN study_seed_date d ON d.season_id = g.activity_season_id AND d.round_no = o.round_no
  JOIN (SELECT group_id, enrollment_id, ROW_NUMBER() OVER (PARTITION BY group_id ORDER BY id) AS seat FROM group_membership) m
    ON m.group_id = o.group_id;
INSERT INTO attendance_record (session_id, enrollment_id, status, source)
SELECT a.id, c.enrollment_id, CASE c.mark WHEN 'O' THEN 'PRESENT' ELSE 'ABSENT_STUDY' END, 'DIRECT'
  FROM study_seed_cell c JOIN study_round r ON r.group_id = c.group_id AND r.round_no = c.round_no
  JOIN attendance_session a ON a.study_round_id = r.id
 WHERE c.kind = 'DIRECT' AND c.mark <> '-';
INSERT INTO submission_item (submission_id, slot_key, round_no, held_on, study_row, enrollment_id, status)
SELECT sub.id, 'R' || c.round_no || ':GENERAL', c.round_no, c.held_on, 'GENERAL', c.enrollment_id,
       CASE c.mark WHEN 'O' THEN 'PRESENT' ELSE 'ABSENT_STUDY' END
  FROM study_seed_cell c JOIN attendance_submission sub ON sub.group_id = c.group_id AND sub.round_no = c.round_no
 WHERE c.kind = 'PENDING';
INSERT INTO submission_evidence (submission_id, evidence_type, s3_key, content_type, file_size)
SELECT sub.id, 'PHOTO', '/images/study/sample-study-photo.jpg', 'image/jpeg', 24853
  FROM study_seed_open o JOIN attendance_submission sub ON sub.group_id = o.group_id AND sub.round_no = o.round_no
 WHERE o.kind = 'PENDING';
DROP TABLE study_seed_open;
DROP TABLE study_seed_cell;
DROP TABLE study_seed_date;
