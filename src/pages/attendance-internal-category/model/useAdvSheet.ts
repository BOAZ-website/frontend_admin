import { useCallback, useEffect, useRef } from 'react';

import {
  type AdvDashboard,
  type AdvWeekSheet,
  fetchAdvDashboard,
  fetchAdvWeekSheet,
  saveAdvRecords,
} from '@/entities/attendance/api/advAttendanceApi';
import { fetchSeasonIdOfTerm } from '@/entities/cohort/api/seasonApi';
import { type LoadedState, useLoaded } from '@/shared/lib/useLoaded';

import { useSheetSave } from './useSheetSave';

const loadDashboard = async (baseTerm: string): Promise<AdvDashboard> =>
  fetchAdvDashboard(await fetchSeasonIdOfTerm(Number(baseTerm)));

const loadWeekSheet = (weekId: string): Promise<AdvWeekSheet> => fetchAdvWeekSheet(Number(weekId));

/** 반기 전체 주차의 ADV 출석부(ATT-41). baseTerm이 null이면 읽지 않는다. */
export function useAdvDashboard(baseTerm: number | null): LoadedState<AdvDashboard> {
  return useLoaded(baseTerm === null ? null : String(baseTerm), loadDashboard, true);
}

/**
 * 고른 주차의 ADV 출석부(ATT-41)와 저장(ATT-42). weekNo가 0이면 주차 출석부를 읽지 않는다.
 * 팀 목록(groups)이 바뀌면 팀원도 바뀌었을 수 있어 전체 주차와 함께 다시 읽는다.
 */
export function useAdvSheet(dashboard: LoadedState<AdvDashboard>, weekNo: number, groups: unknown) {
  const weekId = dashboard.data?.weeks.find((week) => week.week_no === weekNo)?.week_id;
  const week = useLoaded(weekId === undefined ? null : String(weekId), loadWeekSheet, true);
  const { reload: reloadDashboard } = dashboard;
  const { reload: reloadWeek } = week;
  const reload = useCallback(() => {
    reloadDashboard();
    reloadWeek();
  }, [reloadDashboard, reloadWeek]);
  const loadedGroupsRef = useRef(groups);
  useEffect(() => {
    if (loadedGroupsRef.current === groups) return;
    loadedGroupsRef.current = groups;
    reload();
  }, [groups, reload]);

  const isLoading = dashboard.isLoading || week.isLoading;
  const error = dashboard.error ?? week.error;
  const { isSaving, save } = useSheetSave(saveAdvRecords, isLoading, reload);
  return {
    weekSheet: week.data ?? undefined,
    error,
    isLoading,
    isSaving,
    /** 최신 값이 아닐 수 있어 저장을 막아야 하는 동안. 읽기에 실패하면 다시 불러올 때까지 막는다. */
    isLocked: isSaving || isLoading || error !== null,
    reload,
    save,
  };
}
