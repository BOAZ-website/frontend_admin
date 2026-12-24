import type { Database } from 'sql.js';

import { studyGroupIdOf, syncStudyStorage } from '../src/shared/api/mock/studyStorage';
import { execute, queryAll } from '../src/shared/db/createDatabase';

type Call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => unknown;

/**
 * 시드 스터디(옛 팀 id)를 그룹 API(ATT-25, 28, 29, 31)로 다루는 테스트 도우미. 회원은 member.id로 받는다.
 * 권한 검사가 있으므로 그룹 쓰기 권한이 있는 계정으로 로그인한 뒤 부른다.
 */
export function studyGroupApi(db: Database, call: Call, teamId: string) {
  syncStudyStorage(db);
  const groupId = studyGroupIdOf(db, teamId);
  const path = `/api/v1/admin/attendance/groups/${groupId}`;
  const version = () => (call('GET', path) as { data: { version: number } }).data.version;
  const enrollmentOf = (memberId: number) =>
    queryAll<{ id: number }>(
      db,
      `SELECT e.id FROM member_enrollment e
         JOIN activity_group g ON g.activity_season_id = e.activity_season_id
        WHERE g.id = ? AND e.member_id = ? AND e.deleted_at IS NULL`,
      [groupId ?? null, memberId],
    )[0]?.id;
  return {
    groupId,
    /** 공식 출결이 있는 스터디는 409라 지우지 못하므로(ATT-28), 출결을 먼저 비운다. */
    removeWithAttendance: () => {
      const sessions =
        'SELECT id FROM attendance_session WHERE study_round_id IN (SELECT id FROM study_round WHERE group_id = ?)';
      execute(db, `DELETE FROM attendance_record WHERE session_id IN (${sessions})`, [
        groupId ?? null,
      ]);
      execute(db, `DELETE FROM attendance_session WHERE id IN (${sessions})`, [groupId ?? null]);
      call('DELETE', path, { version: version() });
    },
    addMember: (memberId: number) =>
      call('POST', `${path}/memberships`, {
        enrollment_id: enrollmentOf(memberId),
        version: version(),
      }),
    setLeader: (memberId: number) =>
      call('PUT', `${path}/leader`, { enrollment_id: enrollmentOf(memberId), version: version() }),
  };
}
