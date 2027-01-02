/**
 * 그룹 계정 관리(HOST 계정)를 임시 DB(SQLite)에서 읽는 저장소 계층. 임시 API(hostRoutes)만 쓴다.
 * HOST 계정은 운영진 계정과 같은 admin 표에 role = 'HOST'로 있고, 계정 주인 회원(member_id)에 묶인다.
 * 맡은 그룹은 계정에 저장하지 않고 그룹의 현재 그룹장(admin_group_leader)으로 정한다(설계문서 2026-11-06판 1.2·2.1).
 */
import type { Database } from 'sql.js';

import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type { Track } from '@/entities/track/model/track';
import { queryAll } from '@/shared/db/createDatabase';

import type { GroupLeaderAccountResponse } from '../model/dto';
import type { LeaderAccountRole } from '../model/types';

interface LeaderRow extends Record<string, unknown> {
  group_id: number;
  group_name: string;
  study_kind: 'MENMEN' | 'GENERAL' | null;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
  track: Track;
  admin_id: number | null;
  username: string | null;
  role: LeaderAccountRole | null;
}

/**
 * 팀장이 있는 그룹마다 팀장과 그 계정(ADMIN-13).
 * 어느 그룹을 보여 줄지(진행 중인 그룹만)는 부르는 쪽이 groupIds로 정한다.
 */
export function listGroupLeaderAccounts(
  db: Database,
  groupType: GroupLeaderAccountResponse['group_type'],
  groupIds: ReadonlySet<number>,
): GroupLeaderAccountResponse[] {
  return queryAll<LeaderRow>(
    db,
    `SELECT g.id AS group_id, g.name AS group_name, g.study_kind, m.id AS member_id, m.name, m.name_suffix, m.term, m.track,
            a.id AS admin_id, a.username, a.role
       FROM activity_group g
       JOIN admin_group_leader l ON l.current_group_id = g.id
       JOIN member_enrollment e ON e.id = l.enrollment_id AND e.deleted_at IS NULL
       JOIN member m ON m.id = e.member_id
       LEFT JOIN admin a ON a.member_id = m.id
      WHERE g.group_type = ?
      ORDER BY m.term,
               CASE m.track WHEN 'ANALYSIS' THEN 0 WHEN 'VISUALIZATION' THEN 1 ELSE 2 END,
               m.name, m.id, g.name, g.id`,
    [groupType],
  )
    .filter((row) => groupIds.has(row.group_id))
    .map((row) => ({
      group_id: row.group_id,
      group_name: row.group_name,
      group_type: groupType,
      study_kind: row.study_kind,
      member_id: row.member_id,
      name: row.name,
      display_name: displayNameOf(row.name, row.name_suffix),
      term: row.term,
      track: row.track,
      admin_id: row.admin_id,
      username: row.username,
      role: row.role,
    }));
}
