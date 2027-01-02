/**
 * 계정 통합 목록을 임시 DB에서 만든다. 임시 API(adminAccountRoutes)만 쓴다.
 * 운영진 계정과 HOST 계정(admin.role = 'HOST')을 회원(member.id) 단위로 합치고,
 * 이번 반기 맡은 그룹은 현재 그룹장(admin_group_leader)으로 찾는다. 회원 한 명에 계정은 하나라서 한 사람은 둘 중 하나만 가진다.
 */
import type { Database } from 'sql.js';

import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { queryAll } from '@/shared/db/createDatabase';

import type { AccountHolder, HostLogin, LeaderGroup } from '../model/types';
import { listAdminRows, toAdminAccount } from './adminAccountRepository';

interface HostLoginRow extends Record<string, unknown> {
  id: number;
  member_id: number;
  username: string;
  holder_name: string;
  holder_name_suffix: string | null;
  holder_term: number;
  holder_track: string;
}

interface LeaderGroupRow extends Record<string, unknown> {
  leader_id: number;
  id: number;
  name: string;
  group_type: 'ADV_TEAM' | 'STUDY';
  study_kind: 'MENMEN' | 'GENERAL' | null;
}

const groupByKey = <T>(rows: readonly T[], keyOf: (row: T) => number): Map<number, T[]> => {
  const grouped = new Map<number, T[]>();
  rows.forEach((row) => grouped.set(keyOf(row), [...(grouped.get(keyOf(row)) ?? []), row]));
  return grouped;
};

/** 계정을 가진 사람 전체. 순서는 운영진 계정 생성 순, 그다음 HOST 계정만 있는 사람이다. */
export function listAccountHolders(db: Database): AccountHolder[] {
  const admins = listAdminRows(db).map((row) => toAdminAccount(db, row));
  const hostRows = queryAll<HostLoginRow>(
    db,
    `SELECT a.id, a.member_id, a.username,
            u.name AS holder_name, u.name_suffix AS holder_name_suffix, u.term AS holder_term, u.track AS holder_track
       FROM admin a JOIN member u ON u.id = a.member_id
      WHERE a.role = 'HOST'
      ORDER BY a.created_at, a.id`,
  );
  const groups = groupByKey(
    queryAll<LeaderGroupRow>(
      db,
      `SELECT e.member_id AS leader_id, g.id, g.name, g.group_type, g.study_kind
         FROM activity_group g
         JOIN admin_group_leader l ON l.current_group_id = g.id
         JOIN member_enrollment e ON e.id = l.enrollment_id
         JOIN activity_season s ON s.id = g.activity_season_id AND s.status = 'ACTIVE'
        ORDER BY g.group_type, g.name`,
    ),
    (row) => row.leader_id,
  );
  const hostsByKey = groupByKey(hostRows, (row) => row.member_id);

  const toLogins = (rows: readonly HostLoginRow[]): HostLogin[] =>
    rows.map((row) => ({
      id: String(row.id),
      username: row.username,
      // 임시 DB는 HOST 계정을 비활성화하지 않고(정리할 때 지운다) 마지막 접속 시각을 기록하지 않는다.
      active: true,
      lastLogin: null,
    }));
  const toGroups = (userId: number | null): LeaderGroup[] =>
    (userId ? (groups.get(userId) ?? []) : []).map((row) => ({
      teamId: String(row.id),
      name: row.name,
      groupType: row.group_type === 'ADV_TEAM' ? 'ADV' : 'STUDY',
      studyKind:
        row.study_kind === null ? null : row.study_kind === 'MENMEN' ? 'MENTORING' : 'GENERAL',
    }));

  const fromAdmins: AccountHolder[] = admins.map((account) => ({
    key: account.member_id,
    userId: account.member_id,
    name: account.display_name,
    term: account.term,
    track: account.track,
    adminAccount: account,
    hostLogins: toLogins(hostsByKey.get(account.member_id) ?? []),
    leaderGroups: toGroups(account.member_id),
  }));
  const adminUserIds = new Set(admins.map((account) => account.member_id));
  const hostOnly: AccountHolder[] = [...hostsByKey.entries()]
    .filter(([key]) => !adminUserIds.has(key))
    .map(([userId, rows]) => ({
      key: userId,
      userId,
      name: displayNameOf(rows[0].holder_name, rows[0].holder_name_suffix),
      term: rows[0].holder_term,
      track: rows[0].holder_track,
      adminAccount: null,
      hostLogins: toLogins(rows),
      leaderGroups: toGroups(userId),
    }));
  return [...fromAdmins, ...hostOnly];
}
