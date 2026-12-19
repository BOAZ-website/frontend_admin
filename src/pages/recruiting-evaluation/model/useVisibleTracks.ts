import { fetchAdminAccount, fetchMyAccount } from '@/entities/admin-account/api/adminAccountApi';
import { can } from '@/entities/admin-account/model/can';
import { GROUP_LEADER_TEAM } from '@/entities/admin-account/model/teams';
import { useLoaded } from '@/shared/lib/useLoaded';

import { visibleTracksOf } from './applicantList';
import type { TrackType } from './types';

// useLoaded는 참조가 바뀌지 않는 함수를 받아야 해서 모듈 최상위에 둔다.
// 권한은 /me(ADMIN-07)에서 읽는다. 상세(ADMIN-03) 응답에는 권한이 없고 부문만 있다.
// 부문이 필요할 때만 상세를 읽는다. 전체 부문 권한이면 부문을 보지 않고, HOST는 상세를 읽을 권한이 없다.
// 상세를 못 읽으면(본인 조회 권한 없음 등) 부문 없이 권한으로만 판정한다.
const loadMyAccount = async () => {
  const me = await fetchMyAccount();
  const needsTrack = !can(me, 'EVALUATION_ALL_TRACK_WRITE') && me.team_name !== GROUP_LEADER_TEAM;
  const detail = needsTrack ? await fetchAdminAccount(me.admin_id).catch(() => null) : null;
  return { effective_permissions: me.effective_permissions, track: detail?.track ?? '' };
};

/** 로그인한 계정이 전체 지원 현황 지표에서 볼 부문(visibleTracksOf). 읽는 중이거나 읽지 못하면 빈 목록이다. */
export function useVisibleTracks(): TrackType[] {
  return visibleTracksOf(useLoaded('me', loadMyAccount).data);
}
