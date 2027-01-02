import type { Database } from 'sql.js';

import { execute, queryAll } from '../src/shared/db/createDatabase';

type Call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => unknown;

/**
 * 그룹(activity_group.id)을 그룹 API(ATT-25, 28, 29, 31)로 다루는 테스트 도우미. 회원은 member.id로 받는다.
 * 권한 검사가 있으므로 그룹 쓰기 권한이 있는 계정으로 로그인한 뒤 부른다.
 */
export function groupApi(db: Database, call: Call, groupId: number) {
  const path = `/api/v1/admin/attendance/groups/${groupId}`;
  const version = () => (call('GET', path) as { data: { version: number } }).data.version;
  const enrollmentOf = (memberId: number) =>
    queryAll<{ id: number }>(
      db,
      `SELECT e.id FROM member_enrollment e
         JOIN activity_group g ON g.activity_season_id = e.activity_season_id
        WHERE g.id = ? AND e.member_id = ? AND e.deleted_at IS NULL`,
      [groupId, memberId],
    )[0]?.id;
  return {
    groupId,
    /** 공식 출결이 있는 스터디는 409라 지우지 못하므로(ATT-28), 출결을 먼저 비운다. */
    removeWithAttendance: () => {
      const sessions =
        'SELECT id FROM attendance_session WHERE study_round_id IN (SELECT id FROM study_round WHERE group_id = ?)';
      execute(db, `DELETE FROM attendance_record WHERE session_id IN (${sessions})`, [groupId]);
      execute(db, `DELETE FROM attendance_session WHERE id IN (${sessions})`, [groupId]);
      call('DELETE', path, { version: version() });
    },
    addMember: (memberId: number) =>
      call('POST', `${path}/memberships`, {
        enrollment_id: enrollmentOf(memberId),
        version: version(),
      }),
    removeMember: (memberId: number) =>
      call('DELETE', `${path}/memberships`, {
        enrollment_id: enrollmentOf(memberId),
        version: version(),
      }),
    setLeader: (memberId: number) =>
      call('PUT', `${path}/leader`, { enrollment_id: enrollmentOf(memberId), version: version() }),
  };
}

/** API를 거치지 않고 그룹장을 바꾼다. 반기 명단에 없는 회원이면 등록도 만든다. */
export function setGroupLeader(db: Database, groupId: number, memberId: number): void {
  execute(
    db,
    `INSERT OR IGNORE INTO member_enrollment (member_id, activity_season_id, season_role)
     SELECT ?, activity_season_id, 'COMPLETED' FROM activity_group WHERE id = ?`,
    [memberId, groupId],
  );
  execute(
    db,
    "UPDATE admin_group_leader SET revoked_at = datetime('now') WHERE current_group_id = ?",
    [groupId],
  );
  execute(
    db,
    `INSERT INTO admin_group_leader (group_id, enrollment_id, activity_season_id)
     SELECT g.id, e.id, g.activity_season_id FROM activity_group g
       JOIN member_enrollment e ON e.activity_season_id = g.activity_season_id AND e.member_id = ?
      WHERE g.id = ?`,
    [memberId, groupId],
  );
}

/** 계정 주인이 그룹장인 현재 반기 그룹 id(글자). ADV 먼저, 그룹 이름, id 순. */
export function orderedLedGroupsOf(db: Database, adminId: number): string[] {
  return queryAll<{ id: string }>(
    db,
    `SELECT CAST(g.id AS TEXT) AS id FROM admin a
       JOIN member_enrollment e ON e.member_id = a.member_id
       JOIN admin_group_leader l ON l.enrollment_id = e.id AND l.revoked_at IS NULL
       JOIN activity_group g ON g.id = l.group_id
       JOIN activity_season s ON s.id = g.activity_season_id AND s.status = 'ACTIVE'
      WHERE a.id = ? ORDER BY g.group_type, g.name, g.id`,
    [adminId],
  ).map((row) => row.id);
}

export const ledGroupsOf = (db: Database, adminId: number): string[] =>
  orderedLedGroupsOf(db, adminId).sort();

/** HOST 계정 발급(ATT-81) 요청 본문. 대상은 그룹의 현재 팀장이다. */
export function issueHostBody(db: Database, groupId: string, username: string, password: string) {
  const enrollmentId = queryAll<{ id: number }>(
    db,
    `SELECT e.id FROM admin_group_leader l JOIN member_enrollment e ON e.id = l.enrollment_id
      WHERE l.current_group_id = ? AND e.deleted_at IS NULL`,
    [groupId],
  )[0]?.id;
  return { enrollment_id: enrollmentId, username, password };
}
