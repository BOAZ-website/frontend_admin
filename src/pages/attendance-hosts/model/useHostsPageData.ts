/**
 * 그룹 계정 관리 화면 데이터. 화면을 열 때 진행 중인 그룹의 팀장 계정·현재 반기의 ADV/스터디 팀·회원을 API로 읽고,
 * 계정 발급·비밀번호 초기화도 API로 한 뒤 다시 읽는다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';

import { changeAdminPassword, fetchMyAccount } from '@/entities/admin-account/api/adminAccountApi';
import type { MyAccount } from '@/entities/admin-account/model/types';
import { fetchGroupLeaderAccounts, issueHostAccount } from '@/entities/host-account/api/hostApi';
import type { GroupLeaderAccount, HostIssueInput } from '@/entities/host-account/model/types';
import { fetchEnrollments, fetchSeasonIdOfTerm } from '@/entities/cohort/api/seasonApi';
import type { RosterEntryDto } from '@/entities/cohort/model/dto';
import { fetchTeams } from '@/entities/study-team/api/teamApi';
import { splitTeamList, studiesOfRoster } from '@/entities/study-team/model/adapters';
import type { TeamListItemDto } from '@/entities/study-team/model/dto';
import type { RosterStudy, StudyTeamInfo } from '@/entities/study-team/model/types';
import { fetchUsers } from '@/entities/user/api/usersApi';
import type { UserProfile } from '@/entities/user/model/types';
import { ApiError } from '@/shared/api/apiError';

interface HostsPageSource {
  /** 로그인한 계정. 비밀번호 재설정 버튼을 권한으로 막는 데 쓴다. 읽지 못하면 null(서버가 판정). */
  me: MyAccount | null;
  leaders: GroupLeaderAccount[];
  advTeams: TeamListItemDto[];
  /** 현재 반기의 BASE 기수. 명단을 다시 읽을 때 쓴다. */
  baseTerm: number | null;
  /** 현재 반기 명단(ATT-18). 스터디 이름과 유형, 스터디장 이름을 여기서 읽는다. */
  roster: RosterEntryDto[];
  /** 명단만 읽지 못했으면 그 오류. 명단이 필요 없는 ADV 쪽은 그대로 보인다. */
  rosterError: unknown;
  users: UserProfile[];
}

export interface HostsPageData {
  status: 'loading' | 'ready' | 'error';
  error: Error | null;
  /** 읽기에 실패했을 때 이 화면의 데이터만 다시 읽는다(다른 화면 데이터는 건드리지 않음). */
  retry: () => void;
  /** 로그인한 계정. 읽지 못했으면 null. */
  me: MyAccount | null;
  /** 진행 중인 그룹마다 현재 팀장과 그 계정(표의 행). */
  leaders: GroupLeaderAccount[];
  advTeams: StudyTeamInfo[];
  studyTeams: (RosterStudy & { leaderName: string })[];
  /** 명단을 읽지 못해 스터디 이름·유형을 알 수 없으면 그 오류. 없으면 null. */
  rosterError: unknown;
  users: UserProfile[];
  /** 계정이 없는 팀장에게 HOST 계정을 발급한다. */
  issueAccount: (input: HostIssueInput) => Promise<void>;
  /** 계정 비밀번호를 운영지원팀이 정한 값으로 초기화한다. */
  resetPassword: (accountId: number, password: string) => Promise<void>;
}

const EMPTY_SOURCE: HostsPageSource = {
  me: null,
  leaders: [],
  advTeams: [],
  baseTerm: null,
  roster: [],
  rosterError: null,
  users: [],
};

const fetchRoster = (baseTerm: number): Promise<RosterEntryDto[]> =>
  fetchSeasonIdOfTerm(baseTerm).then(fetchEnrollments);

/** @param onChanged 발급·초기화가 끝난 뒤 다른 화면 데이터도 다시 읽게 할 때 쓴다. */
export function useHostsPageData(onChanged?: () => void): HostsPageData {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    source: HostsPageSource;
    status: HostsPageData['status'];
    error: Error | null;
  }>({
    source: EMPTY_SOURCE,
    status: 'loading',
    error: null,
  });

  useEffect(() => {
    let isCancelled = false;
    Promise.all([
      fetchGroupLeaderAccounts(),
      // 팀 목록 응답의 반기(현재 반기)로 그 반기 명단을 읽는다.
      fetchTeams('ADV').then(async ({ semester, teams }) => ({
        teams,
        baseTerm: semester.cohort,
        ...(await fetchRoster(semester.cohort).then(
          (roster) => ({ roster, rosterError: null }),
          (rosterError: unknown) => ({ roster: [], rosterError }),
        )),
      })),
      fetchUsers(),
      // 내 권한은 버튼을 미리 막는 데만 쓴다. 못 읽어도 화면은 열고 재설정 가능 여부는 서버가 판정한다.
      fetchMyAccount().catch(() => null),
    ])
      .then(([leaders, { teams, baseTerm, roster, rosterError }, users, me]) => {
        if (!isCancelled) {
          setState({
            source: { me, leaders, advTeams: teams, baseTerm, roster, rosterError, users },
            status: 'ready',
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (!isCancelled) {
          setState((prev) => ({
            ...prev,
            status: 'error',
            error: error instanceof Error ? error : new Error(String(error)),
          }));
        }
      });
    return () => {
      isCancelled = true;
    };
  }, [version]);

  const reload = useCallback(() => {
    setVersion((value) => value + 1);
    onChanged?.();
  }, [onChanged]);

  const retry = useCallback(() => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    setVersion((value) => value + 1);
  }, []);

  const { source } = state;
  const view = useMemo(
    () => ({
      advTeams: splitTeamList(source.advTeams).teams,
      studyTeams: studiesOfRoster(source.roster).map((study) => {
        const leader = source.leaders.find(({ teamId }) => teamId === study.id);
        const entry = source.roster.find(({ userId }) => userId === leader?.leaderUserId);
        return { ...study, leaderName: entry?.name ?? '' };
      }),
    }),
    [source],
  );

  const issueAccount = useCallback(
    async ({ teamId, username, password }: HostIssueInput) => {
      const leader = source.leaders.find((row) => row.teamId === teamId);
      // 명단을 읽지 못했어도 ADV 팀장에게는 발급할 수 있으므로, 이때만 명단을 다시 읽는다.
      const roster =
        source.rosterError && source.baseTerm !== null
          ? await fetchRoster(source.baseTerm)
          : source.roster;
      const enrollmentId = roster.find(
        ({ userId }) => userId === leader?.leaderUserId,
      )?.enrollmentId;
      if (enrollmentId === undefined) {
        throw new ApiError(
          404,
          'HTTP_ERROR',
          '반기 명단에서 팀장을 찾을 수 없습니다. 반기 관리에서 명단을 확인해 주세요.',
        );
      }
      await issueHostAccount(teamId, { enrollment_id: enrollmentId, username, password });
      reload();
    },
    [reload, source],
  );

  const resetPassword = useCallback(
    async (accountId: number, password: string) => {
      await changeAdminPassword(accountId, { new_password: password });
      reload();
    },
    [reload],
  );

  return {
    status: state.status,
    error: state.error,
    retry,
    me: source.me,
    leaders: source.leaders,
    users: source.users,
    rosterError: source.rosterError,
    ...view,
    issueAccount,
    resetPassword,
  };
}
