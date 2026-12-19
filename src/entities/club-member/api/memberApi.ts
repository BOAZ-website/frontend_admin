/** 백엔드 회원 API(MEM-01 목록, MEM-02 등록, MEM-03 수정) 호출. 응답 포장({ status, data })을 벗기고 화면 모양으로 바꾼다. */
import type { ApiEnvelope, MemberStatusValue } from '@/entities/cohort/model/seasonDto';
import { api, withQuery } from '@/shared/api/client';

import type { MemberListItem } from '../model/memberDto';
import {
  memberCreateBody,
  memberUpdateChanges,
  type MemberWriteFields,
} from '../model/memberRequest';
import type { MemberSummary } from '../model/types';

/** 회원 목록(MEM-01). statuses 중 하나인 회원을 부문 → 이름 순으로 받는다. */
export async function fetchMembers(
  statuses: readonly MemberStatusValue[],
): Promise<MemberSummary[]> {
  const { data } = await api.get<ApiEnvelope<MemberListItem[]>>(
    withQuery('/api/v1/admin/members', { status: statuses.join(',') }),
  );
  return data.map((item) => ({
    id: item.member_id,
    name: item.display_name,
    term: item.term,
    track: item.track,
    parallelTrack: item.parallel_track,
    // 화면의 활동 상태에는 제명이 없어 탈동으로 보인다(ATT-18 명단과 같다).
    status: item.status === 'EXPELLED' ? 'WITHDRAWN' : item.status,
  }));
}

/** 회원 등록(MEM-02). 응답의 member_id를 돌려준다. 반기 명단에는 들어가지 않는다(반기 관리에서 더한다). */
export async function createMember(fields: MemberWriteFields): Promise<string> {
  const { data } = await api.post<ApiEnvelope<{ member_id: string }>>(
    '/api/v1/admin/members',
    memberCreateBody(fields),
  );
  return data.member_id;
}

/**
 * 회원 수정(MEM-03). 조회 때 받은 version과 바꾼 칸만 보낸다. 바꾼 칸이 없으면 요청하지 않는다.
 * 다른 사람이 먼저 고쳤으면 409 OPTIMISTIC_LOCK_CONFLICT다.
 */
export async function updateMember(
  member: MemberWriteFields & { id: string; version: number },
  fields: MemberWriteFields,
): Promise<void> {
  const changes = memberUpdateChanges(member, fields);
  if (Object.keys(changes).length === 0) return;
  await api.patch(`/api/v1/admin/members/${encodeURIComponent(member.id)}`, {
    version: member.version,
    ...changes,
  });
}
