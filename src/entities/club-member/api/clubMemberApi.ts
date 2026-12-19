/**
 * 동아리원 관리 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 목록·등록·수정은 명세 경로(memberApi.ts)로 옮겼다. 삭제와 계정 발급 창의 회원 목록은 아직 이 옛 경로를 쓴다.
 */
import { api } from '@/shared/api/client';

import type { ClubMember } from '../model/types';

const clubMemberPath = (memberId: string) => `/api/v1/club-members/${encodeURIComponent(memberId)}`;

export function fetchClubMembers(): Promise<ClubMember[]> {
  return api.get('/api/v1/club-members');
}

/**
 * 잘못 등록한 동아리원을 지운다(DELETE). 서버는 행을 남기고 목록에서만 뺀다.
 * 반기 명단에 오른 적이 있거나 운영진·HOST 계정이 있으면 409로 거절된다. 탈동은 활동 상태 수정으로 한다.
 */
export function deleteClubMember(memberId: string): Promise<void> {
  return api.delete(clubMemberPath(memberId));
}
