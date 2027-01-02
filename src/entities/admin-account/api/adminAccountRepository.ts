/**
 * 운영진 계정·권한 임시 DB 저장소. 임시 API(adminAccountRoutes)만 쓴다.
 * 유효 권한 계산은 백엔드 EffectivePermissions와 같다: 기본 세트 − 제외 + 추가 + 맡은 그룹 파생.
 */
import type { Database } from 'sql.js';

import { isFullAccessAccount } from '@/shared/api/mock/fullAccessAccount';
import { groupStates } from '@/shared/api/mock/groupState';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { localDateTime } from '@/shared/lib/date';

import {
  PERMISSIONS,
  baseSetKeyOf,
  isEffectivelyAllowed,
  type LeadershipGroup,
  type PermissionOverrides,
} from '../model/permissions';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';

import type { AccountRole, AdminAccount, MyAccount } from '../model/types';

/** admin 테이블의 열과, 계정 주인 회원(member)에서 합쳐 읽는 이름·기수·부문. */
export interface AdminFields {
  id: number;
  member_id: number;
  username: string;
  /** 임시 DB 전용 평문(실제 서버는 해시). */
  password: string;
  role: AccountRole;
  /** member.name */
  name: string;
  /** member.name_suffix. 동명이인이면 출생연도 끝 두 자리. */
  name_suffix: string | null;
  /** member.track */
  track: string;
  /** member.term */
  term: number;
  team_name: MyAccount['team_name'];
  /** 0 또는 1. 그 팀의 팀장인지. */
  is_team_lead: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export type AdminRow = AdminFields & Record<string, unknown>;

/** 계정과 계정 주인 회원을 합쳐 읽는다. 이름·기수·부문은 member에만 있다. */
const SELECT_ADMIN = `
  SELECT a.id, a.member_id, a.username, a.password, a.role, a.team_name, a.is_team_lead,
         a.created_by, a.created_at, a.updated_at,
         u.name, u.name_suffix, u.term, u.track
    FROM admin a
    JOIN member u ON u.id = a.member_id`;

/** 운영진 계정 목록. HOST 계정(스터디장·ADV 팀장)은 그룹 계정 관리에서 다루므로 빼고 읽는다. */
export const listAdminRows = (db: Database): AdminRow[] =>
  queryAll<AdminRow>(db, `${SELECT_ADMIN} WHERE a.role <> 'HOST' ORDER BY a.created_at, a.id`);

/** 계정 하나(운영진·HOST 모두). */

export const findAdminRow = (db: Database, id: number): AdminRow | undefined =>
  queryAll<AdminRow>(db, `${SELECT_ADMIN} WHERE a.id = ?`, [id])[0];

/** 그 회원에게 이미 계정(운영진·HOST)이 있는지(회원 한 명에 계정 하나). */
export const hasAdminAccount = (db: Database, userId: number): boolean =>
  queryAll(db, 'SELECT 1 FROM admin WHERE member_id = ?', [userId]).length > 0;

/** 계정별 예외를 권한 이름 → 추가(true)·제외(false) 형태로 읽는다. */
export function overridesOf(db: Database, adminId: number): PermissionOverrides {
  const rows = queryAll<{ permission: string; effect: string }>(
    db,
    'SELECT permission, effect FROM admin_permission_override WHERE admin_id = ?',
    [adminId],
  );
  return Object.fromEntries(rows.map((row) => [row.permission, row.effect === 'GRANT']));
}

/**
 * 맡은 그룹의 종류(ADV·STUDY). 그룹이 몇 개든 종류별로 한 번씩만 나온다.
 * 진행 중인 그룹만 센다(설계 4.1). 시작 전·종료된 그룹의 팀장에게는 담당 그룹 권한(_OWN_GROUP_)이 생기지 않는다.
 */
function leadershipOf(db: Database, adminId: number): LeadershipGroup[] {
  // 운영 기간이 끝난 스터디도 반기가 진행 중이면 담당으로 본다(ATT-70). 빈 날짜를 넘겨 기간 종료 판정을 끈다.
  const states = groupStates(db, '');
  const types = queryAll<{ group_id: number; group_type: LeadershipGroup }>(
    db,
    `SELECT g.id AS group_id, CASE g.group_type WHEN 'ADV_TEAM' THEN 'ADV' ELSE 'STUDY' END AS group_type
       FROM admin a
       JOIN member_enrollment e ON e.member_id = a.member_id
       JOIN admin_group_leader l ON l.enrollment_id = e.id AND l.revoked_at IS NULL
       JOIN activity_group g ON g.id = l.group_id
      WHERE a.id = ?
      ORDER BY g.group_type`,
    [adminId],
  )
    .filter((row) => states.get(row.group_id) === 'IN_PROGRESS')
    .map((row) => row.group_type);
  return [...new Set(types)];
}

/** 기본 세트 − 제외 + 추가 + 맡은 그룹 파생으로 계산한 유효 권한. */
function effectivePermissionsOf(
  row: AdminRow,
  leadership: LeadershipGroup[],
  overrides: PermissionOverrides,
): string[] {
  const subject = { role: row.role, teamName: row.team_name, leadership, overrides };
  return PERMISSIONS.filter(
    (p) => isFullAccessAccount(row) || isEffectivelyAllowed(p, subject),
  ).map((p) => p.key);
}

/** 계정 행을 응답(ADMIN-01·03) 형태로 만들고, 권한 화면에 쓰는 기본 권한 세트·맡은 그룹·예외·유효 권한을 붙인다. */
export function toAdminAccount(db: Database, row: AdminRow): AdminAccount {
  const leadership = leadershipOf(db, row.id);
  const overrides = overridesOf(db, row.id);
  return {
    admin_id: row.id,
    member_id: row.member_id,
    username: row.username,
    role: row.role,
    name: row.name,
    display_name: displayNameOf(row.name, row.name_suffix),
    track: row.track,
    term: row.term,
    team_name: row.team_name,
    is_leader: row.is_team_lead === 1,
    created_by: row.created_by,
    // 백엔드 응답 형식(yyyy-MM-ddTHH:mm:ss)에 맞춘다. 임시 DB는 SQLite datetime 형식(공백)으로 저장한다.
    created_at: row.created_at.replace(' ', 'T'),
    updated_at: row.updated_at.replace(' ', 'T'),
    base_set_key: baseSetKeyOf(row.role, row.team_name),
    leadership,
    overrides,
    effective_permissions: effectivePermissionsOf(row, leadership, overrides),
  };
}

/** 내 계정 응답(ADMIN-07). 상단바 표시와 메뉴 제어에 쓰는 다섯 필드만 준다. */
export function toMyAccount(db: Database, row: AdminRow): MyAccount {
  return {
    admin_id: row.id,
    name: row.name,
    display_name: displayNameOf(row.name, row.name_suffix),
    team_name: row.team_name,
    effective_permissions: effectivePermissionsOf(
      row,
      leadershipOf(db, row.id),
      overridesOf(db, row.id),
    ),
  };
}

const nowText = (): string => localDateTime();

export function insertAdmin(
  db: Database,
  values: Pick<
    AdminFields,
    'member_id' | 'username' | 'password' | 'role' | 'team_name' | 'created_by'
  > & { is_team_lead?: number },
): number {
  const now = nowText();
  execute(
    db,
    `INSERT INTO admin (member_id, username, password, role, team_name, is_team_lead, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      values.member_id,
      values.username,
      values.password,
      values.role,
      values.team_name,
      values.is_team_lead ?? 0,
      values.created_by,
      now,
      now,
    ],
  );
  return queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
}

/**
 * 계정에서 바꿀 수 있는 것은 역할·팀·팀장 여부뿐이다(ADMIN-02의 HOST 전환, ADMIN-04).
 * 이름·기수·부문은 회원 정보(member)에서 고친다. 팀장 여부는 다른 계정에 영향을 주지 않는다.
 */
export function updateAdmin(
  db: Database,
  row: Pick<AdminFields, 'id' | 'role' | 'team_name' | 'is_team_lead'>,
): void {
  execute(
    db,
    'UPDATE admin SET role = ?, team_name = ?, is_team_lead = ?, updated_at = ? WHERE id = ?',
    [row.role, row.team_name, row.is_team_lead, nowText(), row.id],
  );
}

export function updateAdminPassword(db: Database, id: number, password: string): void {
  execute(db, 'UPDATE admin SET password = ?, updated_at = ? WHERE id = ?', [
    password,
    nowText(),
    id,
  ]);
}

export function deleteAdmin(db: Database, id: number): void {
  execute(db, 'DELETE FROM admin WHERE id = ?', [id]);
}

/** 그 계정의 예외를 모두 지우고 새로 넣는다(백엔드 쓰기 방식과 같다). */
export function replaceOverrides(
  db: Database,
  adminId: number,
  overrides: PermissionOverrides,
  grantedBy: number,
): void {
  execute(db, 'DELETE FROM admin_permission_override WHERE admin_id = ?', [adminId]);
  const now = nowText();
  Object.entries(overrides).forEach(([permission, isGranted]) => {
    execute(
      db,
      `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [adminId, permission, isGranted ? 'GRANT' : 'REVOKE', grantedBy, now],
    );
  });
}
