import type { MemberSummary } from '@/entities/club-member/model/types';
import type { RosterEntryDto } from '@/entities/cohort/model/dto';

/** 명단에 더할 후보를 거르는 조건. */
export interface RosterCandidateFilter {
  term: number | 'ALL';
  query: string;
}

/** 명단에 더할 수 있는 동아리원: 탈동하지 않았고 명단에 없으며 기수·이름 조건에 맞는 사람. 큰 기수부터 이름순. */
export function rosterCandidates(
  members: readonly MemberSummary[],
  inRosterIds: ReadonlySet<number>,
  { term, query }: RosterCandidateFilter,
): MemberSummary[] {
  const keyword = query.trim();
  return members
    .filter(
      (m) =>
        m.status !== 'WITHDRAWN' &&
        !inRosterIds.has(m.id) &&
        (term === 'ALL' || m.term === term) &&
        m.name.includes(keyword),
    )
    .sort((a, b) => b.term - a.term || a.name.localeCompare(b.name, 'ko'));
}

/**
 * 목록에서 한 줄을 눌렀을 때의 체크 상태. 누른 줄은 상태가 뒤집히고, from이 있으면(Shift)
 * from 줄부터 누른 줄까지 모두 누른 줄의 새 상태로 맞춘다.
 */
export function withCheckedRange(
  checked: ReadonlySet<number>,
  ids: readonly number[],
  from: number | null,
  to: number,
): Set<number> {
  const isOn = !checked.has(ids[to]);
  const start = from === null ? to : Math.min(from, to);
  const end = from === null ? to : Math.max(from, to);
  const next = new Set(checked);
  ids.slice(start, end + 1).forEach((id) => (isOn ? next.add(id) : next.delete(id)));
  return next;
}

/** 저장된 명단 줄에서 고친(아직 저장하지 않은) 값. 명단 수정(ATT-21)으로 보낼 수 있는 구분·병행·비고만 둔다. */
export type RosterRowDraft = Partial<
  Pick<RosterEntryDto, 'kind' | 'parallelTrack' | 'parallelQuit' | 'note'>
>;

/**
 * 줄 초안에 patch를 합치고, 저장된 값과 같아진 칸은 뺀다. 남은 칸이 없으면 null(고친 것 없음).
 * 수료 기수로 바꾸면 병행 부문을 지운다(수료 기수는 병행을 정할 수 없다, ATT-21).
 * 병행 부문을 지우면 포기 정보도 지운다(병행 부문 없이는 포기 정보를 둘 수 없다).
 */
export function mergeRowDraft(
  saved: RosterEntryDto,
  draft: RosterRowDraft | undefined,
  patch: RosterRowDraft,
): RosterRowDraft | null {
  const merged: RosterRowDraft = { ...draft, ...patch };
  if (merged.kind === 'EXTRA') merged.parallelTrack = null;
  if (merged.parallelTrack === null) merged.parallelQuit = null;
  const next: RosterRowDraft = {
    ...(merged.kind !== undefined && merged.kind !== saved.kind && { kind: merged.kind }),
    ...(merged.parallelTrack !== undefined &&
      merged.parallelTrack !== saved.parallelTrack && { parallelTrack: merged.parallelTrack }),
    ...(merged.parallelQuit !== undefined &&
      JSON.stringify(merged.parallelQuit) !== JSON.stringify(saved.parallelQuit) && {
        parallelQuit: merged.parallelQuit,
      }),
    ...(merged.note !== undefined &&
      (merged.note?.trim() || null) !== (saved.note ?? null) && { note: merged.note }),
  };
  return Object.keys(next).length > 0 ? next : null;
}

/**
 * 병행 칸을 눌렀을 때 열 창. 출결이 시작된 병행은 바꾸거나 지우지 못하고 포기만 입력한다(ATT-21).
 * 그 전이거나 방금 고른(아직 저장하지 않은) 병행은 바꿀 수 있다.
 * 시작 판정은 BASE·ADV 모두 병행 부문 출결이 있거나 ADV 팀이 2곳 이상인지로 한다.
 */
export function parallelActionOf(
  entry: Pick<
    RosterEntryDto,
    'parallelTrack' | 'parallelQuit' | 'hasParallelAttendance' | 'groups'
  >,
  savedParallelTrack: RosterEntryDto['parallelTrack'],
): 'apply' | 'quit' {
  if (!entry.parallelTrack) return 'apply';
  if (entry.parallelQuit) return 'quit';
  const hasStarted =
    entry.hasParallelAttendance ||
    entry.groups.filter((group) => group.groupType === 'ADV').length >= 2;
  return savedParallelTrack === entry.parallelTrack && hasStarted ? 'quit' : 'apply';
}
