import type { ClubMemberStatus } from './types';

/**
 * 동아리원을 바꾸지 못하는 이유. 막지 않으면 null.
 * 관련된 상태(수정이면 바꾸기 전·후)에 활동기수가 있으면 MEMBER_ACTIVE_WRITE, 없으면 MEMBER_ALL_WRITE가 필요하다.
 * 두 권한은 서로를 포함하지 않는다. 임시 API의 판정(memberRoutes.ts requireMemberWrite)과 같다.
 * 내 권한을 읽는 중(undefined)이거나 읽지 못했으면(null) 막지 않는다. 최종 판정은 서버가 한다(R11-1).
 */
export function memberWriteBlockReasonOf(
  permissions: readonly string[] | null | undefined,
  ...statuses: ClubMemberStatus[]
): string | null {
  if (!permissions) return null;
  if (statuses.includes('ACTIVE')) {
    return permissions.includes('MEMBER_ACTIVE_WRITE')
      ? null
      : '활동기수 동아리원 정보를 바꾸려면 "활동 기수 목록 CUD" 권한이 필요합니다.';
  }
  return permissions.includes('MEMBER_ALL_WRITE')
    ? null
    : '활동기수가 아닌 동아리원 정보를 바꾸려면 "전체 기수 목록 CUD" 권한이 필요합니다.';
}
