/**
 * BASE·ADV·스터디 출결 관리 화면 데이터. 화면을 열 때 API로 읽는다.
 * 이 구분의 팀(모든 반기)만 읽는다. 주차, 명단, 출결은 화면이 출석부에서 따로 읽고 저장한다(useBaseSheet, useAdvSheet, useStudySheet).
 * 저장(팀원 관리·팀 생성)은 API로 한 뒤 다시 읽는다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  fetchEnrollments,
  fetchSeasonIdOfTerm,
  fetchSeasons,
} from '@/entities/cohort/api/seasonApi';
import type { SemesterDto } from '@/entities/cohort/model/dto';
import { toStudyTeamInfo } from '@/entities/study-team/model/adapters';
import type { CreateAdvTeamInput } from '@/entities/study-team/model/db';
import {
  addGroupMember,
  assignGroupLeader,
  createGroup,
  deleteGroup,
  fetchGroupDetail,
  fetchGroups,
  fetchSeasonPeriodId,
  removeGroupMember,
  renameGroup,
} from '@/entities/study-team/api/groupApi';
import type { CreateStudyGroupInput } from '@/entities/study-team/model/groupDto';
import type { TeamGroup } from '@/entities/study-team/model/dto';
import type { StudyTeamInfo } from '@/entities/study-team/model/types';
import { ApiError, isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { formatApiError } from '@/shared/lib/formatApiError';

import { semestersByViewCohort } from './semestersByViewCohort';
import type {
  CreateTeamResult,
  InternalCategory,
  TeamInfoChanges,
} from '../ui/InternalCategoryAttendancePage';

const GROUP_OF: Record<InternalCategory, TeamGroup> = {
  SESSION: 'BASE',
  ADV: 'ADV',
  STUDY: 'STUDY',
};

/** 화면의 팀과, 바꾸는 요청에 보낼 version. */
type OwnTeam = StudyTeamInfo & { version: number };

interface CategoryAttendanceData {
  status: 'loading' | 'ready' | 'error';
  error: Error | null;
  teams: StudyTeamInfo[];
  /** 기수(ADV는 ADV 기수) → 반기(지금 주차·기간 포함) */
  semesterByCohort: Record<number, SemesterDto>;
  reload: () => void;
  /** 읽기에 실패했을 때 이 화면의 데이터만 다시 읽는다(다른 화면 데이터는 건드리지 않음). */
  retry: () => void;
  /** 팀 삭제. 성공하면 true, 실패하면 사유를 알리고 false. */
  removeTeam: (teamId: string) => Promise<boolean>;
  saveAdvSettings: (
    teamId: string,
    changes: TeamInfoChanges,
    add: readonly number[],
    remove: readonly number[],
  ) => Promise<boolean>;
  /** 스터디 생성(ATT-26). */
  createStudyTeam: (input: CreateStudyGroupInput) => Promise<CreateTeamResult>;
  createAdv: (input: CreateAdvTeamInput) => Promise<CreateTeamResult>;
}

const NO_TEAMS: OwnTeam[] = [];

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** 반기마다 그룹 목록(ATT-24)을 읽는다. 순서는 서버가 내려 준 그대로 둔다. */
async function loadGroups(
  semesters: readonly SemesterDto[],
  groupType: 'STUDY' | 'ADV_TEAM',
): Promise<OwnTeam[]> {
  const seasons = await fetchSeasons();
  const groupsBySeason = await Promise.all(
    semesters.map(async (semester) => {
      const season = seasons.find((item) => item.baseTerm === semester.cohort);
      // 프론트가 만드는 오류 코드는 HTTP_ERROR 등 세 개뿐이다(R10-3).
      if (!season)
        throw new ApiError(
          404,
          'HTTP_ERROR',
          `${semester.cohort}기 반기를 찾을 수 없습니다. 반기 관리에서 이 기수의 반기를 확인해 주세요.`,
        );
      const groups = await fetchGroups(season.id, groupType);
      const cohort = groupType === 'ADV_TEAM' ? (semester.advTerm ?? undefined) : semester.cohort;
      // 스터디 구성원은 스터디를 고를 때 출결표(ATT-48)로, 팀 설정 창은 ATT-25로 읽는다.
      return groups.map((item) => ({ ...toStudyTeamInfo(item, cohort), version: item.version }));
    }),
  );
  return groupsBySeason.flat();
}

/**
 * @param semesters 반기 목록(반기 API). 반기마다 팀을 읽고, 팀을 만들 반기를 찾는 데 쓴다.
 */
export function useCategoryAttendanceData(
  category: InternalCategory,
  semesters: readonly SemesterDto[],
): CategoryAttendanceData {
  const group = GROUP_OF[category];
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    own: OwnTeam[];
    status: CategoryAttendanceData['status'];
    error: Error | null;
  }>({
    own: NO_TEAMS,
    status: 'loading',
    error: null,
  });
  const semesterByCohort = useMemo(
    () => semestersByViewCohort(semesters, group),
    [semesters, group],
  );

  useEffect(() => {
    let isCancelled = false;
    const load =
      group === 'BASE'
        ? Promise.resolve(NO_TEAMS)
        : loadGroups(semesters, group === 'ADV' ? 'ADV_TEAM' : 'STUDY');
    load
      .then((own) => {
        if (!isCancelled) setState({ own, status: 'ready', error: null });
      })
      .catch((error: unknown) => {
        if (!isCancelled) setState((prev) => ({ ...prev, status: 'error', error: toError(error) }));
      });
    return () => {
      isCancelled = true;
    };
  }, [group, semesters, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  const retry = useCallback(() => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    setVersion((value) => value + 1);
  }, []);

  const { own } = state;

  return {
    status: state.status,
    error: state.error,
    teams: own,
    semesterByCohort,
    reload,
    retry,
    removeTeam: async (teamId) => {
      const team = own.find((item) => item.id === teamId);
      if (!team) return false;
      try {
        // 화면이 본 version을 보낸다. 다시 읽어 보내면 그사이 다른 사람이 바꾼 그룹도 지워진다.
        await deleteGroup(teamId, team.version);
        reload();
        return true;
      } catch (error) {
        alertApiError(error);
        // 다른 사람이 먼저 바꿨으면(409) 지우지 않고 최신 목록을 다시 읽는다.
        if (isApiError(error, { status: 409 })) reload();
        return false;
      }
    },
    saveAdvSettings: async (teamId, changes, add, remove) => {
      const team = own.find((item) => item.id === teamId);
      if (!team) return false;
      let savedChange = false;
      try {
        const detail = await fetchGroupDetail(teamId);
        let members = detail.members;
        // 화면이 본 version부터 보내고, 앞 응답의 version으로 다음 요청을 보낸다.
        let version = team.version;
        const added = add.filter((userId) => !members.some((item) => item.member_id === userId));
        if (added.length > 0) {
          const roster = await fetchEnrollments(detail.season_id);
          const enrollmentIds = added.flatMap(
            (userId) => roster.find((entry) => entry.userId === userId)?.enrollmentId ?? [],
          );
          // 명단에 없는 회원이 있으면 일부만 저장되지 않게 요청을 보내지 않는다.
          if (enrollmentIds.length < added.length)
            throw new ApiError(
              404,
              'HTTP_ERROR',
              '이 반기 명단에 없는 회원이 있어 저장하지 않았습니다. 반기 관리에서 명단에 먼저 추가해 주세요.',
            );
          for (const enrollmentId of enrollmentIds) {
            ({ members, version } = await addGroupMember(teamId, enrollmentId, version));
            savedChange = true;
          }
        }
        if (changes.teamName !== undefined && changes.teamName !== detail.name) {
          ({ version } = await renameGroup(teamId, changes.teamName, version));
          savedChange = true;
        }
        const leader = members.find((item) => item.member_id === changes.leaderId);
        if (leader && leader.member_id !== detail.leader?.member_id) {
          ({ version } = await assignGroupLeader(teamId, leader.enrollment_id, version));
          savedChange = true;
        }
        for (const enrollmentId of remove) {
          if (!members.some((item) => item.enrollment_id === enrollmentId)) continue;
          ({ version } = await removeGroupMember(teamId, enrollmentId, version));
          savedChange = true;
        }
        return true;
      } catch (error) {
        if (savedChange)
          window.alert(
            `일부 팀 설정이 저장되었습니다. 남은 변경을 다시 시도해 주세요.\n\n${formatApiError(error)}`,
          );
        else alertApiError(error);
        return false;
      } finally {
        reload();
      }
    },
    createStudyTeam: async ({ baseTerm, periodType, request }) => {
      try {
        const seasonId = await fetchSeasonIdOfTerm(baseTerm);
        const seasonPeriodId = await fetchSeasonPeriodId(seasonId, periodType);
        if (seasonPeriodId === null)
          return {
            error:
              '이 반기에 학기·방학 기간이 없어 스터디를 만들 수 없습니다. 반기 관리에서 기간을 먼저 확인해 주세요.',
          };
        const created = await createGroup(seasonId, {
          ...request,
          season_period_id: seasonPeriodId,
        });
        reload();
        return { teamId: String(created.id) };
      } catch (error) {
        return { error };
      }
    },
    createAdv: async ({ cohort, track, teamName, leaderId, members }) => {
      try {
        // ADV 기수는 반기끼리 겹칠 수 있어, 기수로 다시 찾지 않고 화면이 보는 반기에 만든다.
        const semester: SemesterDto | undefined = semesterByCohort[cohort];
        if (!semester)
          return {
            error: `${cohort}기가 ADV인 반기를 찾을 수 없습니다. 반기 관리에서 이 기수의 반기를 확인해 주세요.`,
          };
        const seasonId = await fetchSeasonIdOfTerm(semester.cohort);
        const roster = await fetchEnrollments(seasonId);
        const enrollmentIds = new Map(roster.map((entry) => [entry.userId, entry.enrollmentId]));
        const missing = members.filter((user) => !enrollmentIds.has(user.id));
        if (missing.length > 0)
          return {
            error: `${missing.map((user) => user.name).join(', ')}님이 이 반기 명단에 없어 팀을 만들지 않았습니다. 반기 관리에서 명단에 먼저 추가해 주세요.`,
          };
        const leaderEnrollmentId = enrollmentIds.get(leaderId ?? 0);
        if (!teamName || leaderEnrollmentId === undefined)
          return { error: '팀 이름과 팀장을 정해 주세요.' };
        const created = await createGroup(seasonId, {
          group_type: 'ADV_TEAM',
          track,
          name: teamName,
          leader_enrollment_id: leaderEnrollmentId,
          member_enrollment_ids: members.flatMap((user) => enrollmentIds.get(user.id) ?? []),
        });
        reload();
        return { teamId: String(created.id) };
      } catch (error) {
        return { error };
      }
    },
  };
}
