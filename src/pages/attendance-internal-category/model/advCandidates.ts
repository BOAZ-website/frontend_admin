import type { RosterEntryDto } from '@/entities/cohort/model/dto';
import type { UserProfile } from '@/entities/user/model/types';

/** ADV 팀원 후보: 반기 명단에 ADV로 등록된 회원. 서버도 그 밖의 회원은 400으로 거절한다. */
export function advMemberCandidates(roster: readonly RosterEntryDto[]): UserProfile[] {
  return roster
    .filter((entry) => entry.kind === 'ADV')
    .map(({ userId, name, term, track }) => ({ id: userId, name, term, track }));
}
