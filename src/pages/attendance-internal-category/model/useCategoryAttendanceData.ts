/**
 * BASE·ADV·스터디 출결 관리 화면 데이터. 화면을 열 때 API로 읽는다.
 *   · 이 구분의 팀(모든 반기) + 팀원 + 주차별 출결 기록
 *   · 병행 판정용 다른 구분의 팀과 팀원
 *   · 회원 목록, 반기별 주차(진행 상태·날짜)
 * 저장(출결 변경·팀원 관리·팀 생성·제출)은 API로 한 뒤 다시 읽는다. 출결 칸 변경은 화면에 먼저 반영하고 저장한다.
 */
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { saveWeekAttendance } from '@/entities/attendance/api/attendanceApi';
import type { AttendanceState, AttendanceStatus } from '@/entities/attendance/model/types';
import type { WeekInfo } from '@/entities/attendance/model/week';
import { fetchSeasonIdOfTerm, fetchSeasons } from '@/entities/cohort/api/seasonApi';
import { fetchSemesterWeeks } from '@/entities/cohort/api/semesterApi';
import type { SemesterDto } from '@/entities/cohort/model/dto';
import {
  addTeamMembers,
  createAdvTeam,
  createBaseTrack,
  deleteTeam,
  fetchTeamDetail,
  fetchTeams,
  removeTeamMember,
  updateTeam,
} from '@/entities/study-team/api/teamApi';
import { attendanceOfTeams, splitTeamList } from '@/entities/study-team/model/adapters';
import {
  applyAttendanceChange,
  type AttendanceChange,
  type CreateAdvTeamInput,
  type CreateBaseAttendanceInput,
} from '@/entities/study-team/model/db';
import {
  createStudyGroup,
  deleteGroup,
  fetchGroups,
  fetchSeasonPeriodId,
} from '@/entities/study-team/api/groupApi';
import type { CreateStudyGroupInput } from '@/entities/study-team/model/groupDto';
import type { TeamGroup, TeamListItemDto } from '@/entities/study-team/model/dto';
import type { Member, StudyTeamInfo } from '@/entities/study-team/model/types';
import { fetchUsers } from '@/entities/user/api/usersApi';
import type { UserProfile } from '@/entities/user/model/types';
import { ApiError, isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { formatApiError } from '@/shared/lib/formatApiError';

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

interface Source {
  own: TeamListItemDto[];
  base: TeamListItemDto[];
  others: TeamListItemDto[];
  users: UserProfile[];
  weekDates: Record<number, Record<number, string>>;
  weeksByCohort: Record<number, WeekInfo[]>;
  semesterByCohort: Record<number, SemesterDto>;
  /** 스터디 그룹 id → 목록(ATT-24)에서 읽은 version. 삭제(ATT-28)는 화면이 본 이 값으로 보낸다. */
  groupVersions: Record<string, number>;
}

export interface CategoryAttendanceData {
  status: 'loading' | 'ready' | 'error';
  error: Error | null;
  teams: StudyTeamInfo[];
  members: Record<string, Member[]>;
  attendance: AttendanceState;
  membershipBaseTeams: StudyTeamInfo[];
  membershipOtherTeams: StudyTeamInfo[];
  /** 병행 판정에 쓰는 모든 구분의 팀원(팀 id → 팀원). */
  allMembers: Record<string, Member[]>;
  users: UserProfile[];
  /** 기수(ADV는 ADV 기수) → 주차 번호 → 날짜 */
  weekDates: Record<number, Record<number, string>>;
  /** 기수(ADV는 ADV 기수) → 그 반기의 주차와 진행 상태 */
  weeksByCohort: Record<number, WeekInfo[]>;
  /** 기수(ADV는 ADV 기수) → 반기(지금 주차·기간 포함) */
  semesterByCohort: Record<number, SemesterDto>;
  changeAttendance: (change: AttendanceChange) => void;
  reloadAfterSubmit: () => void;
  /** 읽기에 실패했을 때 이 화면의 데이터만 다시 읽는다(다른 화면 데이터는 건드리지 않음). */
  retry: () => void;
  removeMember: (teamId: string, memberId: string) => Promise<void>;
  /** 팀 삭제. 성공하면 true, 실패하면 사유를 알리고 false. */
  removeTeam: (teamId: string) => Promise<boolean>;
  saveAdvSettings: (
    teamId: string,
    changes: TeamInfoChanges,
    add: readonly number[],
    remove: readonly string[],
  ) => Promise<boolean>;
  /** 스터디 생성(ATT-26). */
  createStudyTeam: (input: CreateStudyGroupInput) => Promise<CreateTeamResult>;
  createAdv: (input: CreateAdvTeamInput) => Promise<CreateTeamResult>;
  createBase: (input: CreateBaseAttendanceInput) => Promise<CreateTeamResult>;
}

const EMPTY: Source = {
  own: [],
  base: [],
  others: [],
  users: [],
  weekDates: {},
  weeksByCohort: {},
  semesterByCohort: {},
  groupVersions: {},
};

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * 반기별 주차(진행 상태·날짜)를 화면이 쓰는 키(활동 기수, ADV는 ADV 기수)로 모은다.
 * 출결 주차는 주차 API 값만 쓴다. 반기 관리의 1주차 시작일·휴강과는 따로 관리한다.
 */
async function loadSemesterWeeks(
  semesters: readonly SemesterDto[],
  group: TeamGroup,
): Promise<Pick<Source, 'weekDates' | 'weeksByCohort' | 'semesterByCohort'>> {
  const entries = await Promise.all(
    semesters.map(async (semester) => {
      const key = group === 'ADV' ? semester.advTerm : semester.cohort;
      if (key === null) return null;
      return { key, semester, weeks: await fetchSemesterWeeks(semester.semester) };
    }),
  );
  const loaded = entries.filter((entry) => entry !== null);
  return {
    semesterByCohort: Object.fromEntries(loaded.map(({ key, semester }) => [key, semester])),
    weekDates: Object.fromEntries(
      loaded.map(({ key, weeks }) => [
        key,
        Object.fromEntries(weeks.flatMap((week) => (week.date ? [[week.weekNum, week.date]] : []))),
      ]),
    ),
    weeksByCohort: Object.fromEntries(
      loaded.map(({ key, weeks }) => [
        key,
        weeks.map(({ weekNum, label, period, status }) => ({
          id: `w${weekNum}`,
          weekNum,
          label,
          period,
          status,
        })),
      ]),
    ),
  };
}

async function loadStudyGroups(
  semesters: readonly SemesterDto[],
): Promise<Pick<Source, 'own' | 'groupVersions'>> {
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
      const groups = await fetchGroups(season.id, 'STUDY');
      // 목록은 ATT-24만으로 그린다. 구성원은 스터디를 고를 때 출결표(ATT-48)로, 팀 설정 창은 ATT-25로 읽는다.
      return groups.map((detail): { team: TeamListItemDto; version: number } => ({
        version: detail.version,
        team: {
          id: String(detail.group_id),
          group: 'STUDY',
          cohort: semester.cohort,
          semester: semester.semester,
          track: detail.track ?? '',
          teamName: detail.name,
          studyName: detail.name,
          kind: detail.study_kind === 'MENMEN' ? 'MENTORING' : 'GENERAL',
          period: detail.period_type === 'SEMESTER' ? '학기' : '방학',
          leaderId: detail.leader ? detail.leader.member_id : null,
          leaderName: detail.leader
            ? displayNameOf(detail.leader.name, detail.leader.name_suffix)
            : null,
          schedule: '',
          description: '',
          createdAt: '',
          plannedSessions: detail.planned_sessions,
          members: [],
          weeks: [],
        },
      }));
    }),
  );
  const all = groupsBySeason.flat();
  return {
    own: all.map(({ team }) => team),
    groupVersions: Object.fromEntries(all.map(({ team, version }) => [team.id, version])),
  };
}

/**
 * @param semesters 반기 목록(반기 API). 주차 날짜와 생성 요청의 반기 표기를 찾는 데 쓴다.
 * @param onChanged 저장한 뒤 아직 API로 옮기지 않은 다른 화면 데이터도 다시 읽게 할 때 쓴다.
 */
export function useCategoryAttendanceData(
  category: InternalCategory,
  semesters: readonly SemesterDto[],
  onChanged?: () => void,
): CategoryAttendanceData {
  const group = GROUP_OF[category];
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    source: Source;
    status: CategoryAttendanceData['status'];
    error: Error | null;
  }>({
    source: EMPTY,
    status: 'loading',
    error: null,
  });
  // 출결 칸 변경은 저장 응답을 기다리지 않고 화면에 먼저 반영한다.
  const [attendance, setAttendance] = useState<AttendanceState>({});

  useEffect(() => {
    let isCancelled = false;
    const listAll = (target: TeamGroup, withSessions: boolean) =>
      fetchTeams(target, {
        semester: 'all',
        ...(withSessions ? { include: 'sessions' as const } : {}),
      });
    const otherGroups = (['STUDY', 'ADV'] as const).filter((item) => item !== group);
    Promise.all([
      group === 'STUDY'
        ? loadStudyGroups(semesters)
        : listAll(group, true).then(({ teams }) => ({ own: teams, groupVersions: {} })),
      group === 'BASE' ? null : listAll('BASE', false),
      Promise.all(otherGroups.map((item) => listAll(item, false))),
      fetchUsers(),
      loadSemesterWeeks(semesters, group),
    ])
      .then(([{ own, groupVersions }, base, others, users, semesterWeeks]) => {
        if (isCancelled) return;
        setState({
          source: {
            own,
            groupVersions,
            base: base ? base.teams : own,
            others: [...(group === 'BASE' ? [] : own), ...others.flatMap((list) => list.teams)],
            users,
            ...semesterWeeks,
          },
          status: 'ready',
          error: null,
        });
        setAttendance(attendanceOfTeams(own));
      })
      .catch((error: unknown) => {
        if (!isCancelled) setState((prev) => ({ ...prev, status: 'error', error: toError(error) }));
      });
    return () => {
      isCancelled = true;
    };
  }, [group, semesters, version]);

  const reload = useCallback(() => {
    setVersion((value) => value + 1);
    onChanged?.();
  }, [onChanged]);

  const retry = useCallback(() => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    setVersion((value) => value + 1);
  }, []);

  const { source } = state;
  const view = useMemo(() => {
    const own = splitTeamList(source.own);
    const base = splitTeamList(source.base);
    const others = splitTeamList(source.others);
    return {
      teams: own.teams,
      members: own.members,
      membershipBaseTeams: base.teams,
      membershipOtherTeams: others.teams,
      allMembers: { ...base.members, ...others.members, ...own.members },
    };
  }, [source]);

  const semesterLabelOf = useCallback(
    (cohort: number) => semesters.find((semester) => semester.cohort === cohort)?.semester,
    [semesters],
  );

  const changeAttendance = useCallback(
    (change: AttendanceChange) => {
      // 스터디 칸은 화면이 ATT-50으로 직접 저장한다.
      if (group === 'STUDY') return;
      const [memberId, subType = ''] = change.memberKey.split(':');
      const current =
        attendance[`w${change.weekNum}|study|${change.teamId}`]?.statuses[change.memberKey];
      const status: AttendanceStatus = change.status ?? current ?? 'unmarked';
      setAttendance((prev) => applyAttendanceChange(prev, change));
      saveWeekAttendance(group, change.teamId, change.weekNum, {
        records: [
          { memberId, subType: subType as '' | '멘멘' | '친바', status, memo: change.memo },
        ],
      })
        .then(() => onChanged?.())
        .catch((error: unknown) => {
          alertApiError(error);
          reload();
        });
    },
    [attendance, group, onChanged, reload],
  );

  const runCreate = useCallback(
    async (create: () => Promise<{ team: { id: string } }>): Promise<CreateTeamResult> => {
      try {
        const created = await create();
        reload();
        return { teamId: created.team.id };
      } catch (error) {
        return { error };
      }
    },
    [reload],
  );

  const leaderIdOf = (members: readonly UserProfile[], leaderName: string | null | undefined) =>
    leaderName ? members.find((user) => user.name === leaderName)?.id : undefined;

  return {
    status: state.status,
    error: state.error,
    ...view,
    attendance,
    users: source.users,
    weekDates: source.weekDates,
    weeksByCohort: source.weeksByCohort,
    semesterByCohort: source.semesterByCohort,
    changeAttendance,
    reloadAfterSubmit: reload,
    retry,
    removeMember: async (teamId, memberId) => {
      // 스터디 구성원은 스터디 설정 창에서 ATT-30으로 뺀다.
      if (group === 'STUDY') return;
      await removeTeamMember(group, teamId, memberId).then(reload).catch(alertApiError);
    },
    removeTeam: (teamId) =>
      (group === 'STUDY'
        ? deleteGroup(teamId, source.groupVersions[teamId])
        : deleteTeam(group, teamId)
      )
        .then(() => {
          reload();
          return true;
        })
        .catch((error: unknown) => {
          alertApiError(error);
          // 다른 사람이 먼저 바꿨으면(409) 지우지 않고 최신 목록을 다시 읽는다.
          if (isApiError(error, { status: 409 })) reload();
          return false;
        }),
    saveAdvSettings: async (teamId, changes, add, remove) => {
      let savedChange = false;
      try {
        const { team, members } = await fetchTeamDetail('ADV', teamId);
        const added = add.filter((userId) => !members.some((member) => member.userId === userId));
        if (added.length) {
          await addTeamMembers('ADV', teamId, added);
          savedChange = true;
        }
        const studyName = changes.studyName !== team.studyName ? changes.studyName : undefined;
        const leaderId = changes.leaderId !== team.leaderId ? changes.leaderId : undefined;
        if (studyName !== undefined || leaderId !== undefined) {
          await updateTeam('ADV', teamId, { studyName, leaderId });
          savedChange = true;
        }
        for (const memberId of remove) {
          if (!members.some((member) => member.id === memberId)) continue;
          await removeTeamMember('ADV', teamId, memberId);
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
        const created = await createStudyGroup(seasonId, {
          ...request,
          season_period_id: seasonPeriodId,
        });
        reload();
        return { teamId: String(created.id) };
      } catch (error) {
        return { error };
      }
    },
    createAdv: (input) =>
      runCreate(() =>
        createAdvTeam({
          term: input.cohort,
          track: input.track,
          teamName: input.teamName ?? undefined,
          memberIds: input.members.map((user) => user.id),
          leaderId: input.leaderId ?? leaderIdOf(input.members, input.leaderName),
          weekNums: input.weekNums ? [...input.weekNums] : undefined,
          weekDates: input.weekDates ? { ...input.weekDates } : undefined,
        }),
      ),
    createBase: (input) =>
      runCreate(() =>
        createBaseTrack({
          semester: semesterLabelOf(input.cohort),
          track: input.track,
          memberIds: input.members.map((user) => user.id),
          weekNums: input.weekNums ? [...input.weekNums] : undefined,
          weekDates: input.weekDates ? { ...input.weekDates } : undefined,
        }),
      ),
  };
}
