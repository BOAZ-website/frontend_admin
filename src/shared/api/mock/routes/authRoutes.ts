/**
 * 로그인 API(임시). 운영진 계정과 HOST 계정이 모두 admin 표에 있어 같은 로그인 창에서 받는다.
 * 세션은 session.ts에 DB마다 하나 기억한다. 세션 전환(PUT /api/v1/mock/admin-session)은 adminAccountRoutes.ts에 있다.
 * 로그인·로그아웃은 관리 작업이 아니라 감사 기록을 남기지 않는다(audit.ts IGNORED_WRITES).
 * 비밀번호는 비교에만 쓰고 응답·기록 어디에도 남기지 않는다.
 */
import type { Database } from 'sql.js';

import {
  findAdminLogin,
  isLoginUsernameTaken,
  isPasswordMatched,
  toAdminSession,
} from '@/entities/auth/api/authRepository';
import type { AuthSession } from '@/entities/auth/model/types';

import { notFound } from '../queries';
import { ApiError, type MockRoute } from '../router';
import { clearSession, currentSession, setSession } from '../session';
import { readBody, requiredPassword, requiredString, requireValidUsername } from '../validate';

const invalidCredentials = () =>
  new ApiError(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호가 맞지 않습니다.');

/**
 * 새 로그인 아이디를 확인한다. 255자 초과·줄바꿈은 400 INVALID_INPUT_VALUE, 다른 계정(운영진·HOST)에 있으면 409 DUPLICATE_USERNAME.
 * 운영진 계정 발급과 HOST 계정 발급이 함께 쓴다.
 */
export function requireUnusedLoginUsername(db: Database, username: string): void {
  requireValidUsername(username);
  if (isLoginUsernameTaken(db, username)) {
    throw new ApiError(409, 'DUPLICATE_USERNAME', '이미 사용 중인 아이디입니다.');
  }
}

/**
 * 아이디·비밀번호를 확인해 세션을 정한다.
 * 아이디가 없거나 비밀번호가 틀리면 어느 쪽인지 알리지 않고 같은 401이다.
 */
function logIn(db: Database, username: string, password: string): AuthSession {
  const admin = findAdminLogin(db, username);
  if (!admin || !isPasswordMatched(admin.password, password)) throw invalidCredentials();
  setSession(db, { adminId: admin.id });
  return toAdminSession(db, admin);
}

/** 서명 없는 Access Token. 화면이 실제 서버와 같은 방법(serverSession)으로 읽는다. */
function mockAccessToken(session: AuthSession): string {
  const claims = {
    sub: String(session.accountId),
    type: 'ADMIN',
    tokenType: 'ACCESS',
    username: session.username,
    role: session.role,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(claims));
  const payload = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `mock.${payload}.mock`;
}

/** 비밀번호 없이 아이디로 세션을 되살린다(임시 API 전용, PUT /api/v1/mock/admin-session { username }). */
export function restoreByUsername(db: Database, username: string): AuthSession {
  const admin = findAdminLogin(db, username);
  if (!admin) throw notFound('계정을 찾을 수 없습니다.');
  setSession(db, { adminId: admin.id });
  return toAdminSession(db, admin);
}

export const authRoutes: MockRoute[] = [
  {
    method: 'POST',
    pattern: '/api/v1/auth/admin/login',
    summary: '로그인. 운영진·HOST 계정(admin.username·password). 틀리면 401 INVALID_CREDENTIALS',
    handler: ({ db, body }) => {
      const data = readBody(body);
      const username = requiredString(data, 'username').trim();
      const session = logIn(db, username, requiredPassword(data, 'password'));
      return { status: 200, data: { access_token: mockAccessToken(session) } };
    },
  },
  {
    method: 'POST',
    pattern: '/api/v1/auth/admin/logout',
    summary:
      '로그아웃. 세션을 지운다(이후 요청자가 필요한 API는 401). 세션이 없으면 401 TOKEN_NOT_FOUND',
    handler: ({ db }) => {
      if (!currentSession(db)) throw new ApiError(401, 'TOKEN_NOT_FOUND', '로그인해 주세요.');
      clearSession(db);
      return { status: 200, data: null };
    },
  },
];
