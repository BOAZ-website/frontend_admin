/**
 * 그룹 API(ATT-24)와 반기 명단(ATT-18) 응답을 화면이 쓰는 모양(StudyTeamInfo, RosterStudy)으로 바꾼다.
 * 백엔드 명세가 바뀌면 이 변환만 고치고 화면은 그대로 둔다.
 */
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type { RosterEntryDto } from '@/entities/cohort/model/dto';

import type { GroupSummaryDto } from './groupDto';
import type { RosterStudy, StudyTeamInfo } from './types';

/** 그룹 목록 한 줄(ATT-24)을 화면의 팀으로 바꾼다. cohort는 화면이 이 그룹을 보는 기수(ADV는 ADV 기수)다. */
export function toStudyTeamInfo(
  group: Pick<GroupSummaryDto, 'group_id' | 'name'> & Partial<GroupSummaryDto>,
  cohort: number | undefined,
): StudyTeamInfo {
  return {
    id: String(group.group_id),
    ...(group.leader ? { leaderId: group.leader.member_id } : {}),
    teamName: group.name,
    studyName: group.name,
    leaderName: group.leader ? displayNameOf(group.leader.name, group.leader.name_suffix) : '',
    category: group.track ?? '',
    studyType: group.period_type === 'SEMESTER' ? '학기 스터디' : '방학 스터디',
    studyKind: group.study_kind === 'MENMEN' ? 'MENTORING' : 'GENERAL',
    track: group.track ?? '',
    plannedSessions: group.planned_sessions,
    cohort,
  };
}

/** 반기 명단(ATT-18)의 소속 그룹에서 그 반기의 스터디를 모은다. */
export function studiesOfRoster(roster: readonly RosterEntryDto[]): RosterStudy[] {
  const studies = new Map(
    roster
      .flatMap((entry) => entry.groups)
      .filter((group) => group.groupType === 'STUDY')
      .map((group): [string, RosterStudy] => [
        group.groupId,
        {
          id: group.groupId,
          teamName: group.name,
          studyName: group.name,
          studyKind: group.studyKind === 'MENMEN' ? 'MENTORING' : 'GENERAL',
        },
      ]),
  );
  return [...studies.values()];
}
