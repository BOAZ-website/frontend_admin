-- ─────────────────────────── 새 개발용 계정과 MASTER+평가 관련 추가 권한 생성 ───────────────────────────

--2. 관리자 계정 생성
INSERT INTO admin (id, user_id, username, password, role, team_name, created_by, created_at, updated_at)
VALUES (41, 'u_dev_full_access','boaz_dev_all','Boaz!2026', 'MASTER', '서비스운영팀', 1, datetime('now'), datetime('now'));

--3. 서류 평가·최종 합불 권한 추가. MASTER 기본 권한에 없는 것은 다른 부문 평가·최종 합불 변경 둘이다. 본인 부문 평가는 기본에도 있어 겹치고, 최종 합불 조회는 기본에 있어 넣지 않는다
INSERT INTO admin_permission_override(admin_id, permission, effect, granted_by, created_at)
VALUES
  (41, 'EVALUATION_OWN_TRACK_WRITE', 'GRANT', 1, datetime('now')),
  (41, 'EVALUATION_ALL_TRACK_WRITE', 'GRANT', 1, datetime('now')),
  (41, 'FINAL_DECISION_WRITE', 'GRANT', 1, datetime('now'));
