/**
 * 그룹 API(ATT-24)와 팀 출결 API 응답을 화면이 쓰는 모양(StudyTeamInfo, Member)으로 바꾼다.
 * 백엔드 명세가 바뀌면 이 변환만 고치고 화면은 그대로 둔다.
 */
import type { SessionDto } from '@/entities/attendance/model/dto';
import { sessionKey } from '@/entities/attendance/model/lib';
import type {
  AttendanceState,
  AttendanceStatus,
  SessionRecord,
} from '@/entities/attendance/model/types';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type { RosterEntryDto } from '@/entities/cohort/model/dto';

import type { MemberDto, TeamAttendanceDto } from './dto';
import type { GroupSummaryDto } from './groupDto';
import type { Member, RosterStudy, StudyTeamInfo } from './types';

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

function toMember(member: MemberDto): Member {
  return {
    id: member.id,
    userId: member.userId,
    name: member.name,
    year: String(member.term),
    track: member.track,
    parallelTrack: member.parallelTrack,
  };
}

/** 팀 id → 팀원 대응표. */
export function membersOfTeams(teams: readonly TeamAttendanceDto[]): Record<string, Member[]> {
  return Object.fromEntries(teams.map((team) => [team.teamId, team.members.map(toMember)]));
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

/** 출결 기록 키. 멘멘 스터디는 "팀원id:멘멘" / "팀원id:친바", 그 외에는 팀원 id. */
function memberKeyOf(memberId: string, subType: string): string {
  return subType ? `${memberId}:${subType}` : memberId;
}

/** 팀 하나의 주차별 출결 응답을 화면의 출결 상태(sessionKey → 기록)로 바꾼다. */
function toAttendanceState(teamId: string, sessions: readonly SessionDto[]): AttendanceState {
  return Object.fromEntries(
    sessions.map((session) => {
      const statuses: Record<string, AttendanceStatus> = {};
      const memos: Record<string, string> = {};
      session.records.forEach((record) => {
        const key = memberKeyOf(record.memberId, record.subType);
        statuses[key] = record.status;
        if (record.memo) memos[key] = record.memo;
      });
      const record: SessionRecord = {
        statuses,
        memos,
        photo: session.photo ? (session.photo.name ?? session.photo.url) : null,
        photoUrl: session.photo?.url ?? null,
        photoName: session.photo?.name ?? null,
        photoSize: session.photo?.size ?? null,
        pdfUrl: session.pdf?.url ?? null,
        pdfName: session.pdf?.name ?? null,
        pdfSize: session.pdf?.size ?? null,
        submitted: session.submitted,
        submittedAt: session.submittedAt,
      };
      return [sessionKey(`w${session.weekNum}`, 'study', teamId), record];
    }),
  );
}

/** 팀 전체의 출결 상태. */
export function attendanceOfTeams(teams: readonly TeamAttendanceDto[]): AttendanceState {
  return Object.assign({}, ...teams.map((team) => toAttendanceState(team.teamId, team.sessions)));
}
