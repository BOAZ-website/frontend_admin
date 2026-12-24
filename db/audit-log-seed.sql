-- 임시 DB 시드: 감사 로그 예시.

-- 감사 로그 예시. 콘텐츠·리크루팅·평가 화면은 아직 API에 연결되지 않아, 그 기록은 이 예시로만 보인다.
-- 콘텐츠의 첨부 파일(files: 이름과 올린 주소)도 예시 값이다. 사진 주소는 아카이빙 화면의 예시 사진과 같다.
-- 콘텐츠 API가 붙으면 그 API가 파일을 올린 뒤 받은 주소(S3 URL)를 같은 모양으로 기록에 남긴다.
-- API 경로(api_method·api_path)는 임시 API에 있는 경로만 적고, 아직 API가 없는 화면의 기록은 NULL로 둔다.
-- 수행자는 위 운영진 계정(admin.id), 대상은 위 시드 데이터의 id다.
-- 대상 id는 시드에 있는 id이고, 시각은 대상이 만들어진 시각과 맞춘다.
-- 상세(detail)는 화면 예시라 임시 API가 실제로 남기는 모양(audit.ts와 각 라우트의 audit)보다 간단한 행이 있다.
-- 지운 콘텐츠(87번)만 시드에 대상이 없다.
INSERT INTO audit_log (occurred_at, actor_admin_id, action, target_type, target_ids, api_method, api_path, detail, ip) VALUES
  ('2026-07-20 14:02:11', 9, 'RECRUITMENT_CREATE', 'RECRUITMENT', '["1"]', NULL, NULL, '{"label":"28기 모집 공고"}', '10.0.12.31'),
  ('2026-08-10 10:15:42', 6, 'RECRUITMENT_UPDATE', 'RECRUITMENT', '["1"]', NULL, NULL, '{"label":"28기 모집 공고","fields":["end_date"]}', '10.0.12.44'),
  ('2026-08-25 23:59:59', 9, 'RECRUITMENT_CLOSE', 'RECRUITMENT', '["1"]', NULL, NULL, '{"label":"28기 모집 공고"}', '10.0.12.31'),
  ('2026-09-04 18:20:05', 2, 'DECISION_CONFIRM', 'APPLICATION', '["101"]', 'PATCH', '/api/v1/admin/recruitment/applicants/101/final-decision', '{"changes":{"final_decision":["PENDING","PASS"]},"request":{"final_decision":"PASS"}}', '10.0.12.18'),
  ('2026-07-03 11:04:37', 2, 'MEMBER_CREATE', 'USER', '["83"]', 'POST', '/api/v1/admin/members', '{"request":{"name":"(비공개)","term":27,"track":"ANALYSIS","status":"ACTIVE"}}', '10.0.12.18'),
  ('2026-09-04 18:24:30', 2, 'DECISION_CONFIRM', 'APPLICATION', '["104"]', 'PATCH', '/api/v1/admin/recruitment/applicants/104/final-decision', '{"changes":{"final_decision":["PENDING","PASS"]},"request":{"final_decision":"PASS"}}', '10.0.12.18'),
  ('2026-07-02 09:00:00', 1, 'ADMIN_ACCOUNT_CREATE', 'ADMIN', '["10"]', 'POST', '/api/v1/admin/accounts', '{"role":"TEAM","teamName":"운영지원팀","isLeader":false,"permissions":["ADMIN_ACCOUNT_SELF_WRITE","ATTENDANCE_BASE_WRITE","ATTENDANCE_BASE_READ","ATTENDANCE_ADV_WRITE","ATTENDANCE_ADV_READ","ATTENDANCE_STUDY_WRITE","ATTENDANCE_STUDY_READ","ATTENDANCE_EVENT_WRITE","ATTENDANCE_EVENT_READ","ATTENDANCE_SCORE_WRITE","ATTENDANCE_SCORE_READ","ATTENDANCE_ADV_ENTRY_WRITE","ATTENDANCE_ADV_ENTRY_READ","ATTENDANCE_STUDY_ENTRY_WRITE","ATTENDANCE_STUDY_ENTRY_READ","HOST_ACCOUNT_WRITE","HOST_ACCOUNT_READ","SCORE_RULE_WRITE","SCORE_RULE_READ","EVALUATION_OWN_TRACK_WRITE","FINAL_DECISION_READ"],"request":{"member_id":23,"username":"boaz_ops_3","password":"(비공개)","team_name":"운영지원팀","is_leader":false}}', '10.0.12.7'),
  ('2026-08-01 10:00:00', 1, 'PERMISSION_CHANGE', 'ADMIN', '["6"]', 'PUT', '/api/v1/admin/accounts/6/permissions', '{"added":["CONTENT_WRITE"],"request":{"permissions":["ADMIN_ACCOUNT_SELF_WRITE","CONTENT_WRITE","EVALUATION_OWN_TRACK_WRITE","FINAL_DECISION_READ"]}}', '10.0.12.7'),
  ('2026-09-16 13:22:09', 5, 'ADMIN_PASSWORD_RESET', 'ADMIN', '["7"]', 'PATCH', '/api/v1/admin/accounts/7/password', '{"request":{"new_password":"(비공개)"}}', '10.0.12.52'),
  ('2026-09-18 20:11:33', 4, 'TEAM_CREATE', 'TEAM', '["5"]', 'POST', '/api/v1/admin/attendance/seasons/27/groups',
   json_object('group', 'STUDY', 'label', 'LLM Agent & RAG 스터디', 'request', json_object('group_type', 'STUDY', 'study_kind', 'GENERAL', 'season_period_id', 12, 'name', '(비공개)', 'planned_sessions', 12,
     'member_enrollment_ids', json((SELECT json_group_array(id) FROM member_enrollment WHERE activity_season_id = 27 AND member_id IN (46, 47, 81))), 'leader_enrollment_id', (SELECT id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = 46))), '10.0.12.60'),
  ('2026-09-18 20:14:02', 4, 'TEAM_MEMBER_ADD', 'TEAM', '["5"]', 'POST', '/api/v1/admin/attendance/groups/5/memberships',
   json_object('group', 'STUDY', 'label', 'LLM Agent & RAG 스터디', 'request', json_object('enrollment_id', (SELECT id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = 82))), '10.0.12.60'),
  ('2026-07-05 10:02:51', 8, 'TEAM_CREATE', 'TEAM', '["6"]', 'POST', '/api/v1/admin/attendance/seasons/27/groups',
   json_object('group', 'STUDY', 'label', '쿠버네티스 스터디', 'request', json_object('group_type', 'STUDY', 'study_kind', 'GENERAL', 'season_period_id', 11, 'name', '(비공개)', 'planned_sessions', 7,
     'member_enrollment_ids', json((SELECT json_group_array(id) FROM member_enrollment WHERE activity_season_id = 27 AND member_id IN (18, 47, 53, 74, 76))), 'leader_enrollment_id', (SELECT id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = 74))), '10.0.12.63'),
  ('2026-09-22 21:40:18', 4, 'ATTENDANCE_EDIT', 'TEAM', '["1"]', 'PUT', '/api/v1/admin/attendance/study/records',
   json_object('group', 'STUDY', 'label', 'A조', 'request', json_object('group_id', 1, 'round_no', 3, 'study_row', 'MENMEN',
     'cells', json_array(json_object('enrollment_id', (SELECT id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = 15), 'status', 'ABSENT_STUDY', 'version', 0, 'reason', '개인 일정으로 인한 결석')))), '10.0.12.60'),
  ('2026-08-18 19:32:00', 1, 'ATTENDANCE_SUBMIT', 'TEAM', '["1"]', 'PUT', '/api/v1/admin/attendance/leader/groups/1/rounds/3/submission',
   json_object('group', 'STUDY', 'label', 'A조', 'request', json_object('data', json_object('version', NULL,
     'items', json((SELECT json_group_array(json_object('enrollment_id', e.id, 'study_row', r.value, 'status', CASE e.member_id WHEN 15 THEN 'ABSENT_STUDY' ELSE 'PRESENT' END)) FROM member_enrollment e, json_each('["MENMEN","CHINBA"]') r WHERE e.activity_season_id = 27 AND e.member_id IN (15, 71, 72, 73)))))), '10.0.12.7'),
  ('2026-07-01 15:05:27', 3, 'SCORE_RULE_UPDATE', 'SCORE_RULE', '["rule-27"]', 'PATCH', '/api/v1/score-rules/rule-27', '{"fields":["unexcusedAbsent"],"label":"Version 3","request":{"unexcusedAbsentPenalty":-4}}', '10.0.12.25'),
  ('2026-09-26 11:12:44', 6, 'CONTENT_CREATE', 'CONTENT', '["3"]', 'POST', '/api/v1/admin/archiving/projects', '{"kind":"ARCHIVE","label":"공모전 수상작 다시 보기 대시보드","files":[{"name":"대표이미지.jpg","url":"https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=800&auto=format&fit=crop&q=80"},{"name":"발표자료.pdf","url":null},{"name":"결과보고서.pdf","url":null}],"request":{"title":"공모전 수상작 다시 보기 대시보드","team_name":"VizLab","term":20,"track":"VISUALIZATION","content_date":"2026-01-20","links":{"slideshare":"https://slideshare.net/boaz/viz-awards","web":"https://vizlab.boaz.com"},"files":[{"name":"대표이미지.jpg","url":"https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=800&auto=format&fit=crop&q=80"},{"name":"발표자료.pdf","url":null},{"name":"결과보고서.pdf","url":null}]}}', '10.0.12.44'),
  ('2026-09-27 17:33:09', 6, 'CONTENT_UPDATE', 'CONTENT', '["7"]', 'PATCH', '/api/v1/admin/reviews/7',
   json_object('kind', 'REVIEW', 'label', '26기 수료자 후기', 'fields', json_array('content'), 'request', json_object('content', (SELECT content FROM review WHERE id = 7))), '10.0.12.44'),
  ('2026-09-30 09:58:16', 7, 'CONTENT_CREATE', 'CONTENT', '["2"]', 'POST', '/api/v1/admin/faqs',
   (SELECT json_object('kind', 'FAQ', 'label', question, 'request', json_object('category', category, 'question', question, 'answer', answer, 'order_num', order_num)) FROM faq WHERE id = 2), '10.0.12.71'),
  ('2026-10-02 14:27:35', 6, 'CONTENT_DELETE', 'CONTENT', '["87"]', 'DELETE', '/api/v1/admin/archiving/activities/87', '{"kind":"ARCHIVE","label":"24기 시각화 프로젝트 사진","files":[{"name":"발표회_01.jpg","url":"https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800&auto=format&fit=crop&q=80"},{"name":"발표회_02.jpg","url":"https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?w=800&auto=format&fit=crop&q=80"}]}', '10.0.12.44'),
  ('2026-10-04 19:03:58', 5, 'MEMBER_UPDATE', 'USER', '["51"]', 'PATCH', '/api/v1/admin/members/51', '{"fields":["status"],"request":{"status":"WITHDRAWN"}}', '10.0.12.52'),
  ('2026-07-02 12:00:00', 1, 'OPERATOR_ASSIGN', 'USER', '["55"]', NULL, NULL, '{"teamName":"운영지원팀","previousTeamName":null}', '10.0.12.7'),
  ('2026-10-08 22:15:47', 8, 'ATTENDANCE_EDIT', 'TEAM', '["6"]', 'PUT', '/api/v1/admin/attendance/study/records',
   json_object('group', 'STUDY', 'label', '쿠버네티스 스터디', 'request', json_object('group_id', 6, 'round_no', 2, 'study_row', 'GENERAL', 'held_on', '2026-07-13',
     'cells', json_array(json_object('enrollment_id', (SELECT id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = 47), 'status', 'ABSENT_STUDY', 'version', 0, 'reason', '개인 일정으로 인한 결석')))), '10.0.12.63'),
  ('2026-09-05 13:09:30', 4, 'EVENT_CREATE', 'EVENT', '["evt_ex_general"]', 'POST', '/api/v1/events', '{"label":"2026 하반기 일반 행사","request":{"id":"evt_ex_general","title":"2026 하반기 일반 행사","status":"UPCOMING","date":"","startTime":"15:00","endTime":"22:00","location":"","allowExternal":false,"checkinMethod":"MANUAL","checkinCode":"0905","customFields":[],"attendanceFormat":"GENERAL","sessionLabels":["MT","해커톤","컨퍼톡","홈커밍데이"],"targetTerms":[26,27],"targetTracks":["ANALYSIS","ENGINEERING","VISUALIZATION"],"totalTargetCount":0,"internalAttendedCount":0,"externalAttendedCount":0,"createdAt":"2026-09-05"}}', '10.0.12.60'),
  ('2026-10-12 16:21:03', 7, 'CONTENT_CREATE', 'CONTENT', '["1"]', 'POST', '/api/v1/admin/curriculums',
   (SELECT json_object('kind', 'CURRICULUM', 'label', '분석 커리큘럼', 'request', json_object('track', track, 'curriculum_steps', json(curriculum_steps))) FROM curriculum WHERE id = 1), '10.0.12.71'),
  ('2026-07-01 18:36:52', 3, 'SCORE_RULE_ACTIVATE', 'SCORE_RULE', '["rule-27"]', 'POST', '/api/v1/score-rules/rule-27/activate', '{"label":"Version 3"}', '10.0.12.25'),
  ('2026-10-17 18:02:26', 1, 'HOST_ACCOUNT_UPDATE', 'HOST', '["101"]', NULL, NULL, '{"fields":["permissions"],"label":"host_c","request":{"permissions":["STUDY"]}}', '10.0.12.7');

-- HOST 계정(admin.id 101, host_c)이 한 기록과, 지금은 운영진 계정이 지워진 사람(admin.id 99)이 한 기록.
-- 수행자 회원 id와 등급을 함께 남긴다(위 예시는 비워 두어, 조회할 때 지금 계정에서 찾는다).
INSERT INTO audit_log (occurred_at, actor_admin_id, actor_user_id, actor_role, action, target_type, target_ids, api_method, api_path, detail, ip) VALUES
  ('2026-08-20 17:42:05', 99, 8, 'TEAM', 'CONTENT_UPDATE', 'CONTENT', '["1"]', 'PATCH', '/api/v1/admin/faqs/1',
   (SELECT json_object('kind', 'FAQ', 'label', question, 'fields', json_array('answer'), 'request', json_object('answer', answer)) FROM faq WHERE id = 1), '10.0.12.39'),
  ('2026-09-23 22:05:13', 101, 45, 'HOST', 'ATTENDANCE_SUBMIT', 'TEAM', '["4"]', 'PUT', '/api/v1/admin/attendance/leader/groups/4/rounds/3/submission',
   json_object('group', 'STUDY', 'label', (SELECT name FROM activity_group WHERE id = 4), 'request', json_object('data', json_object('version', NULL, 'held_on', '2026-09-21',
     'items', json((SELECT json_group_array(json_object('enrollment_id', e.id, 'study_row', r.value, 'status', CASE e.member_id WHEN 45 THEN 'ABSENT_STUDY' ELSE 'PRESENT' END)) FROM member_enrollment e, json_each('["GENERAL"]') r WHERE e.activity_season_id = 27 AND e.member_id IN (45, 78, 79, 80)))))), '10.0.12.88');
