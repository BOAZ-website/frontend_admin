import { useCallback, useEffect, useState } from 'react';

import { fetchWithdrawnMembers } from '../api/memberApi';
import type { ClubMember } from './types';

/** 탈동 목록(MEM-06) 한 쪽. */
export interface WithdrawnMembersPage {
  members: ClubMember[];
  /** 받은 쪽 번호(1부터). */
  page: number;
  /** 한 쪽에 담는 사람 수. */
  size: number;
  /** 전체 쪽 수. 사람이 없으면 0이다. */
  totalPages: number;
}

export interface WithdrawnMembersState {
  /** 읽는 중이거나 읽지 않을 때(isEnabled가 false)는 null. 다시 읽는 동안에는 이전 쪽을 그대로 둔다. */
  data: WithdrawnMembersPage | null;
  error: Error | null;
  reload: () => void;
}

/** 탈동 명단을 보고 있을 때(isEnabled) 그 쪽(page, 1부터)을 읽는다. 수정 뒤에는 reload로 다시 읽는다. */
export function useWithdrawnMembers(page: number, isEnabled: boolean): WithdrawnMembersState {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<Omit<WithdrawnMembersState, 'reload'>>({
    data: null,
    error: null,
  });

  useEffect(() => {
    if (!isEnabled) return undefined;
    setState((current) => (current.error === null ? current : { ...current, error: null }));
    let isCancelled = false;
    fetchWithdrawnMembers(page)
      .then((result) => {
        if (!isCancelled) {
          setState({
            data: {
              members: result.members,
              page: result.currentPage,
              size: result.size,
              totalPages: result.totalPages,
            },
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (!isCancelled) {
          setState((current) => ({
            ...current,
            error: error instanceof Error ? error : new Error(String(error)),
          }));
        }
      });
    return () => {
      isCancelled = true;
    };
  }, [page, isEnabled, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { ...state, reload };
}
