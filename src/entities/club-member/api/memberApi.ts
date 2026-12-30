/** 백엔드 회원 API(MEM-01 목록, MEM-02 등록, MEM-03 수정, MEM-04 삭제, MEM-05 계정 생성용 선택지, MEM-06 탈동 목록, MEM-07 한 명, MEM-08 기수 수료) 호출. 응답 포장({ status, data })을 벗기고 화면 모양으로 바꾼다. */
import type { MemberStatusValue } from '@/entities/cohort/model/seasonDto';
import { api, withQuery } from '@/shared/api/client';
import type { ApiEnvelope } from '@/shared/api/responseData';
import type { Track } from '@/entities/track/model/track';

import type {
  MemberListItem,
  MemberOptionItem,
  WithdrawnMemberItem,
  WithdrawnMemberPage,
} from '../model/memberDto';
import {
  memberCreateBody,
  memberUpdateChanges,
  type MemberWriteFields,
} from '../model/memberRequest';
import type { ClubMember, MemberSummary } from '../model/types';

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
    status: item.status,
  }));
}

/** 명세 회원 한 줄을 동아리원 관리 표의 한 행으로 바꾼다. 비어 있는 개인정보는 빈 문자열이다. */
function toClubMember(item: MemberListItem | WithdrawnMemberItem): ClubMember {
  return {
    id: item.member_id,
    name: item.name,
    nameSuffix: item.name_suffix,
    version: item.version,
    email: item.email ?? '',
    phone: item.phone ?? '',
    university: item.university ?? '',
    major: item.major ?? '',
    term: item.term,
    track: item.track,
    parallelTrack: item.parallel_track,
    birthDate: item.birth_date,
    status: item.status,
    // 명세 회원 정보에는 역할이 없다. 운영진 여부는 operatorTeam으로 본다.
    role: 'MEMBER',
    operatorTeam: 'team_name' in item ? item.team_name : null,
    // 현재 반기 팀장과 HOST 계정은 명세 회원 조회에 없다. 탈동을 막는 경우는 수정 API가 409로 알린다.
    leaderTeams: null,
    hostUsernames: null,
  };
}

/** 동아리원 관리 표의 회원 목록(MEM-01). statuses 중 하나이고 track(있으면)에 속한 회원 전체. */
export async function fetchClubMemberRows(
  statuses: readonly MemberStatusValue[],
  track?: Track,
): Promise<ClubMember[]> {
  const { data } = await api.get<ApiEnvelope<MemberListItem[]>>(
    withQuery('/api/v1/admin/members', { status: statuses.join(','), track }),
  );
  return data.map(toClubMember);
}

/** 탈동 목록 한 쪽(MEM-06). 탈동, 미수료, 제명인 회원을 기수 → 부문 → 이름 순으로 7명씩 준다. */
export async function fetchWithdrawnMembers(
  page: number,
): Promise<{ members: ClubMember[]; currentPage: number; totalPages: number }> {
  const { data } = await api.get<ApiEnvelope<WithdrawnMemberPage>>(
    withQuery('/api/v1/admin/members/withdrawn', { page }),
  );
  return {
    members: data.members.map(toClubMember),
    currentPage: data.current_page,
    totalPages: data.total_pages,
  };
}

/** 동아리원 한 명(MEM-07). 없거나 지운 회원이면 404 MEMBER_NOT_FOUND다. */
export async function fetchClubMember(memberId: number): Promise<ClubMember> {
  const { data } = await api.get<ApiEnvelope<MemberListItem>>(
    `/api/v1/admin/members/${encodeURIComponent(memberId)}`,
  );
  return toClubMember(data);
}

/** 회원 등록(MEM-02). 응답의 member_id를 돌려준다. 반기 명단에는 들어가지 않는다(반기 관리에서 더한다). */
export async function createMember(fields: MemberWriteFields): Promise<number> {
  const { data } = await api.post<ApiEnvelope<{ member_id: number }>>(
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
  member: MemberWriteFields & { id: number; version: number },
  fields: MemberWriteFields,
): Promise<void> {
  const changes = memberUpdateChanges(member, fields);
  if (Object.keys(changes).length === 0) return;
  await api.patch(`/api/v1/admin/members/${encodeURIComponent(member.id)}`, {
    version: member.version,
    ...changes,
  });
}

/**
 * 운영진 계정을 만들 수 있는 회원(MEM-05). 이미 운영진인 회원은 빠지고 기수 → 부문 → 이름 순이다.
 * admin_id가 있으면 그 회원의 HOST 계정이 있어, 계정 만들기(ADMIN-02)에 아이디·비밀번호를 보내지 않는다.
 */
export async function fetchMemberOptions(): Promise<MemberOptionItem[]> {
  const { data } = await api.get<ApiEnvelope<MemberOptionItem[]>>('/api/v1/admin/members/options');
  return data;
}

/**
 * 잘못 등록한 회원 삭제(MEM-04, soft delete). 반기 등록이 있으면 409 MEMBER_HAS_ENROLLMENTS,
 * 관리자 계정을 가진 적이 있으면 409 MEMBER_HAS_ADMIN_REFERENCES다. 탈동은 수정(MEM-03)의 활동 상태로 한다.
 */
export async function deleteMember(memberId: number): Promise<void> {
  await api.delete(`/api/v1/admin/members/${encodeURIComponent(memberId)}`);
}

/**
 * 기수 일괄 수료(MEM-08). 그 기수의 활동 회원을 모두 수료로 바꾸고 바꾼 인원을 돌려준다.
 * 대상이 없으면 409 MEMBER_NO_ACTIVE_IN_TERM, 운영진 계정 보유자가 있으면 409 MEMBER_HAS_OPERATOR_ADMIN이다.
 */
export async function completeTerm(term: number): Promise<number> {
  const { data } = await api.post<ApiEnvelope<{ term: number; completed_count: number }>>(
    '/api/v1/admin/members/completion',
    { term },
  );
  return data.completed_count;
}
