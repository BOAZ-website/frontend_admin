/**
 * 로그인 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 비밀번호는 요청에만 쓰고 브라우저에 저장하지 않는다.
 */
import { ApiError, isApiError } from '@/shared/api/apiError';
import { api, setAccessToken, shouldUseMockApi } from '@/shared/api/client';
import { invalidApiResponse, responseData } from '@/shared/api/responseData';
import { fetchMyAccount } from '@/entities/admin-account/api/adminAccountApi';
import { serverSession } from '../model/serverSession';

import type { AuthSession, LoginRequest } from '../model/types';

/**
 * 아이디·비밀번호로 로그인한다. 운영진 계정이 맞으면 운영진 세션, HOST 계정이 맞으면 HOST 세션이다.
 * 틀리면 401(INVALID_CREDENTIALS)로 거절된다. 정리된(삭제된) HOST 계정도 같은 401이다.
 */
export async function login(request: LoginRequest): Promise<AuthSession> {
  if (shouldUseMockApi()) return api.post('/api/v1/auth/login', request);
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

/** 로그아웃한다. 세션이 지워져 다시 로그인하기 전까지 요청자가 필요한 API는 401이다. */
export async function logout(): Promise<void> {
  try {
    await api.post(shouldUseMockApi() ? '/api/v1/auth/logout' : '/api/v1/auth/admin/logout');
  } finally {
    setAccessToken(null);
  }
}

/**
 * 임시 API는 username, 실제 서버는 HttpOnly Refresh Token 쿠키로 복구한다.
 * 쿠키는 브라우저의 모든 탭이 함께 쓰므로, 다른 탭에서 다른 계정으로 로그인했으면 그 계정 세션이 돌아온다.
 * 이때는 세션을 열지 않고 401로 거절해 이 탭에서 다시 로그인하게 한다.
 */
export async function restoreSession(username: string): Promise<AuthSession> {
  if (shouldUseMockApi()) return api.put('/api/v1/mock/admin-session', { username });
  setAccessToken(null);
  const session = await authenticate('/api/v1/auth/admin/refresh');
  if (session.username !== username) {
    setAccessToken(null);
    throw new ApiError(
      401,
      'SESSION_ACCOUNT_CHANGED',
      '다른 계정으로 로그인되어 있습니다. 다시 로그인해 주세요.',
    );
  }
  return session;
}
