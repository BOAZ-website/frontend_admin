import { useCallback, useEffect, useRef } from 'react';

import {
  type AdvDashboard,
  type AdvWeekSheet,
  type AdvTrackSheet,
  fetchAdvDashboard,
  fetchAdvTrackSheet,
  fetchAdvWeekSheet,
  saveAdvRecords,
  saveAdvTrackRecords,
} from '@/entities/attendance/api/advAttendanceApi';
import { fetchSeasonIdOfTerm } from '@/entities/cohort/api/seasonApi';
import { type Track, TRACKS } from '@/entities/track/model/track';
import { type LoadedState, useLoaded } from '@/shared/lib/useLoaded';

import { useSheetSave } from './useSheetSave';

const loadDashboard = async (baseTerm: string): Promise<AdvDashboard> =>
  fetchAdvDashboard(await fetchSeasonIdOfTerm(Number(baseTerm)));

const loadWeekSheet = (weekId: string): Promise<AdvWeekSheet> => fetchAdvWeekSheet(Number(weekId));

/** 반기 전체 주차의 ADV 출석부(ATT-41). baseTerm이 null이면 읽지 않는다. */
export function useAdvDashboard(baseTerm: number | null): LoadedState<AdvDashboard> {
  return useLoaded(baseTerm === null ? null : String(baseTerm), loadDashboard, true);
}

async function loadTrackSheet(key: string): Promise<AdvTrackSheet> {
  const [baseTerm, trackKey] = key.split('|');
  const track = TRACKS.find((item) => item === trackKey);
  if (!track) throw new Error(`알 수 없는 부문입니다: ${trackKey}`);
  return fetchAdvTrackSheet(track, await fetchSeasonIdOfTerm(Number(baseTerm)));
}

/** 팀 목록(groups)이 바뀌면 팀원도 바뀌었을 수 있어 출석부를 다시 읽는다. */
function useReloadOnGroups(groups: unknown, reload: () => void) {
  const loadedGroupsRef = useRef(groups);
  useEffect(() => {
    if (loadedGroupsRef.current === groups) return;
    loadedGroupsRef.current = groups;
    reload();
  }, [groups, reload]);
}

/**
 * 고른 주차의 ADV 출석부(ATT-41)와 저장(ATT-42). weekNo가 0이면 주차 출석부를 읽지 않는다.
 * 팀 목록(groups)이 바뀌면 전체 주차와 함께 다시 읽는다.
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
  useReloadOnGroups(groups, reload);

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

/**
 * 부문 하나의 ADV 출석부(ATT-85)와 저장(ATT-86). track이 없으면 읽지 않는다.
 * 저장하면 팀 화면과 총점수 집계도 바뀌므로 전체 주차 출석부를 함께 다시 읽는다.
 */
export function useAdvTrackSheet(
  dashboard: LoadedState<AdvDashboard>,
  baseTerm: number | null,
  track: Track | undefined,
  groups: unknown,
) {
  const sheet = useLoaded(
    baseTerm === null || !track ? null : `${baseTerm}|${track}`,
    loadTrackSheet,
    true,
  );
  const { reload: reloadDashboard } = dashboard;
  const { reload: reloadSheet } = sheet;
  // 전체 주차 출석부는 팀 목록이 바뀔 때 useAdvSheet가 다시 읽는다.
  useReloadOnGroups(groups, reloadSheet);
  const reload = useCallback(() => {
    reloadDashboard();
    reloadSheet();
  }, [reloadDashboard, reloadSheet]);

  const isLoading = dashboard.isLoading || sheet.isLoading;
  const error = sheet.error ?? dashboard.error;
  const { isSaving, save } = useSheetSave(saveAdvTrackRecords, isLoading, reload);
  return {
    trackSheet: sheet.data ?? undefined,
    error,
    isLoading,
    isSaving,
    isLocked: isSaving || isLoading || error !== null,
    reload,
    save,
  };
}
