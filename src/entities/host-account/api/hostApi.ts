/**
 * HOST 계정 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 비밀번호 초기화는 운영진 계정과 같은 API(changeAdminPassword)를 쓴다.
 */
import { api, withQuery } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';

import type { GroupLeaderAccountResponse, HostIssueRequest, HostIssueResponse } from '../model/dto';
import type { GroupLeaderAccount } from '../model/types';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** 표는 팀 이름 순으로 보인다. 서버는 팀장 순으로 준다. */
const compareByGroupName = (a: GroupLeaderAccountResponse, b: GroupLeaderAccountResponse): number =>
  compareText(a.group_name, b.group_name) || compareText(String(a.group_id), String(b.group_id));

const toGroupLeaderAccount = (row: GroupLeaderAccountResponse): GroupLeaderAccount => ({
  teamId: String(row.group_id),
  groupType: row.group_type === 'ADV_TEAM' ? 'ADV' : 'STUDY',
  leaderUserId: row.member_id,
  leaderName: row.display_name,
  leaderTerm: row.term,
  leaderTrack: row.track,
  account:
    row.admin_id === null || row.username === null || row.role === null
      ? null
      : { id: row.admin_id, username: row.username, role: row.role },
});

async function fetchByType(
  groupType: GroupLeaderAccountResponse['group_type'],
): Promise<GroupLeaderAccount[]> {
  const rows = responseData<GroupLeaderAccountResponse[]>(
    await api.get(withQuery('/api/v1/admin/host-accounts/groups', { group_type: groupType })),
  );
  return [...rows].sort(compareByGroupName).map(toGroupLeaderAccount);
}

/** 진행 중인 그룹마다 현재 팀장과 그 계정(ADMIN-13). ADV 팀 다음에 스터디가 온다. */
export async function fetchGroupLeaderAccounts(): Promise<GroupLeaderAccount[]> {
  return (await Promise.all([fetchByType('ADV_TEAM'), fetchByType('STUDY')])).flat();
}

/** 계정이 없는 팀장에게 HOST 계정을 발급한다(ATT-81). */
export async function issueHostAccount(
  groupId: string,
  request: HostIssueRequest,
): Promise<HostIssueResponse> {
  return responseData(
    await api.post(
      `/api/v1/admin/attendance/groups/${encodeURIComponent(groupId)}/leader/account`,
      request,
    ),
    'write',
  );
}
