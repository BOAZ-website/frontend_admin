/**
 * 운영진 계정·권한 API. 백엔드 "Admin 권한 체계 재설계" 설계 문서의 동작을 따른다.
 *   · 요청마다 로그인한 계정의 유효 권한을 확인하고, 없으면 403을 돌려준다(@PreAuthorize 자리).
 *   · 본인 계정 여부·락아웃 방지처럼 대상을 봐야 하는 판정은 처리 함수 안에서 한다(ScopeGuard 자리).
 * 요청자는 임시 API 세션(session.ts, 로그인은 authRoutes.ts)에서 읽는다. 실제 서버는 JWT로 요청자를 안다.
 */
import type { Database } from 'sql.js';

import { listAccountHolders } from '@/entities/admin-account/api/accountHolderRepository';
import { isWithdrawn, syncOperatorRole } from '@/entities/club-member/api/clubMemberRepository';
import {
  deleteAdmin,
  findAdminRow,
  hasAdminAccount,
  insertAdmin,
  listAdminRows,
  overridesOf,
  replaceOverrides,
  toAdminAccount,
  updateAdmin,
  updateAdminPassword,
  updateAdminUsername,
  updateTeamLead,
  userExists,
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
  isValidCombination,
  toOverrides,
  type PermissionOverrides,
} from '@/entities/admin-account/model/permissions';
import {
  compareTeamNames,
  SERVICE_OPERATIONS_TEAM,
  TEAMS_WITHOUT_LEAD,
} from '@/entities/admin-account/model/teams';
import type { AuthSession } from '@/entities/auth/model/types';
import {
  ADMIN_ROLES,
  ADMIN_TEAM_NAMES,
  type AdminAccount,
  type AdminRole,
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
  oneOf,
  optionalBoolean,
  optionalNewPassword,
  optionalPassword,
  optionalString,
  readBody,
  requiredNewPassword,
  requiredString,
  stringArray,
} from '../validate';

const badRequest = (code: string, message: string) => new ApiError(400, code, message);
const conflict = (code: string, message: string) => new ApiError(409, code, message);

// 아이디는 형식을 제한하지 않아(백엔드 ADMIN-02) 빈 값과 중복만 거부한다. 새 비밀번호는 백엔드 규칙대로 검사한다(validate.ts).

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
  const isSelf = String(actor.id) === accountId;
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
  if (String(actor.id) === accountId || hasPermission(db, actor, 'ADMIN_ACCOUNT_WRITE')) {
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

/** 팀 이름의 앞뒤 공백을 지운다. '대표진 '처럼 공백만 다른 이름이 새 팀으로 저장되지 않게 한다. */
function teamNameOf(value: string): string {
  const teamName = value.trim();
  if (!teamName) throw badRequest('INVALID_TEAM_NAME', '소속 부서를 입력해 주세요.');
  return teamName;
}

function findTarget(db: Database, accountId: string): AdminRow {
  const id = Number(accountId);
  const row = Number.isInteger(id) ? findAdminRow(db, id) : undefined;
  if (!row) throw notFound('운영진 계정을 찾을 수 없습니다.');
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
function requireValidCombination(role: string, teamName: string) {
  if (!isValidCombination(BASE_SET_RULES, role, teamName)) {
    throw badRequest(
      'INVALID_ROLE_TEAM_COMBINATION',
      `${role} · ${teamName}은 정해진 역할·부서 조합이 아니라 권한이 없는 계정이 됩니다.`,
    );
  }
}

function readPermissionKeys(body: Body): string[] {
  const keys = stringArray(body, 'permissions', { required: true });
  const unknown = keys.filter((key) => !PERMISSIONS.some((p) => p.key === key));
  if (unknown.length > 0) {
    throw badRequest('UNKNOWN_PERMISSION', `없는 권한입니다: ${unknown.join(', ')}`);
  }
  return keys;
}

const catalogOf = (db: Database): PermissionCatalog => ({
  groups: PERMISSION_GROUPS.map((group) => ({ ...group, permissions: [...group.permissions] })),
  baseSets: [...BASE_SET_COLUMNS],
  rules: [...BASE_SET_RULES],
  // 코드의 기본 팀 목록과 DB에 있는 팀을 합치는 곳은 여기 한 곳이다. 화면 순서(고정 팀 → 가나다순)로 준다.
  teamNames: [
    ...new Set([...ADMIN_TEAM_NAMES, ...listAdminRows(db).map((row) => row.team_name)]),
  ].sort(compareTeamNames),
});

// ─── 운영진 지정(동아리원 명단) ───
/**
 * 운영진 자리(팀)에 맞는 역할. 기본 권한 규칙에서 그 팀 이름을 쓰는 역할을 고르고(서비스운영팀은 TEAM),
 * 규칙에 없는 팀은 TEAM이다. 예: 대표진·차기대표진은 SUPER.
 */
function roleForTeam(teamName: string): AdminRole {
  const roles = BASE_SET_RULES.filter(
    (rule) => rule.teamName === teamName && rule.role !== 'HOST',
  ).map((rule) => rule.role as AdminRole);
  if (roles.length === 0 || roles.includes('TEAM')) return 'TEAM';
  return roles[0];
}

/** 새 운영진의 로그인 계정. 운영진이면 반드시 아이디·비밀번호가 있다. */
interface Credentials {
  username: string;
  password: string;
}

/**
 * 아이디(앞뒤 공백 제거)·비밀번호를 읽는다. 둘 중 하나라도 비었으면 400, 아이디가 운영진·HOST와 겹치면 409.
 * 운영진 추가(POST /admin/accounts)와 새 운영진 지정(PUT /admin/operators/:userId)이 같이 쓴다.
 */
function readCredentials(db: Database, data: Body): Credentials {
  const username = optionalString(data, 'username')?.trim() ?? '';
  const password = optionalNewPassword(data, 'password');
  if (!username || password === undefined) {
    throw badRequest('INCOMPLETE_CREDENTIALS', '아이디와 초기 비밀번호를 입력해 주세요.');
  }
  requireUnusedLoginUsername(db, username);
  return { username, password };
}

/** 본인은 운영진에서 빼거나 다른 팀으로 옮길 수 없다. */
function requireMovable(actor: AdminRow, row: AdminRow): void {
  if (row.id === actor.id) {
    throw badRequest(
      'CANNOT_MODIFY_OWN_ROLE',
      '본인은 운영진에서 빼거나 다른 팀으로 옮길 수 없습니다.',
    );
  }
}

/**
 * 운영진 지정에서 아이디·비밀번호를 바꿀 수 없는 계정. 본인은 현재 비밀번호를 확인하는 PATCH .../password로만 바꾸고,
 * 서비스운영팀장(MASTER) 계정은 바꿀 수 없다.
 */
function requireCredentialsEditable(actor: AdminRow, row: AdminRow): void {
  if (row.id === actor.id) {
    throw badRequest(
      'CANNOT_MODIFY_OWN_CREDENTIALS',
      '본인 계정의 아이디·비밀번호는 여기서 바꿀 수 없습니다. 내 계정에서 바꿔 주세요.',
    );
  }
  if (row.role === 'MASTER') {
    throw badRequest(
      'CANNOT_MODIFY_MASTER_CREDENTIALS',
      '서비스운영팀장(MASTER) 계정의 아이디·비밀번호는 바꿀 수 없습니다.',
    );
  }
}

/** 운영진에서 뺀다(계정도 함께 삭제). "타 계정 정보 수정" 보유자를 하나는 남긴다. */
function removeOperator(db: Database, actor: AdminRow, row: AdminRow): void {
  // 서비스운영팀장 계정 삭제는 DB에서 직접 한다(2026-11-06 결정).
  if (row.role === 'MASTER') {
    throw badRequest(
      'CANNOT_MOVE_MASTER',
      '서비스운영팀장(MASTER) 계정은 운영진에서 뺄 수 없습니다. 계정 삭제는 DB에서 합니다.',
    );
  }
  requireMovable(actor, row);
  guardLockout(db, actor, new Map([[row.id, { row: null }]]));
  deleteAdmin(db, row.id);
  syncOperatorRole(db, row.user_id, false);
}

/**
 * 이미 운영진인 계정의 팀·아이디·비밀번호를 바꾼다. 모두 검사한 뒤 한꺼번에 저장한다(하나라도 막히면 아무것도 바뀌지 않는다).
 *   · 팀: teamName이 지금 팀과 다르면 옮긴다. 역할·부서가 바뀌므로 권한 예외는 지운다. 본인은 옮길 수 없다(서비스운영팀장은 예외).
 *   · 아이디: username을 보내고 지금 아이디와 다르면 바꾼다. 빈 값은 400, 다른 계정과 겹치면 409.
 *   · 비밀번호: password를 보내면(빈 값 아님) 바꾼다.
 *   · 아이디·비밀번호가 실제로 바뀌면 본인·서비스운영팀장(MASTER) 계정은 400이다(바뀌는 것이 없으면 막지 않는다).
 */
function updateOperator(
  db: Database,
  actor: AdminRow,
  row: AdminRow,
  teamName: string,
  data: Body,
): void {
  const isTeamChanged = row.team_name !== teamName;
  const role = isTeamChanged ? roleForTeam(teamName) : row.role;
  // 서비스운영팀장(MASTER)은 본인이어도 다른 팀으로 옮길 수 있다. 옮기면 그 팀 역할이 되고 MASTER는 잠시 비어도 된다.
  // 다음 서비스운영팀장 지정과 계정 삭제는 DB에서 직접 한다(2026-11-06 결정). 그래서 마지막 보유자 검사도 하지 않는다.
  if (isTeamChanged && row.role !== 'MASTER') {
    requireMovable(actor, row);
    requireValidCombination(role, teamName);
    guardLockout(
      db,
      actor,
      new Map([[row.id, { row: { ...row, role, team_name: teamName }, overrides: {} }]]),
    );
  }
  const usernameInput = optionalString(data, 'username');
  if (usernameInput !== undefined && !usernameInput) {
    throw badRequest('INCOMPLETE_CREDENTIALS', '아이디와 초기 비밀번호를 입력해 주세요.');
  }
  const nextUsername =
    usernameInput !== undefined && usernameInput !== row.username ? usernameInput : null;
  const nextPassword = optionalNewPassword(data, 'password') ?? null;
  if (nextUsername !== null || nextPassword !== null) requireCredentialsEditable(actor, row);
  if (nextUsername !== null) requireUnusedLoginUsername(db, nextUsername);

  if (isTeamChanged) {
    replaceOverrides(db, row.id, {}, actor.id);
    updateAdmin(db, { id: row.id, role, team_name: teamName });
  }
  if (nextUsername !== null) updateAdminUsername(db, row.id, nextUsername);
  if (nextPassword !== null) updateAdminPassword(db, row.id, nextPassword);
}

/** 탈동한 회원에게는 로그인할 수 있는 운영진 계정을 만들지 않는다(409). */
function requireNotWithdrawn(db: Database, userId: string): void {
  if (isWithdrawn(db, userId)) {
    throw conflict('MEMBER_WITHDRAWN', '탈동한 동아리원은 운영진으로 지정할 수 없습니다.');
  }
}

/**
 * 회원 한 명에 계정은 하나다(설계문서 2026-11-06판 1.2). 스터디장·ADV 팀장의 HOST 계정이 있는 회원은
 * 운영진 계정을 새로 만들 수 없어 409다.
 */
function requireNoHostAccount(db: Database, userId: string): void {
  const hasHost =
    queryAll(db, "SELECT 1 FROM admin WHERE user_id = ? AND role = 'HOST'", [userId]).length > 0;
  if (hasHost) {
    throw conflict(
      'DUPLICATE_MEMBER_ACCOUNT',
      '이 회원은 스터디장·ADV 팀장 HOST 계정이 있어 운영진 계정을 따로 만들 수 없습니다.',
    );
  }
}

/** 운영진이 아닌 회원을 그 팀 운영진으로 정하고, 받은 아이디·비밀번호로 계정을 만든다. */
function addOperator(
  db: Database,
  actor: AdminRow,
  userId: string,
  teamName: string,
  data: Body,
): void {
  // 주소의 회원(:userId)이 없으면 다른 API처럼 404다.
  if (!userExists(db, userId))
    throw new ApiError(404, 'USER_NOT_FOUND', '동아리원 명단에 없는 회원입니다.');
  requireNotWithdrawn(db, userId);
  requireNoHostAccount(db, userId);
  const role = roleForTeam(teamName);
  requireValidCombination(role, teamName);
  const { username, password } = readCredentials(db, data);
  insertAdmin(db, {
    user_id: userId,
    username,
    password,
    role,
    team_name: teamName,
    created_by: actor.id,
  });
  syncOperatorRole(db, userId, true);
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
      '운영진 계정 목록(생성일 순). 계정마다 기본 권한 세트·맡은 그룹·예외·유효 권한을 싣는다',
    handler: ({ db }) => {
      requireAny(db, 'ADMIN_ACCOUNT_READ');
      return listAdminRows(db).map((row) => toAdminAccount(db, row));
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
    summary: '로그인한 계정 정보와 유효 권한 목록. 화면은 이 목록으로 메뉴·버튼을 보이거나 숨긴다',
    handler: ({ db }) => toAdminAccount(db, actorOf(db)),
  },
  {
    method: 'POST',
    pattern: '/api/v1/admin/accounts',
    summary:
      '운영진 추가. 계정 주인은 회원(userId)으로 고르고, 아이디·초기 비밀번호는 필수다(없으면 400). 정해지지 않은 역할·부서 조합은 400, 같은 아이디·이미 운영진인 회원·탈동한 회원은 409',
    handler: ({ db, body }) => {
      const actor = requireAny(db, 'ADMIN_ACCOUNT_CREATE_DELETE');
      const data = readBody(body);
      const userId = requiredString(data, 'userId');
      const role = oneOf(requiredString(data, 'role'), ADMIN_ROLES, 'role')!;
      const teamName = teamNameOf(requiredString(data, 'teamName'));
      if (!userExists(db, userId)) {
        throw badRequest('USER_NOT_FOUND', '동아리원 명단에 없는 회원입니다.');
      }
      requireNotWithdrawn(db, userId);
      requireNoHostAccount(db, userId);
      if (hasAdminAccount(db, userId)) {
        throw conflict('DUPLICATE_ADMIN_USER', '이 회원은 이미 운영진 계정이 있습니다.');
      }
      // 서비스운영팀장은 한 명뿐이고 이월은 DB에서 직접 바꾼다(백엔드 협의 2026-11-05).
      if (role === 'MASTER') {
        throw badRequest(
          'MASTER_NOT_CREATABLE',
          '서비스운영팀장(MASTER) 계정은 새로 만들 수 없습니다.',
        );
      }
      const { username, password } = readCredentials(db, data);
      requireValidCombination(role, teamName);
      const id = insertAdmin(db, {
        user_id: userId,
        username,
        password,
        role,
        team_name: teamName,
        created_by: actor.id,
      });
      syncOperatorRole(db, userId, true);
      return toAdminAccount(db, findAdminRow(db, id)!);
    },
  },
  {
    method: 'PATCH',
    pattern: '/api/v1/admin/accounts/:accountId',
    summary:
      '역할·부서 수정(보낸 값만 바뀐다). 이름·기수·부문은 회원 정보에서 고친다. 본인 역할·부서 변경은 400, 역할·부서가 바뀌면 권한 예외를 모두 지운다',
    handler: ({ db, params, body }) => {
      const { actor, isSelf, target } = requireAccountWrite(db, params.accountId);
      // HOST 계정의 역할·부서는 팀장 지정으로만 정해진다. 운영진 역할로 바꾸면 계정 정리 대상에서 빠진다.
      if (!isSelf && target.role === 'HOST') {
        throw badRequest(
          'HOST_ACCOUNT_NOT_EDITABLE',
          'HOST 계정의 역할·부서는 바꿀 수 없습니다. 그룹 계정 관리에서 관리해 주세요.',
        );
      }

      const data = readBody(body);
      const teamNameInput = optionalString(data, 'teamName');
      const next: AdminRow = {
        ...target,
        role: oneOf(optionalString(data, 'role'), ADMIN_ROLES, 'role') ?? target.role,
        team_name: teamNameInput === undefined ? target.team_name : teamNameOf(teamNameInput),
      };
      const isBaseChanged = next.role !== target.role || next.team_name !== target.team_name;
      if (isSelf && isBaseChanged) {
        throw badRequest(
          'CANNOT_MODIFY_OWN_ROLE',
          '본인 계정의 역할·부서는 스스로 바꿀 수 없습니다.',
        );
      }
      // 바뀐 것이 없으면 저장하지 않는다(수정 시각·권한 예외를 그대로 둔다).
      if (!isBaseChanged) return toAdminAccount(db, target);
      // 운영진 지정(PUT /admin/operators)과 같이 MASTER는 옮길 수 없고, 다른 계정을 MASTER로 올릴 수도 없다.
      if (target.role === 'MASTER' || next.role === 'MASTER') {
        throw badRequest(
          'CANNOT_MOVE_MASTER',
          '서비스운영팀장(MASTER)의 역할·부서는 바꿀 수 없습니다.',
        );
      }
      requireValidCombination(next.role, next.team_name);
      guardLockout(db, actor, new Map([[target.id, { row: next, overrides: {} }]]));
      replaceOverrides(db, target.id, {}, actor.id);
      updateAdmin(db, next);
      return toAdminAccount(db, findAdminRow(db, target.id)!);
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
        // 백엔드처럼 401로 답한다. 토큰 문제가 아니므로 실제 API 연결 때 error_code로 구분한다(PLT-CLIENT).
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
    summary:
      '운영진 계정 삭제. 본인 계정과 "타 계정 정보 수정" 권한의 마지막 보유자는 지울 수 없다',
    handler: ({ db, params }) => {
      const actor = requireAny(db, 'ADMIN_ACCOUNT_CREATE_DELETE');
      const target = findTarget(db, params.accountId);
      if (actor.id === target.id) {
        throw badRequest('CANNOT_DELETE_SELF', '본인 계정은 삭제할 수 없습니다.');
      }
      if (target.role === 'MASTER') {
        throw badRequest(
          'CANNOT_DELETE_MASTER',
          '서비스운영팀장(MASTER) 계정은 삭제할 수 없습니다.',
        );
      }
      guardLockout(db, actor, new Map([[target.id, { row: null }]]));
      deleteAdmin(db, target.id);
      syncOperatorRole(db, target.user_id, false);
      return undefined;
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/permissions',
    summary: '권한 카탈로그: 권한 43개(묶음별), 기본 권한 세트 7개와 규칙, 운영진 팀 목록',
    handler: ({ db }) => {
      actorOf(db);
      return catalogOf(db);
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
      return toAdminAccount(db, target);
    },
  },
  ...(MOCK_SESSION_SWITCH_ENABLED ? [mockSessionSwitchRoute] : []),
  {
    method: 'PUT',
    pattern: '/api/v1/admin/operators/:userId',
    summary:
      '한 명의 운영진 지정(동아리원 명단). 운영진이 아닌 회원을 팀으로 정하면 아이디·초기 비밀번호가 필수이고(없으면 400, 겹치면 409, 탈동한 회원이면 409) 그 값으로 계정을 만든다. 이미 운영진이면 teamName이 다를 때 팀을 옮기고, username이 지금과 다르면 아이디를(빈 값 400, 겹치면 409), password를 보내면 비밀번호를 함께 바꾼다. null이면 운영진에서 뺀다(운영진 계정도 함께 삭제). isTeamLead를 보내면 팀장 표시를 바꾸고, 팀장으로 정하면 같은 팀의 다른 팀장은 팀원이 된다(대표진·차기대표진은 400 TEAM_HAS_NO_LEAD)',
    handler: ({ db, params, body }) => {
      const actor = requireAny(db, 'ADMIN_ACCOUNT_CREATE_DELETE');
      const data = readBody(body);
      const teamName = data.teamName === null ? null : teamNameOf(requiredString(data, 'teamName'));
      const row = listAdminRows(db).find((admin) => admin.user_id === params.userId);
      if (teamName === null) {
        if (row) removeOperator(db, actor, row);
        return undefined;
      }
      // 팀장 지정(협의 2026-11-05: 팀마다 0~1명). 대표진·차기대표진은 팀장을 두지 않는다.
      const isTeamLead = optionalBoolean(data, 'isTeamLead');
      if (isTeamLead === true && TEAMS_WITHOUT_LEAD.includes(teamName)) {
        throw badRequest('TEAM_HAS_NO_LEAD', `${teamName}은 팀장을 두지 않습니다.`);
      }
      // 서비스운영팀장은 MASTER 계정이고 이월은 DB에서 직접 한다(협의 1-5). 다른 계정을 팀장으로 정하지 않는다.
      // 일반 계정을 팀장으로 올리거나, MASTER의 팀장 표시를 끄는 것만 막는다(일반 계정의 false는 그대로 둔다).
      const isMaster = row?.role === 'MASTER';
      if (
        teamName === SERVICE_OPERATIONS_TEAM &&
        ((isTeamLead === true && !isMaster) || (isTeamLead === false && isMaster))
      ) {
        throw badRequest(
          'SERVICE_TEAM_LEAD_FIXED',
          '서비스운영팀의 팀장은 서비스운영팀장(MASTER) 계정으로 정해져 있습니다.',
        );
      }
      if (!row) addOperator(db, actor, params.userId, teamName, data);
      else updateOperator(db, actor, row, teamName, data);
      if (isTeamLead !== undefined) {
        const saved = listAdminRows(db).find((admin) => admin.user_id === params.userId);
        if (saved) updateTeamLead(db, saved.id, isTeamLead);
      }
      return undefined;
    },
  },
];
