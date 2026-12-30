import { useLoaded } from '@/shared/lib/useLoaded';

import { fetchTeams } from '../api/teamApi';
import { toStudyTeamInfo } from './adapters';
import type { StudyTeamInfo } from './types';

export interface CurrentTeamsState {
  /** 현재 반기의 ADV 팀. 읽는 중이거나 로그인 전이면 null. */
  teams: StudyTeamInfo[] | null;
  error: Error | null;
  /** 처음 응답을 받기 전이면 true. 다시 읽는 동안에는 false다. */
  isInitialLoading: boolean;
  reload: () => void;
}

const loadAdvTeams = () => fetchTeams('ADV').then(({ teams }) => teams.map(toStudyTeamInfo));

/**
 * 현재 반기의 ADV 팀을 API에서 읽는다. 로그인한 HOST의 담당 팀을 찾는 데 쓴다(스터디 입력 탭은 담당 그룹을 ATT-67로 직접 읽는다).
 * loginKey는 로그인할 때마다 다른 값이고, null(로그인 전)이면 읽지 않는다.
 */
export function useCurrentTeams(loginKey: string | null): CurrentTeamsState {
  const { data, error, isLoading, reload } = useLoaded(loginKey, loadAdvTeams);
  return {
    teams: data,
    // 다시 읽는 동안에는 오류를 지워 읽는 중으로 보이게 한다.
    error: isLoading ? null : error,
    isInitialLoading: isLoading && !data && !error,
    reload,
  };
}
