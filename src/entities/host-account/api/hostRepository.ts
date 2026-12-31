/**
 * 그룹 계정 관리(HOST 계정)를 임시 DB(SQLite)에서 읽는 저장소 계층. 임시 API(hostRoutes)만 쓴다.
 * HOST 계정은 운영진 계정과 같은 admin 표에 role = 'HOST'로 있고, 계정 주인 회원(member_id)에 묶인다.
 * 맡은 그룹은 계정에 저장하지 않고 그룹의 현재 팀장(all_groups.leader_id)으로 정한다(설계문서 2026-11-06판 1.2·2.1).
 */
import type { Database } from 'sql.js';

import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type { Track } from '@/entities/track/model/track';
import { queryAll } from '@/shared/db/createDatabase';

import type { GroupLeaderAccountResponse } from '../model/dto';
import type { LeaderAccountRole } from '../model/types';

interface LeaderRow extends Record<string, unknown> {
  team_id: string;
  team_name: string;
  kind: 'GENERAL' | 'MENTORING';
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
 * 어느 그룹을 보여 줄지(진행 중인 그룹만)는 부르는 쪽이 teamIds로 정한다.
 */
export function listGroupLeaderAccounts(
  db: Database,
  groupType: GroupLeaderAccountResponse['group_type'],
  teamIds: ReadonlySet<string>,
): GroupLeaderAccountResponse[] {
  const isStudy = groupType === 'STUDY';
  return queryAll<LeaderRow>(
    db,
    `SELECT t.id AS team_id, t.team_name, t.kind, m.id AS member_id, m.name, m.name_suffix, m.term, m.track,
            a.id AS admin_id, a.username, a.role
       FROM all_groups t
       JOIN member m ON m.id = t.leader_id
       JOIN member_enrollment e
         ON e.member_id = m.id AND e.activity_season_id = t.semester_cohort AND e.deleted_at IS NULL
       LEFT JOIN admin a ON a.member_id = m.id
      WHERE t.group_type = ?
      ORDER BY m.term,
               CASE m.track WHEN 'ANALYSIS' THEN 0 WHEN 'VISUALIZATION' THEN 1 ELSE 2 END,
               m.name, m.id, t.team_name, t.sort_no`,
    [isStudy ? 'STUDY' : 'ADV'],
  )
    .filter((row) => teamIds.has(row.team_id))
    .map((row) => ({
      group_id: isStudy ? Number(row.team_id) : row.team_id,
      group_name: row.team_name,
      group_type: groupType,
      study_kind: isStudy ? (row.kind === 'MENTORING' ? 'MENMEN' : 'GENERAL') : null,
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
