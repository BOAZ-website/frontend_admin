import { type Track, TRACKS } from '@/entities/track/model/track';

import type { UserProfile } from './types';

export interface UserFilter {
  terms: readonly number[];
  tracks: readonly Track[];
  keyword: string;
}

/** 빈 배열은 "제한 없음"으로 취급한다. 결과는 기수 → 부문 → 이름 순으로 정렬한다. */
export function filterUsers(users: readonly UserProfile[], filter: UserFilter): UserProfile[] {
  const keyword = filter.keyword.trim();
  return users
    .filter((user) => filter.terms.length === 0 || filter.terms.includes(user.term))
    .filter((user) => filter.tracks.length === 0 || filter.tracks.includes(user.track))
    .filter((user) => keyword === '' || user.name.includes(keyword))
    .sort(
      (a, b) =>
        a.term - b.term ||
        // 부문은 코드 글자순이 아니라 tracks 순서(분석 → 시각화 → 엔지니어링)로 둔다.
        TRACKS.indexOf(a.track) - TRACKS.indexOf(b.track) ||
        a.name.localeCompare(b.name, 'ko'),
    );
}

/** 스터디 생성 시 고른 스터디원 목록과 그중 스터디장 1명. 스터디장은 항상 스터디원에 포함된다. */
export interface MemberSelection {
  members: readonly UserProfile[];
  leaderId: number | null;
}

export const EMPTY_MEMBER_SELECTION: MemberSelection = { members: [], leaderId: null };

/** 스터디원 체크 토글. 스터디장이 빠지면 스터디장 지정도 함께 해제한다. */
export function toggleMember(selection: MemberSelection, user: UserProfile): MemberSelection {
  const isMember = selection.members.some((m) => m.id === user.id);
  if (!isMember) return { ...selection, members: [...selection.members, user] };
  return {
    members: selection.members.filter((m) => m.id !== user.id),
    leaderId: selection.leaderId === user.id ? null : selection.leaderId,
  };
}

/** 스터디장 토글. 아직 스터디원이 아니면 함께 추가한다. 스터디장은 1명만 지정된다. */
export function toggleLeader(selection: MemberSelection, user: UserProfile): MemberSelection {
  if (selection.leaderId === user.id) return { ...selection, leaderId: null };
  const isMember = selection.members.some((m) => m.id === user.id);
  return {
    members: isMember ? selection.members : [...selection.members, user],
    leaderId: user.id,
  };
}

/** 주어진 회원들을 스터디원에 추가한다(이미 있는 회원은 유지). */
export function addMembers(
  selection: MemberSelection,
  users: readonly UserProfile[],
): MemberSelection {
  const existing = new Set(selection.members.map((m) => m.id));
  return {
    ...selection,
    members: [...selection.members, ...users.filter((u) => !existing.has(u.id))],
  };
}

/** 저장된 명단에서 바꾼 내용. 전체 명단을 들고 있으면 그사이 다른 사람이 바꾼 스터디원을 되돌리게 된다. */
export interface MemberSelectionChanges {
  added: readonly UserProfile[];
  removedIds: readonly number[];
  /** 바꾸지 않았으면 undefined, 지정을 해제했으면 null. */
  leaderId: number | null | undefined;
}

/** 저장된 명단과 고른 명단을 비교해 바꾼 내용만 뽑는다. */
export function diffMemberSelection(
  saved: MemberSelection,
  next: MemberSelection,
): MemberSelectionChanges {
  const savedIds = new Set(saved.members.map((m) => m.id));
  const nextIds = new Set(next.members.map((m) => m.id));
  return {
    added: next.members.filter((m) => !savedIds.has(m.id)),
    removedIds: saved.members.filter((m) => !nextIds.has(m.id)).map((m) => m.id),
    leaderId: next.leaderId === saved.leaderId ? undefined : next.leaderId,
  };
}

/** 바꾼 내용을 최신 명단에 적용한다. 스터디장이 명단에서 빠졌으면 지정을 해제해 다시 고르게 한다. */
export function applyMemberSelectionChanges(
  saved: MemberSelection,
  changes: MemberSelectionChanges,
): MemberSelection {
  const { members } = addMembers(
    { ...saved, members: saved.members.filter((m) => !changes.removedIds.includes(m.id)) },
    changes.added,
  );
  const { leaderId } = changes;
  if (leaderId === undefined) {
    const isLeaderRemoved = saved.leaderId !== null && changes.removedIds.includes(saved.leaderId);
    return { members, leaderId: isLeaderRemoved ? null : saved.leaderId };
  }
  return { members, leaderId: members.some((m) => m.id === leaderId) ? leaderId : null };
}

export function findLeader(selection: MemberSelection): UserProfile | null {
  return selection.members.find((m) => m.id === selection.leaderId) ?? null;
}
