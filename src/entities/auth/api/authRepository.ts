/**
 * 로그인 계정 조회(임시 DB). 임시 API(authRoutes)와 세션 처리만 쓴다.
 * 운영진 계정과 스터디장·ADV 팀장의 HOST 계정이 모두 admin 표에 있어 admin.username·password로 확인한다.
 * 비밀번호는 비교에만 쓰고 응답(AuthSession)에는 담지 않는다.
 */
import type { Database } from 'sql.js';

import type { AccountRole } from '@/entities/admin-account/model/types';
import { queryAll } from '@/shared/db/createDatabase';

import type { AuthSession } from '../model/types';

interface AdminLoginRow extends Record<string, unknown> {
  id: number;
  member_id: number;
  username: string;
  password: string;
  role: AccountRole;
  team_name: string;
  name: string;
}

const SELECT_ADMIN_LOGIN = `
  SELECT a.id, a.member_id, a.username, a.password, a.role, a.team_name, u.name
    FROM admin a
    JOIN member u ON u.id = a.member_id`;

/** 아이디로 계정(운영진·HOST)을 찾는다. */
export const findAdminLogin = (db: Database, username: string): AdminLoginRow | undefined =>
  queryAll<AdminLoginRow>(db, `${SELECT_ADMIN_LOGIN} WHERE a.username = ?`, [username])[0];

/** 계정 id(admin.id)로 계정을 찾는다. 토큰 갱신에 쓴다. */
export const findAdminLoginById = (db: Database, adminId: number): AdminLoginRow | undefined =>
  queryAll<AdminLoginRow>(db, `${SELECT_ADMIN_LOGIN} WHERE a.id = ?`, [adminId])[0];

/** 로그인 아이디가 이미 있는지. 운영진 계정과 HOST 계정이 같은 admin 표라 한 번만 본다. */
export const isLoginUsernameTaken = (db: Database, username: string): boolean =>
  queryAll(db, 'SELECT 1 FROM admin WHERE username = ?', [username]).length > 0;

/** 비밀번호가 맞는지. */
export const isPasswordMatched = (stored: string, given: string): boolean => stored === given;

/** 계정 주인이 팀장인 현재 반기 ADV 팀. 여럿이면 ATT-67 목록처럼 팀 이름, id 순의 첫 팀이다. */
const advTeamIdOf = (db: Database, adminId: number): string | null =>
  queryAll<{ id: string }>(
    db,
    `SELECT CAST(g.id AS TEXT) AS id
       FROM admin a
       JOIN member_enrollment e ON e.member_id = a.member_id
       JOIN admin_group_leader l ON l.enrollment_id = e.id AND l.revoked_at IS NULL
       JOIN activity_group g ON g.id = l.group_id AND g.group_type = 'ADV_TEAM'
       JOIN activity_season s ON s.id = g.activity_season_id AND s.status = 'ACTIVE'
      WHERE a.id = ? ORDER BY g.name, g.id LIMIT 1`,
    [adminId],
  )[0]?.id ?? null;

export const toAdminSession = (db: Database, row: AdminLoginRow): AuthSession => {
  const isHost = row.role === 'HOST';
  return {
    kind: isHost ? 'HOST' : 'ADMIN',
    name: row.name,
    username: row.username,
    role: row.role,
    teamName: isHost ? null : row.team_name,
    accountId: row.id,
    advTeamId: advTeamIdOf(db, row.id),
  };
};
