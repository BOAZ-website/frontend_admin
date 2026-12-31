/**
 * 운영진 계정·권한 API. 백엔드 "Admin 권한 체계 재설계" 설계 문서의 동작을 따른다.
 *   · 요청마다 로그인한 계정의 유효 권한을 확인하고, 없으면 403을 돌려준다(@PreAuthorize 자리).
 *   · 본인 계정 여부·락아웃 방지처럼 대상을 봐야 하는 판정은 처리 함수 안에서 한다(ScopeGuard 자리).
 * 요청자는 임시 API 세션(session.ts, 로그인은 authRoutes.ts)에서 읽는다. 실제 서버는 JWT로 요청자를 안다.
 */
import type { Database } from 'sql.js';

import { listAccountHolders } from '@/entities/admin-account/api/accountHolderRepository';
import { syncOperatorRole } from '@/entities/club-member/api/clubMemberRepository';
import {
  deleteAdmin,
  findAdminRow,
  insertAdmin,
  listAdminRows,
  overridesOf,
  replaceOverrides,
  toAdminAccount,
  toMyAccount,
  updateAdmin,
  updateAdminPassword,
  type AdminRow,
} from '@/entities/admin-account/api/adminAccountRepository';
import {
  BASE_SET_COLUMNS,
  BASE_SET_RULES,
  LOCKOUT_GUARDED_PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSIONS,
  baseSetKeyOf,
  isEffectivelyAllowed,
  toOverrides,
  type PermissionOverrides,
} from '@/entities/admin-account/model/permissions';
import {
  compareTeamNames,
  GROUP_LEADER_TEAM,
  NEXT_PRESIDENT_TEAM,
  PRESIDENT_TEAM,
} from '@/entities/admin-account/model/teams';
import type { AuthSession } from '@/entities/auth/model/types';
import {
  ADMIN_TEAM_NAMES,
  type AdminAccount,
  type AdminRole,
  type MyAccount,
  type PermissionCatalog,
} from '@/entities/admin-account/model/types';
import { queryAll } from '@/shared/db/createDatabase';

import { isFullAccessAccount } from '../fullAccessAccount';
import { notFound } from '../queries';
import { ApiError, type MockRoute } from '../router';
import { currentSession, setSession } from '../session';
import { requireUnusedLoginUsername, restoreByUsername } from './authRoutes';
import {
  type Body,
  optionalBoolean,
  optionalPassword,
  readBody,
  requiredNewPassword,
  requiredPositiveInt,
  stringArray,
} from '../validate';

const ok = <T>(data: T) => ({ status: 200, data });
const badRequest = (code: string, message: string) => new ApiError(400, code, message);
const conflict = (code: string, message: string) => new ApiError(409, code, message);

// 아이디는 4~20자의 영문 소문자, 숫자, _만 받고(백엔드 ADMIN-02 @Pattern) 중복은 409다. 새 비밀번호는 백엔드 규칙대로 검사한다(validate.ts).

// ─── 요청자(임시 API 세션) ───
/**
 * 지금 로그인한 계정(운영진·HOST). 세션이 없거나 세션의 계정이 지워졌으면 401이다.
 * HOST 계정은 기본 권한 세트(그룹리더)에 있는 권한만 가지므로 운영진 기능은 권한 확인에서 403이 된다.
 */
export function actorOf(db: Database): AdminRow {
  const session = currentSession(db);
  const actor = session ? findAdminRow(db, session.adminId) : undefined;
  if (!actor) throw new ApiError(401, 'TOKEN_NOT_FOUND', '로그인해 주세요.');
  return actor;
}

const subjectOf = (db: Database, row: AdminRow, overrides?: PermissionOverrides) => ({
  role: row.role,
  teamName: row.team_name,
  leadership: toAdminAccount(db, row).leadership,
  overrides: overrides ?? overridesOf(db, row.id),
});

export const hasPermission = (
  db: Database,
  row: AdminRow,
  key: string,
  overrides?: PermissionOverrides,
) => {
  const permission = PERMISSIONS.find((p) => p.key === key);
  if (!permission) return false;
  return (
    isFullAccessAccount(row) || isEffectivelyAllowed(permission, subjectOf(db, row, overrides))
  );
};

/** 요청자가 권한 중 하나라도 가졌는지 확인하고 요청자를 돌려준다. 없으면 403. */
export function requireAny(db: Database, ...keys: string[]): AdminRow {
  const actor = actorOf(db);
  if (!keys.some((key) => hasPermission(db, actor, key))) {
    const labels = keys
      .map((key) => PERMISSIONS.find((p) => p.key === key)?.label ?? key)
      .join(' 또는 ');
    throw new ApiError(403, 'ACCESS_DENIED', `이 작업에는 "${labels}" 권한이 필요합니다.`);
  }
  return actor;
}

/**
 * 계정 하나를 고치는 요청의 권한 확인. 본인 여부는 경로의 id로 정하고, 권한을 먼저 확인한 뒤 계정을 찾는다.
 * 그래서 권한이 없는 사람은 없는 계정 id를 보내도 404가 아니라 403을 받는다(계정이 있는지 알 수 없다).
 */
function requireAccountWrite(db: Database, accountId: string) {
  const actor = actorOf(db);
  // findTarget과 같이 숫자로 비교한다. 글자로 비교하면 '05' 같은 id가 타인으로 판정된다.
  const isSelf = Number(accountId) === actor.id;
  if (isSelf) requireAny(db, 'ADMIN_ACCOUNT_SELF_WRITE', 'ADMIN_ACCOUNT_WRITE');
  else requireAny(db, 'ADMIN_ACCOUNT_WRITE');
  return { actor, isSelf, target: findTarget(db, accountId) };
}

/**
 * 비밀번호 변경의 권한 확인(HOST 계정·그룹 리더 설계문서 2026-11-06판 3.5).
 *   · 본인: "본인 계정 수정" 또는 "타 계정 정보 수정"
 *   · 다른 계정: "타 계정 정보 수정"이면 모든 계정, "HOST 계정 발급 CUD"만 있으면 HOST 계정만(운영진 계정은 403)
 */
function requirePasswordWrite(db: Database, accountId: string) {
  const actor = actorOf(db);
  if (Number(accountId) === actor.id || hasPermission(db, actor, 'ADMIN_ACCOUNT_WRITE')) {
    return requireAccountWrite(db, accountId);
  }
  requireAny(db, 'HOST_ACCOUNT_WRITE');
  // 없는 계정도 운영진 계정과 같은 403으로 답해, id를 넣어 보며 운영진 계정을 가려낼 수 없게 한다.
  const id = Number(accountId);
  const target = Number.isInteger(id) ? findAdminRow(db, id) : undefined;
  if (target?.role !== 'HOST') {
    throw new ApiError(
      403,
      'ACCESS_DENIED',
      '운영진 계정의 비밀번호는 "타 계정 정보 수정" 권한이 있어야 재설정할 수 있습니다.',
    );
  }
  return { actor, isSelf: false, target };
}

function findTarget(db: Database, accountId: string): AdminRow {
  const id = Number(accountId);
  const row = Number.isInteger(id) ? findAdminRow(db, id) : undefined;
  if (!row) throw new ApiError(404, 'ADMIN_NOT_FOUND', '해당 계정을 찾을 수 없습니다.');
  return row;
}

// ─── 락아웃 방지(설계 §7.1) ───
/** 계정마다 바뀔 상태. row가 null이면 삭제, overrides가 있으면 그 예외로 계산한다. */
interface PendingChange {
  row?: AdminRow | null;
  overrides?: PermissionOverrides;
}

/** 잠금 방지 권한마다 돌려줄 오류 코드. 본인 회수와 마지막 보유자를 나눈다. */
const LOCKOUT_ERROR_CODES: Readonly<Record<string, { own: string; last: string }>> = {
  ADMIN_ACCOUNT_WRITE: { own: 'CANNOT_REVOKE_OWN_ACCOUNT_WRITE', last: 'LAST_ACCOUNT_MANAGER' },
  ADMIN_PERMISSION_WRITE: {
    own: 'CANNOT_REVOKE_OWN_PERMISSION_WRITE',
    last: 'LAST_PERMISSION_MANAGER',
  },
};

/**
 * 바뀔 상태를 반영했을 때 잠금 방지 권한(LOCKOUT_GUARDED_PERMISSIONS)을 요청자 본인이 잃거나,
 * 가진 계정이 하나도 남지 않으면 거부한다. 역할 기준이 아니라 유효 권한 보유자 수로 센다.
 */
function guardLockout(db: Database, actor: AdminRow, pending: ReadonlyMap<number, PendingChange>) {
  for (const key of LOCKOUT_GUARDED_PERMISSIONS) {
    const label = PERMISSIONS.find((p) => p.key === key)?.label ?? key;
    const codes = LOCKOUT_ERROR_CODES[key];
    const holdsAfter = (row: AdminRow) => {
      const change = pending.get(row.id);
      if (change?.row === null) return false;
      return hasPermission(db, change?.row ?? row, key, change?.overrides);
    };
    const actorNow = hasPermission(db, actor, key);
    if (actorNow && pending.has(actor.id) && !holdsAfter(actor)) {
      throw conflict(codes.own, `본인 계정의 "${label}" 권한은 회수할 수 없습니다.`);
    }
    // 시험 계정은 늘 모든 권한을 가진 것으로 세어지므로 빼고 센다(빼지 않으면 개발 모드에서 이 보호가 동작하지 않음).
    if (!listAdminRows(db).some((row) => !isFullAccessAccount(row) && holdsAfter(row))) {
      throw conflict(
        codes.last,
        `"${label}" 권한을 가진 계정이 하나도 남지 않아 처리할 수 없습니다.`,
      );
    }
  }
}

// ─── 본문 읽기 ───
function readPermissionKeys(body: Body): string[] {
  const keys = stringArray(body, 'permissions', { required: true });
  const unknown = keys.filter((key) => !PERMISSIONS.some((p) => p.key === key));
  if (unknown.length > 0) {
    throw badRequest('UNKNOWN_PERMISSION', `없는 권한입니다: ${unknown.join(', ')}`);
  }
  return keys;
}

const catalogOf = (): PermissionCatalog => ({
  groups: PERMISSION_GROUPS.map((group) => ({ ...group, permissions: [...group.permissions] })),
  baseSets: [...BASE_SET_COLUMNS],
  rules: [...BASE_SET_RULES],
  // 서버가 받는 팀(백엔드 Admin.TeamName enum)만 준다. DB에 다른 이름이 있어도 고르면 400이라 넣지 않는다.
  teamNames: [...ADMIN_TEAM_NAMES].sort(compareTeamNames),
});

// ─── 계정 만들기·수정(ADMIN-02·04) ───
/** 대표진·차기대표진은 SUPER, 그 밖의 운영진 팀은 TEAM(ADMIN-02). MASTER는 SQL 이관으로만 정한다. */
const SUPER_TEAMS: readonly string[] = [PRESIDENT_TEAM, NEXT_PRESIDENT_TEAM];
const roleForTeam = (teamName: string): AdminRole =>
  SUPER_TEAMS.includes(teamName) ? 'SUPER' : 'TEAM';

/** 목록 정렬의 부문 순서(백엔드 track enum 순서). 팀 순서는 compareTeamNames(teams.ts)를 따른다. */
const TRACK_ENUM_ORDER: readonly string[] = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'];
const rankIn = (order: readonly string[], value: string) => {
  const index = order.indexOf(value);
  return index === -1 ? order.length : index;
};

/** ADMIN-01 정렬: 팀(enum 순) → 팀장 먼저 → 부문(enum 순) → 이름 가나다순. */
export const compareAccounts = (a: AdminAccount, b: AdminAccount): number =>
  compareTeamNames(a.team_name, b.team_name) ||
  Number(b.is_leader) - Number(a.is_leader) ||
  rankIn(TRACK_ENUM_ORDER, a.track) - rankIn(TRACK_ENUM_ORDER, b.track) ||
  // 백엔드(String.compareTo)처럼 글자 코드 순으로 비교하고, 이름까지 같으면 계정 id 순이다.
  (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
  a.admin_id - b.admin_id;

/** 요청 DTO에 없는 필드는 무시하지 않고 400이다(ADMIN-02·04). */
function rejectUnknownFields(data: Body, allowed: readonly string[]): void {
  const unknown = Object.keys(data).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw badRequest('INVALID_INPUT_VALUE', `받지 않는 필드입니다: ${unknown.join(', ')}`);
  }
}

/** 명시적 null은 "값 유지"가 아니라 400이다(ADMIN-04). */
function rejectNullFields(data: Body, keys: readonly string[]): void {
  const nulls = keys.filter((key) => key in data && data[key] === null);
  if (nulls.length > 0) {
    throw badRequest('INVALID_INPUT_VALUE', `${nulls.join(', ')} 값은 null일 수 없습니다.`);
  }
}

/**
 * 운영진 팀 이름. 백엔드처럼 Admin.TeamName enum 이름과 글자가 똑같아야 한다(공백도 다르면 400).
 * 그룹리더는 enum에 있지만 운영진 팀이 아니라 400이다.
 */
function operatorTeamOf(value: unknown): MyAccount['team_name'] {
  // optionalString·requiredString은 앞뒤 공백을 지우므로 본문 값을 그대로 본다.
  if (typeof value !== 'string') {
    throw badRequest('INVALID_INPUT_VALUE', 'team_name 값이 필요합니다.');
  }
  if (value === GROUP_LEADER_TEAM) {
    throw badRequest('INVALID_INPUT_VALUE', '그룹리더는 운영진 팀으로 정할 수 없습니다.');
  }
  const teamName = ADMIN_TEAM_NAMES.find((name) => name === value);
  if (!teamName) {
    throw badRequest('INVALID_INPUT_VALUE', '운영진 팀 이름이 올바르지 않습니다.');
  }
  return teamName;
}

/** 아이디 형식(ADMIN-02): 4~20자, 영문 소문자·숫자·_만. */
const USERNAME_PATTERN = /^[a-z0-9_]{4,20}$/;

/** 새 로그인 아이디(운영진·HOST 공통). 받은 값 그대로 검사한다. 백엔드 @Pattern은 공백을 지우지 않아 ' boaz_a '도 400이다. */
export function requiredUsername(data: Body): string {
  const username = data.username;
  if (typeof username !== 'string' || !USERNAME_PATTERN.test(username)) {
    throw badRequest(
      'INVALID_INPUT_VALUE',
      '아이디는 4~20자의 영문 소문자, 숫자, _로 입력해 주세요.',
    );
  }
  return username;
}

/** 계정 주인 회원. 없거나 지웠으면 404, ACTIVE가 아니면 409(ADMIN-02·04). */
function requireActiveMember(db: Database, userId: number): void {
  const [member] = queryAll<{ status: string; deleted_at: string | null }>(
    db,
    'SELECT status, deleted_at FROM member WHERE id = ?',
    [userId],
  );
  if (!member || member.deleted_at !== null) {
    throw new ApiError(404, 'MEMBER_NOT_FOUND', '해당 회원을 찾을 수 없습니다.');
  }
  if (member.status !== 'ACTIVE') {
    throw conflict('MEMBER_NOT_ACTIVE', '활동 중인 회원만 운영진 계정을 가질 수 있습니다.');
  }
}

/** 계정 주인의 기존 계정(운영진·HOST). 회원 한 명에 계정은 하나다. */
const accountOfMember = (db: Database, userId: number): AdminRow | undefined =>
  queryAll<{ id: number }>(db, 'SELECT id FROM admin WHERE member_id = ?', [userId])
    .map((row) => findAdminRow(db, row.id))
    .find((row): row is AdminRow => row !== undefined);

const accessDenied = (message: string) => new ApiError(403, 'ACCESS_DENIED', message);

/**
 * ADMIN-03 대상별 조회 권한. 본인은 "본인 계정 조회", 운영진 계정은 "운영진 계정 조회", HOST 계정은 "HOST 계정 조회"가 필요하다.
 * 요청자가 보낸 값이 아니라 서버가 읽은 대상 role로 판정한다.
 */
function requireAccountRead(db: Database, accountId: string): AdminRow {
  const actor = requireAny(
    db,
    'ADMIN_ACCOUNT_READ',
    'HOST_ACCOUNT_READ',
    'ADMIN_ACCOUNT_SELF_READ',
  );
  const target = findTarget(db, accountId);
  const isAllowed =
    (target.id === actor.id && hasPermission(db, actor, 'ADMIN_ACCOUNT_SELF_READ')) ||
    (target.role === 'HOST'
      ? hasPermission(db, actor, 'HOST_ACCOUNT_READ')
      : hasPermission(db, actor, 'ADMIN_ACCOUNT_READ'));
  if (!isAllowed) throw accessDenied('이 계정을 조회할 권한이 없습니다.');
  return target;
}

/**
 * 비밀번호 없이 세션을 바꾸는 경로는 개발 서버(npm run dev)와 시험에서만 둔다.
 * 배포 빌드에는 임시 API가 없다. 아래 가드는 시험에서 PROD 조건도 확인할 수 있도록 유지한다.
 */
const MOCK_SESSION_SWITCH_ENABLED = import.meta.env?.PROD !== true;

const mockSessionSwitchRoute: MockRoute = {
  method: 'PUT',
  pattern: '/api/v1/mock/admin-session',
  summary:
    '[임시 API 전용·개발 모드] 세션을 바꾼다. { username }이면 그 계정(운영진·HOST)으로 세션을 되살려 AuthSession을, { accountId }면 그 운영진 계정으로 바꿔 계정 정보를 돌려준다. 새로고침 뒤 세션 복원과 테스트에서 쓴다',
  handler: ({ db, body }): AuthSession | AdminAccount => {
    const data = readBody(body);
    if (typeof data.username === 'string') return restoreByUsername(db, data.username.trim());
    if (typeof data.accountId !== 'number') {
      throw badRequest('INVALID_INPUT_VALUE', 'username 또는 accountId(정수) 값이 필요합니다.');
    }
    const row = findAdminRow(db, data.accountId);
    if (!row) throw notFound('운영진 계정을 찾을 수 없습니다.');
    setSession(db, { adminId: row.id });
    return toAdminAccount(db, row);
  },
};

export const adminAccountRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/admin/accounts',
    summary:
      'ADMIN-01 운영진 계정 목록(HOST 제외). 팀 → 팀장 먼저 → 부문 → 이름 순. 권한 화면용 기본 권한 세트·맡은 그룹·예외·유효 권한을 더 싣는다',
    handler: ({ db }) => {
      requireAny(db, 'ADMIN_ACCOUNT_READ');
      return ok(
        listAdminRows(db)
          .map((row) => toAdminAccount(db, row))
          .sort(compareAccounts),
      );
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/account-holders',
    summary:
      '[협의 필요] 계정 통합 목록. 운영진 계정과 HOST 계정을 회원 단위로 합치고, 이번 반기 맡은 그룹을 싣는다',
    handler: ({ db }) => {
      requireAny(db, 'ADMIN_ACCOUNT_READ');
      return listAccountHolders(db);
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/accounts/me',
    summary:
      'ADMIN-07 내 계정. admin_id, name, display_name, team_name, effective_permissions만 준다. 권한 검사 없음',
    handler: ({ db }) => ok(toMyAccount(db, actorOf(db))),
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/accounts/:accountId',
    summary:
      'ADMIN-03 계정 하나. 본인은 본인 계정 조회, 운영진 계정은 운영진 계정 조회, HOST 계정은 HOST 계정 조회 권한이 필요하다(없으면 403, 계정이 없으면 404 ADMIN_NOT_FOUND)',
    handler: ({ db, params }) => ok(toAdminAccount(db, requireAccountRead(db, params.accountId))),
  },
  {
    method: 'POST',
    pattern: '/api/v1/admin/accounts',
    summary:
      'ADMIN-02 운영진 계정 만들기 { member_id, username, password, team_name, is_leader }. HOST 계정이 있는 회원은 username·password 없이 보내고, 그 HOST 계정을 운영진 계정으로 바꾼다. 회원 없음 404, ACTIVE 아님·이미 운영진·아이디 중복 409',
    handler: ({ db, body }) => {
      const actor = requireAny(db, 'ADMIN_ACCOUNT_CREATE_DELETE');
      const data = readBody(body);
      rejectUnknownFields(data, ['member_id', 'username', 'password', 'team_name', 'is_leader']);
      const memberId = requiredPositiveInt(data, 'member_id');
      const teamName = operatorTeamOf(data.team_name);
      const isLeader = optionalBoolean(data, 'is_leader');
      if (isLeader === undefined) {
        throw badRequest('INVALID_INPUT_VALUE', 'is_leader 값이 필요합니다.');
      }
      // 백엔드는 @Pattern으로 보낸 아이디·비밀번호의 형식을 회원 조회보다 먼저 본다. null은 보내지 않은 것과 같다.
      if (data.username != null) requiredUsername(data);
      if (data.password != null) requiredNewPassword(data, 'password');
      requireActiveMember(db, memberId);
      const existing = accountOfMember(db, memberId);
      if (existing && existing.role !== 'HOST') {
        throw conflict('DUPLICATE_MEMBER_ACCOUNT', '이미 관리자 계정이 있는 회원입니다.');
      }
      const role = roleForTeam(teamName);
      const isTeamLead = isLeader ? 1 : 0;
      if (existing) {
        // HOST 계정을 운영진 계정으로 바꾼다. 아이디·비밀번호는 그대로 두고, 권한 예외는 지워 새 팀 기본 권한으로 시작한다.
        if (data.username != null || data.password != null) {
          throw badRequest(
            'INVALID_INPUT_VALUE',
            'HOST 계정이 있는 회원은 아이디와 비밀번호를 보내지 않습니다.',
          );
        }
        replaceOverrides(db, existing.id, {}, actor.id);
        updateAdmin(db, { id: existing.id, role, team_name: teamName, is_team_lead: isTeamLead });
        syncOperatorRole(db, memberId, true);
        return { status: 201, data: { admin_id: existing.id } };
      }
      const username = requiredUsername(data);
      const password = requiredNewPassword(data, 'password');
      requireUnusedLoginUsername(db, username);
      const id = insertAdmin(db, {
        member_id: memberId,
        username,
        password,
        role,
        team_name: teamName,
        is_team_lead: isTeamLead,
        created_by: actor.id,
      });
      syncOperatorRole(db, memberId, true);
      return { status: 201, data: { admin_id: id } };
    },
  },
  {
    method: 'PATCH',
    pattern: '/api/v1/admin/accounts/:accountId',
    summary:
      'ADMIN-04 팀·팀장 여부 수정 { team_name?, is_leader? }. 본인 403 CANNOT_MODIFY_OWN_ROLE, MASTER·HOST 403. 팀을 바꾸면 is_leader도 필요하고, 권한 예외를 지운다',
    handler: ({ db, params, body }) => {
      // 백엔드 AdminService.updateAccount와 같은 순서로 검사한다: 요청 값 → 본인 → 계정 있음 → 대상 역할 → 회원 상태.
      const actor = requireAny(db, 'ADMIN_ACCOUNT_WRITE');
      const data = readBody(body);
      rejectUnknownFields(data, ['team_name', 'is_leader']);
      rejectNullFields(data, ['team_name', 'is_leader']);
      const isLeader = optionalBoolean(data, 'is_leader');
      if (data.team_name === undefined && isLeader === undefined) {
        throw badRequest('INVALID_INPUT_VALUE', 'team_name이나 is_leader 중 하나는 보내야 합니다.');
      }
      const requestedTeam =
        data.team_name === undefined ? undefined : operatorTeamOf(data.team_name);
      // 본인 계정은 지금 값과 같은 값을 다시 보낸 것만 받는다.
      const isOwnChange =
        Number(params.accountId) === actor.id &&
        ((requestedTeam ?? actor.team_name) !== actor.team_name ||
          (isLeader ?? Boolean(actor.is_team_lead)) !== Boolean(actor.is_team_lead));
      if (isOwnChange) {
        throw new ApiError(
          403,
          'CANNOT_MODIFY_OWN_ROLE',
          '본인 계정의 역할과 소속은 변경할 수 없습니다.',
        );
      }
      const target = findTarget(db, params.accountId);
      if (target.role === 'MASTER') {
        throw accessDenied('서비스운영팀장(MASTER) 계정의 팀과 팀장 여부는 바꿀 수 없습니다.');
      }
      if (target.role === 'HOST') {
        throw accessDenied('HOST 계정은 운영진 계정 만들기로 운영진 계정으로 바꿔 주세요.');
      }
      requireActiveMember(db, target.member_id);
      const teamName = requestedTeam ?? target.team_name;
      const isTeamChanged = teamName !== target.team_name;
      if (isTeamChanged && isLeader === undefined) {
        throw badRequest('INVALID_INPUT_VALUE', '팀을 바꿀 때는 is_leader도 함께 보내야 합니다.');
      }
      // 팀이 바뀌면 역할·기본 권한이 바뀌므로 권한 예외를 지운다(실서버는 refresh token도 지워 다시 로그인하게 한다).
      if (isTeamChanged) replaceOverrides(db, target.id, {}, actor.id);
      updateAdmin(db, {
        id: target.id,
        role: isTeamChanged ? roleForTeam(teamName) : target.role,
        team_name: teamName,
        is_team_lead: isLeader === undefined ? target.is_team_lead : Number(isLeader),
      });
      return ok({ admin_id: target.id });
    },
  },
  {
    method: 'PATCH',
    pattern: '/api/v1/admin/accounts/:accountId/password',
    summary:
      '비밀번호 변경. 본인은 현재 비밀번호가 필요하고, 다른 계정은 "타 계정 정보 수정" 권한으로 재설정한다. "HOST 계정 발급 CUD" 권한만 있으면 HOST 계정만 재설정할 수 있다(그 밖의 계정은 403)',
    handler: ({ db, params, body }) => {
      const { isSelf, target } = requirePasswordWrite(db, params.accountId);

      // 백엔드 ADMIN-06과 같은 snake_case 본문을 받는다.
      const data = readBody(body);
      const newPassword = requiredNewPassword(data, 'new_password');
      if (!isSelf && target.role === 'MASTER') {
        throw badRequest(
          'CANNOT_MODIFY_MASTER_CREDENTIALS',
          '서비스운영팀장(MASTER) 계정의 비밀번호는 본인만 바꿀 수 있습니다.',
        );
      }
      if (isSelf) {
        const currentPassword = optionalPassword(data, 'current_password');
        if (!currentPassword) {
          throw badRequest('INVALID_INPUT_VALUE', '현재 비밀번호를 입력해 주세요.');
        }
        if (currentPassword !== target.password) {
          // 401은 인증 실패에만 쓴다(backend-docs ADMIN-06, 2026-10-30 결정). 401이면 화면이 토큰 갱신을 시도한다.
          throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', '현재 비밀번호가 올바르지 않습니다.');
        }
      }
      updateAdminPassword(db, target.id, newPassword);
      return { status: 200, data: null };
    },
  },
  {
    method: 'DELETE',
    pattern: '/api/v1/admin/accounts/:accountId',
    summary: 'ADMIN-05 계정 해지. 본인 계정도 지울 수 있다. 마지막 MASTER 계정은 400 LAST_MASTER',
    handler: ({ db, params }) => {
      requireAny(db, 'ADMIN_ACCOUNT_CREATE_DELETE');
      const target = findTarget(db, params.accountId);
      // 대상을 지운 뒤 남는 MASTER를 센다. 개발용 시험 계정은 실제 관리자가 아니라 뺀다.
      const hasOtherMaster = listAdminRows(db).some(
        (row) => row.role === 'MASTER' && row.id !== target.id && !isFullAccessAccount(row),
      );
      if (target.role === 'MASTER' && !hasOtherMaster) {
        throw badRequest('LAST_MASTER', '마지막 서비스운영팀장(MASTER) 계정은 삭제할 수 없습니다.');
      }
      deleteAdmin(db, target.id);
      syncOperatorRole(db, target.member_id, false);
      return { status: 200, data: null };
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/permissions',
    summary: '권한 카탈로그: 권한 43개(묶음별), 기본 권한 세트 7개와 규칙, 운영진 팀 목록',
    handler: ({ db }) => {
      actorOf(db);
      return catalogOf();
    },
  },
  {
    method: 'PUT',
    pattern: '/api/v1/admin/accounts/:accountId/permissions',
    summary:
      '계정별 권한 저장. 체크된 최종 집합을 받아 기본 세트와의 차이만 예외로 저장한다. 맡은 그룹에서 생긴 담당 그룹 권한을 빼면 회수로 남고, 지금 맡지 않은 종류의 회수는 그대로 둔다',
    handler: ({ db, params, body }) => {
      const actor = requireAny(db, 'ADMIN_PERMISSION_WRITE');
      const target = findTarget(db, params.accountId);
      // 서비스운영팀장 권한을 빼면 권한을 고칠 사람이 없어질 수 있어 계정별 수정을 막는다(백엔드 협의 2026-11-05).
      if (target.role === 'MASTER') {
        throw badRequest(
          'PERMISSION_CUSTOM_NOT_ALLOWED',
          '서비스운영팀장(MASTER) 계정의 권한은 계정별로 바꿀 수 없습니다.',
        );
      }
      const desired = new Set(readPermissionKeys(readBody(body)));
      const checked = Object.fromEntries(PERMISSIONS.map((p) => [p.key, desired.has(p.key)]));
      const { leadership } = toAdminAccount(db, target);
      const previous = overridesOf(db, target.id);
      // 지금 맡지 않은 종류의 담당 그룹 권한 회수는 화면에 보이지 않으므로 다른 권한을 저장할 때 지우지 않는다.
      const dormantRevokes = Object.fromEntries(
        PERMISSIONS.filter(
          (p) => p.ownGroup && !leadership.includes(p.ownGroup) && previous[p.key] === false,
        ).map((p) => [p.key, false] as const),
      );
      const overrides = {
        ...dormantRevokes,
        ...toOverrides(checked, baseSetKeyOf(target.role, target.team_name), leadership),
      };
      guardLockout(db, actor, new Map([[target.id, { overrides }]]));
      replaceOverrides(db, target.id, overrides, actor.id);
      return ok(toAdminAccount(db, target));
    },
  },
  ...(MOCK_SESSION_SWITCH_ENABLED ? [mockSessionSwitchRoute] : []),
];
