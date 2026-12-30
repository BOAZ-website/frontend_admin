/**
 * 운영진 계정 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 경로는 백엔드 AdminController 기준이며, 권한 커스텀·카탈로그 응답 형태는 백엔드와 협의가 필요하다.
 */
import type { ApiEnvelope } from '@/entities/cohort/model/seasonDto';
import { isApiError } from '@/shared/api/apiError';
import { api, shouldUseMockApi } from '@/shared/api/client';
import { invalidApiResponse, responseData } from '@/shared/api/responseData';

import type {
  AdminCreateRequest,
  AdminCreateResponse,
  AdminPasswordRequest,
  AdminPermissionsRequest,
  AdminUpdateRequest,
} from '../model/dto';
import type { AccountHolder, AdminAccount, MyAccount, PermissionCatalog } from '../model/types';

const accountPath = (accountId: number) => `/api/v1/admin/accounts/${accountId}`;

/** 계정을 가진 사람 전체(운영진 계정 + HOST 계정). 계정별 권한 관리 탭의 목록에 쓴다. */
export function fetchAccountHolders(): Promise<AccountHolder[]> {
  return api.get('/api/v1/admin/account-holders');
}

/** 내 계정(ADMIN-07). HOST를 포함해 로그인한 모든 계정이 읽을 수 있다. */
export async function fetchMyAccount(): Promise<MyAccount> {
  const response = await api.get<unknown>('/api/v1/admin/accounts/me');
  const me = (shouldUseMockApi() ? response : responseData<unknown>(response)) as MyAccount;
  if (
    !me ||
    !Number.isSafeInteger(me.admin_id) ||
    typeof me.name !== 'string' ||
    typeof me.display_name !== 'string' ||
    typeof me.team_name !== 'string' ||
    !Array.isArray(me.effective_permissions) ||
    !me.effective_permissions.every((permission: unknown) => typeof permission === 'string')
  ) {
    throw invalidApiResponse();
  }
  return me;
}

/** 운영진 계정 목록(ADMIN-01). HOST 계정은 빠진다. */
export function fetchAdminAccounts(): Promise<AdminAccount[]> {
  return api.get('/api/v1/admin/accounts');
}

/** 계정 하나(ADMIN-03). 본인 계정은 "본인 계정 조회" 권한으로 읽는다. HOST 계정은 본인이어도 403이다. */
export function fetchAdminAccount(accountId: number): Promise<AdminAccount> {
  return api.get(accountPath(accountId));
}

/**
 * 본인 계정 상세. 조회 권한이 없으면(403) null이고, 그 밖의 실패는 던진다.
 * 상세가 없어도 화면을 보일 수 있는 곳에서 쓴다.
 */
export function fetchMyAccountDetail(accountId: number): Promise<AdminAccount | null> {
  return fetchAdminAccount(accountId).catch((error: unknown) => {
    if (isApiError(error, { status: 403 })) return null;
    throw error;
  });
}

/** 운영진 계정 만들기(ADMIN-02). HOST 계정이 있는 회원이면 그 계정을 운영진 계정으로 바꾼다. */
export async function createAdminAccount(
  request: AdminCreateRequest,
): Promise<AdminCreateResponse> {
  const { data } = await api.post<ApiEnvelope<AdminCreateResponse>>(
    '/api/v1/admin/accounts',
    request,
  );
  return data;
}

/** 팀·팀장 여부 수정(ADMIN-04). 팀이 바뀌면 그 계정의 권한 예외와 로그인이 지워진다. */
export function updateAdminAccount(
  accountId: number,
  request: AdminUpdateRequest,
): Promise<{ admin_id: number }> {
  return api.patch(accountPath(accountId), request);
}

export function changeAdminPassword(
  accountId: number,
  request: AdminPasswordRequest,
): Promise<void> {
  return api.patch(`${accountPath(accountId)}/password`, request);
}

/** 계정 해지(ADMIN-05). 본인 계정도 지울 수 있고, 마지막 MASTER 계정만 400 LAST_MASTER다. */
export function deleteAdminAccount(accountId: number): Promise<void> {
  return api.delete(accountPath(accountId));
}

export function fetchPermissionCatalog(): Promise<PermissionCatalog> {
  return api.get('/api/v1/admin/permissions');
}

/** 체크된 최종 권한 집합을 보낸다. 기본 세트와의 차이 계산은 서버가 한다. */
export function saveAccountPermissions(
  accountId: number,
  request: AdminPermissionsRequest,
): Promise<AdminAccount> {
  return api.put(`${accountPath(accountId)}/permissions`, request);
}
