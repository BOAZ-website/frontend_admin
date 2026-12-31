/**
 * 로그인 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 비밀번호는 요청에만 쓰고 브라우저에 저장하지 않는다.
 */
import { ApiError, isApiError } from '@/shared/api/apiError';
import { ADMIN_REFRESH_PATH, api, setAccessToken, shouldUseMockApi } from '@/shared/api/client';
import { invalidApiResponse, responseData } from '@/shared/api/responseData';
import { fetchMyAccount } from '@/entities/admin-account/api/adminAccountApi';
import { fetchLeaderGroupIds } from '@/entities/attendance/api/studyLeaderApi';
import { serverSession } from '../model/serverSession';

import type { AuthSession, LoginRequest } from '../model/types';

/**
 * 아이디·비밀번호로 로그인한다. 운영진 계정이 맞으면 운영진 세션, HOST 계정이 맞으면 HOST 세션이다.
 * 틀리면 401(INVALID_CREDENTIALS)로 거절된다. 정리된(삭제된) HOST 계정도 같은 401이다.
 * 담당 그룹(leaderTeamIds)은 비어 있다. 화면을 열기 전에 withLeaderGroups로 채운다.
 */
export async function login(request: LoginRequest): Promise<AuthSession> {
  setAccessToken(null);
  return authenticate('/api/v1/auth/admin/login', request);
}

async function authenticate(path: string, request?: LoginRequest): Promise<AuthSession> {
  try {
    const response = await api.post<unknown>(path, request).catch((error: unknown) => {
      // 2xx인데 본문을 읽지 못했다. 인증은 반영 여부를 확인할 쓰기가 아니므로 응답 불일치로 알린다.
      throw isApiError(error, { code: 'HTTP_ERROR' }) && error.status >= 200 && error.status < 300
        ? invalidApiResponse()
        : error;
    });
    const data = responseData<unknown>(response);
    const access_token =
      typeof data === 'object' && data !== null && 'access_token' in data
        ? data.access_token
        : undefined;
    if (typeof access_token !== 'string' || !access_token) {
      throw invalidApiResponse();
    }
    setAccessToken(access_token);
    const me = await fetchMyAccount();
    return serverSession(access_token, me);
  } catch (error) {
    setAccessToken(null);
    throw error;
  }
}

/**
 * HOST 세션에 담당 그룹을 채운다. 내 계정 응답에는 없어 진입 화면과 기본 팀에 쓰는 HOST만 따로 읽는다.
 * 5xx·시간 초과·네트워크 오류는 토큰을 남기고 던져, 다시 로그인하지 않고 이 조회만 다시 할 수 있게 한다. 401이면 토큰을 지운다.
 */
export async function withLeaderGroups(session: AuthSession): Promise<AuthSession> {
  if (session.role !== 'HOST') return session;
  try {
    return { ...session, leaderTeamIds: await fetchLeaderGroupIds() };
  } catch (error) {
    if (isApiError(error, { status: 401 })) setAccessToken(null);
    throw error;
  }
}

/**
 * 로그아웃한다. 세션이 지워져 다시 로그인하기 전까지 요청자가 필요한 API는 401이다.
 * 토큰이 만료됐으면 client가 갱신한 뒤 다시 보낸다. 갱신도 거절되면(401) 서버에서 이미 끝난 로그인이라 로그아웃으로 본다.
 * 네트워크 오류·시간 초과·5xx면 토큰을 남기고 오류를 던져 다시 시도할 수 있게 한다.
 */
export async function logout(): Promise<void> {
  try {
    await api.post('/api/v1/auth/admin/logout');
  } catch (error) {
    if (!isApiError(error, { status: 401 })) throw error;
  }
  setAccessToken(null);
}

/**
 * 임시 API는 username, 실제 서버는 HttpOnly Refresh Token 쿠키로 복구한다.
 * 쿠키는 브라우저의 모든 탭이 함께 쓰므로 정책은 브라우저 단위다. 새로고침한 탭은 마지막으로 로그인한 계정으로 열린다.
 * 새로고침으로 시작한 복구는 저장한 아이디(localStorage)가 이미 그 계정이라 아래 비교를 통과한다.
 * 이 비교가 막는 것은 이 탭이 처음 읽은 아이디와 쿠키 계정이 달라진 경우다.
 *  - 복구 요청이 오가는 사이 다른 탭이 다른 계정으로 로그인했다.
 *  - 복구 실패 화면에서 "다시 시도"를 누르기 전에 다른 탭이 다른 계정으로 로그인했다(처음 읽은 아이디로 비교한다).
 * 이때는 세션을 열지 않고 401로 거절한다. 호출한 쪽은 로그인 화면에 안내를 띄워 다시 로그인하게 한다.
 */
export async function restoreSession(username: string): Promise<AuthSession> {
  if (shouldUseMockApi()) return api.put('/api/v1/mock/admin-session', { username });
  setAccessToken(null);
  const session = await authenticate(ADMIN_REFRESH_PATH);
  if (session.username !== username) {
    setAccessToken(null);
    throw new ApiError(
      401,
      'SESSION_ACCOUNT_CHANGED',
      '다른 계정으로 로그인되어 있습니다. 다시 로그인해 주세요.',
    );
  }
  return withLeaderGroups(session);
}
