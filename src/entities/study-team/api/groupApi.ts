/** 출결 그룹 API(백엔드 ATT-24~32). 바꾸는 요청은 모두 version을 보내고, 응답의 새 version을 다음 요청에 쓴다. */
import { api } from '@/shared/api/client';
import type { ApiEnvelope } from '@/shared/api/responseData';

import type {
  CreateStudyGroupRequest,
  GroupDetailDto,
  GroupLeaderResult,
  GroupMembershipResult,
  GroupSummaryDto,
  PeriodType,
  PlannedSessionsResult,
} from '../model/groupDto';

const BASE = '/api/v1/admin/attendance';

const dataOf = async <T>(request: Promise<ApiEnvelope<T>>): Promise<T> => (await request).data;
const groupPath = (groupId: string) => `${BASE}/groups/${encodeURIComponent(groupId)}`;

/** ATT-24 그룹 목록. groupType을 주면 그 종류만. */
export function fetchGroups(
  seasonId: number,
  groupType?: 'STUDY' | 'ADV_TEAM',
): Promise<GroupSummaryDto[]> {
  const query = groupType ? `?group_type=${groupType}` : '';
  return dataOf(
    api.get<ApiEnvelope<GroupSummaryDto[]>>(`${BASE}/seasons/${seasonId}/groups${query}`),
  );
}

/** ATT-25 그룹 상세. */
export function fetchGroupDetail(groupId: string): Promise<GroupDetailDto> {
  return dataOf(api.get<ApiEnvelope<GroupDetailDto>>(groupPath(groupId)));
}

/** ATT-26 스터디 생성. */
export function createStudyGroup(
  seasonId: number,
  request: CreateStudyGroupRequest,
): Promise<GroupDetailDto> {
  return dataOf(
    api.post<ApiEnvelope<GroupDetailDto>>(`${BASE}/seasons/${seasonId}/groups`, request),
  );
}

/** ATT-27 그룹 이름 수정. */
export function renameGroup(
  groupId: string,
  name: string,
  version: number,
): Promise<GroupDetailDto> {
  return dataOf(api.patch<ApiEnvelope<GroupDetailDto>>(groupPath(groupId), { name, version }));
}

/** ATT-28 그룹 삭제. */
export async function deleteGroup(groupId: string, version: number): Promise<void> {
  await api.delete(groupPath(groupId), { version });
}

/** ATT-29 구성원 추가. */
export function addGroupMember(
  groupId: string,
  enrollmentId: number,
  version: number,
): Promise<GroupMembershipResult> {
  return dataOf(
    api.post<ApiEnvelope<GroupMembershipResult>>(`${groupPath(groupId)}/memberships`, {
      enrollment_id: enrollmentId,
      version,
    }),
  );
}

/** ATT-30 구성원 해제. 승인 대기 제출에 든 회원이면 409 GROUP_HAS_PENDING_SUBMISSIONS. */
export function removeGroupMember(
  groupId: string,
  enrollmentId: number,
  version: number,
): Promise<GroupMembershipResult> {
  return dataOf(
    api.delete<ApiEnvelope<GroupMembershipResult>>(`${groupPath(groupId)}/memberships`, {
      enrollment_id: enrollmentId,
      version,
    }),
  );
}

/** ATT-31 그룹장 지정. 기존 그룹장은 자동으로 해제된다. */
export function assignGroupLeader(
  groupId: string,
  enrollmentId: number,
  version: number,
): Promise<GroupLeaderResult> {
  return dataOf(
    api.put<ApiEnvelope<GroupLeaderResult>>(`${groupPath(groupId)}/leader`, {
      enrollment_id: enrollmentId,
      version,
    }),
  );
}

/** ATT-32 계획 회차 정정. */
export function correctPlannedSessions(
  groupId: string,
  plannedSessions: number,
  version: number,
): Promise<PlannedSessionsResult> {
  return dataOf(
    api.patch<ApiEnvelope<PlannedSessionsResult>>(`${groupPath(groupId)}/planned-sessions`, {
      planned_sessions: plannedSessions,
      version,
    }),
  );
}

/** 반기 기간 id(season_period.id). 스터디 생성(ATT-26)이 기간을 id로 받는다. 반기 상세(ATT-02)의 periods에서 찾는다. */
export async function fetchSeasonPeriodId(
  seasonId: number,
  periodType: PeriodType,
): Promise<number | null> {
  const detail = await dataOf(
    api.get<ApiEnvelope<{ periods: { id: number; period_type: PeriodType }[] }>>(
      `${BASE}/seasons/${seasonId}`,
    ),
  );
  return detail.periods.find((period) => period.period_type === periodType)?.id ?? null;
}
