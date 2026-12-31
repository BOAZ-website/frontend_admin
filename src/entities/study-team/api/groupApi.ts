/** 출결 그룹 API(백엔드 ATT-24~32). 바꾸는 요청은 모두 version을 보내고, 응답의 새 version을 다음 요청에 쓴다. */
import { api } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';

import type {
  CreateAdvTeamGroupRequest,
  CreateStudyGroupRequest,
  GroupDetailDto,
  GroupLeaderResult,
  GroupMembershipResult,
  GroupSummaryDto,
  PeriodType,
  PlannedSessionsResult,
} from '../model/groupDto';

const BASE = '/api/v1/admin/attendance';

const groupPath = (groupId: string) => `${BASE}/groups/${encodeURIComponent(groupId)}`;

/** ATT-24 그룹 목록. groupType을 주면 그 종류만. */
export async function fetchGroups(
  seasonId: number,
  groupType?: 'STUDY' | 'ADV_TEAM',
): Promise<GroupSummaryDto[]> {
  const query = groupType ? `?group_type=${groupType}` : '';
  return responseData(await api.get(`${BASE}/seasons/${seasonId}/groups${query}`));
}

/** ATT-25 그룹 상세. */
export async function fetchGroupDetail(groupId: string): Promise<GroupDetailDto> {
  return responseData(await api.get(groupPath(groupId)));
}

/** ATT-26 그룹 생성(스터디, ADV 팀). */
export async function createGroup(
  seasonId: number,
  request: CreateStudyGroupRequest | CreateAdvTeamGroupRequest,
): Promise<GroupDetailDto> {
  return responseData(await api.post(`${BASE}/seasons/${seasonId}/groups`, request), 'write');
}

/** ATT-27 그룹 이름 수정. */
export async function renameGroup(
  groupId: string,
  name: string,
  version: number,
): Promise<GroupDetailDto> {
  return responseData(await api.patch(groupPath(groupId), { name, version }), 'write');
}

/** ATT-28 그룹 삭제. */
export async function deleteGroup(groupId: string, version: number): Promise<void> {
  await api.delete(groupPath(groupId), { version });
}

/** ATT-29 구성원 추가. 그룹에 승인 대기 제출이 있으면 409 GROUP_HAS_PENDING_SUBMISSIONS. */
export async function addGroupMember(
  groupId: string,
  enrollmentId: number,
  version: number,
): Promise<GroupMembershipResult> {
  return responseData(
    await api.post(`${groupPath(groupId)}/memberships`, {
      enrollment_id: enrollmentId,
      version,
    }),
    'write',
  );
}

/** ATT-30 구성원 해제. 승인 대기 제출에 든 회원이면 409 GROUP_HAS_PENDING_SUBMISSIONS. */
export async function removeGroupMember(
  groupId: string,
  enrollmentId: number,
  version: number,
): Promise<GroupMembershipResult> {
  return responseData(
    await api.delete(`${groupPath(groupId)}/memberships`, {
      enrollment_id: enrollmentId,
      version,
    }),
    'write',
  );
}

/** ATT-31 그룹장 지정. 기존 그룹장은 자동으로 해제된다. */
export async function assignGroupLeader(
  groupId: string,
  enrollmentId: number,
  version: number,
): Promise<GroupLeaderResult> {
  return responseData(
    await api.put(`${groupPath(groupId)}/leader`, {
      enrollment_id: enrollmentId,
      version,
    }),
    'write',
  );
}

/** ATT-32 계획 회차 정정. */
export async function correctPlannedSessions(
  groupId: string,
  plannedSessions: number,
  version: number,
): Promise<PlannedSessionsResult> {
  return responseData(
    await api.patch(`${groupPath(groupId)}/planned-sessions`, {
      planned_sessions: plannedSessions,
      version,
    }),
    'write',
  );
}

/** 반기 기간 id(season_period.id). 스터디 생성(ATT-26)이 기간을 id로 받는다. 반기 상세(ATT-02)의 periods에서 찾는다. */
export async function fetchSeasonPeriodId(
  seasonId: number,
  periodType: PeriodType,
): Promise<number | null> {
  const detail = responseData<{ periods: { id: number; period_type: PeriodType }[] }>(
    await api.get(`${BASE}/seasons/${seasonId}`),
  );
  return detail.periods.find((period) => period.period_type === periodType)?.id ?? null;
}
