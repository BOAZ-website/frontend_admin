import {
  type ClubMember,
  type ClubMemberStatus,
  type ClubMemberTermScope,
  isLeftClubStatus,
} from '@/entities/club-member/model/types';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { getTrackFilterLabel, TRACKS, type Track } from '@/entities/track/model/track';
import { phoneMatches } from '@/shared/lib/inputFormat';

/** 운영진 필터에서 운영진이 아닌 사람을 고르는 값. 그 밖의 값은 운영진 팀 이름이다. */
export const NOT_OPERATOR = 'NONE';

/** 부문 명단의 id(주소에 남기는 값). */
const TRACK_SHEET_IDS = {
  ANALYSIS: 'analysis',
  VISUALIZATION: 'visualization',
  ENGINEERING: 'engineering',
} as const satisfies Record<Track, string>;

export type MemberSheet = 'active' | 'completed' | 'withdrawn' | (typeof TRACK_SHEET_IDS)[Track];

/** 왼쪽 목록의 명단 한 개. 활동 상태로 나눈 명단(status)과 부문 명단(track)이 있다. */
export type MemberSheetItem = { id: MemberSheet; label: string } & (
  | { kind: 'status'; status: ClubMemberStatus; track: null }
  | { kind: 'track'; status: null; track: Track }
);

/**
 * 동아리원 명단. 왼쪽 목록에서 고르는 단위다.
 * - 활동기수·수료기수 목록: 부문과 관계없이 그 활동 상태인 사람(status)
 * - 부문 명단: 그 부문에서 탈동하지 않은 사람(track). 순서는 TRACKS를 따른다.
 * - 탈동 명단: 부문과 관계없이 탈동·미수료·제명인 사람(MEM-06, 7명씩)
 * id는 주소('#system-members/<id>')에 남기는 값이다.
 */
export const MEMBER_SHEETS: readonly MemberSheetItem[] = [
  { id: 'active', label: '활동기수 목록', kind: 'status', status: 'ACTIVE', track: null },
  { id: 'completed', label: '수료기수 목록', kind: 'status', status: 'COMPLETED', track: null },
  ...TRACKS.map((track): MemberSheetItem => ({
    id: TRACK_SHEET_IDS[track],
    label: getTrackFilterLabel(track),
    kind: 'track',
    status: null,
    track,
  })),
  // 미수료·제명도 활동을 마치지 못하고 나간 사람이라 탈동 명단에 함께 둔다(MEM-06).
  {
    id: 'withdrawn',
    label: '탈동, 미수료, 제명',
    kind: 'status',
    status: 'WITHDRAWN',
    track: null,
  },
];

export const isMemberSheet = (value: string): value is MemberSheet =>
  MEMBER_SHEETS.some((sheet) => sheet.id === value);

/**
 * 한 페이지에 한 기수씩 보여 주는 명단의 읽기 조건(회원 목록 MEM-01에서 그 기수만 고른다).
 * 활동기수·수료기수 목록은 { status }, 부문 명단은 { track }(그 부문의 활동·수료 사람)이다.
 * 탈동 명단이나 명단을 닫았을 때(null)는 기수 페이지가 없어 null이다.
 */
export function termScopeOfSheet(sheet: MemberSheet | null): ClubMemberTermScope | null {
  const item = MEMBER_SHEETS.find((candidate) => candidate.id === sheet);
  if (!item) return null;
  if (item.kind === 'track') return { track: item.track };
  return item.status === 'ACTIVE' || item.status === 'COMPLETED' ? { status: item.status } : null;
}

/** 명단에 들어가는 사람인지. */
export function isInSheet(member: ClubMember, sheet: MemberSheet): boolean {
  const item = MEMBER_SHEETS.find((candidate) => candidate.id === sheet);
  if (!item) return true;
  const isLeft = isLeftClubStatus(member.status);
  if (item.kind === 'status')
    return item.status === 'WITHDRAWN' ? isLeft : member.status === item.status;
  return member.track === item.track && !isLeft;
}

export interface ClubMemberFilter {
  query: string;
  term: number | 'ALL';
  track: Track | 'ALL';
  status: ClubMemberStatus | 'ALL';
  /** 운영진 필터: 'ALL'(전체), NOT_OPERATOR(운영진 아님), 또는 팀 이름. 없으면 전체다. */
  operator?: string;
  /** 보고 있는 시트. 없으면 시트로 거르지 않는다. */
  sheet?: MemberSheet;
}

export function filterClubMembers(
  members: readonly ClubMember[],
  filter: ClubMemberFilter,
): ClubMember[] {
  const query = filter.query.trim().toLocaleLowerCase('ko');

  return members.filter((member) => {
    const matchesQuery =
      !query ||
      displayNameOf(member.name, member.nameSuffix).toLocaleLowerCase('ko').includes(query) ||
      member.email.toLocaleLowerCase('ko').includes(query) ||
      phoneMatches(member.phone, query);
    const matchesTerm = filter.term === 'ALL' || member.term === filter.term;
    const matchesTrack = filter.track === 'ALL' || member.track === filter.track;
    const matchesStatus = filter.status === 'ALL' || member.status === filter.status;
    const operator = filter.operator ?? 'ALL';
    const matchesOperator =
      operator === 'ALL' ||
      (operator === NOT_OPERATOR ? !member.operatorTeam : member.operatorTeam === operator);

    const matchesSheet = !filter.sheet || isInSheet(member, filter.sheet);

    return (
      matchesQuery &&
      matchesTerm &&
      matchesTrack &&
      matchesStatus &&
      matchesOperator &&
      matchesSheet
    );
  });
}
