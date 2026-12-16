import { useCallback, useEffect, useState } from 'react';

import { fetchTeams } from '../api/teamApi';
import { toStudyTeamInfo } from './adapters';
import type { StudyTeamInfo } from './types';

export interface CurrentTeamsState {
  /** 현재 반기의 스터디·ADV 팀. 읽는 중이면 null. */
  teams: { study: StudyTeamInfo[]; adv: StudyTeamInfo[] } | null;
  error: Error | null;
  /** 처음 응답을 받기 전이면 true. 다시 읽는 동안에는 false다. */
  isInitialLoading: boolean;
  reload: () => void;
}

/** 현재 반기의 스터디·ADV 팀을 API에서 읽는다. 로그인한 HOST의 담당 팀을 찾는 데 쓴다. */
export function useCurrentTeams(): CurrentTeamsState {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<Omit<CurrentTeamsState, 'reload' | 'isInitialLoading'>>({
    teams: null,
    error: null,
  });
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  useEffect(() => {
    let isCancelled = false;
    // 로그인한 HOST의 담당 팀을 찾는 데 쓰므로 방학·학기 스터디를 모두 읽는다.
    Promise.all([fetchTeams('STUDY', { period: 'all' }), fetchTeams('ADV')])
      .then(([study, adv]) => {
        if (!isCancelled) {
          setState({
            teams: { study: study.teams.map(toStudyTeamInfo), adv: adv.teams.map(toStudyTeamInfo) },
            error: null,
          });
          setIsInitialLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!isCancelled) {
          setState({
            teams: null,
            error: error instanceof Error ? error : new Error(String(error)),
          });
          setIsInitialLoading(false);
        }
      });
    return () => {
      isCancelled = true;
    };
  }, [version]);

  const reload = useCallback(() => {
    // 실패 뒤 다시 읽는 동안에는 오류를 지워 읽는 중으로 보이게 한다.
    setState((prev) => ({ ...prev, error: null }));
    setVersion((value) => value + 1);
  }, []);
  return { ...state, isInitialLoading, reload };
}
