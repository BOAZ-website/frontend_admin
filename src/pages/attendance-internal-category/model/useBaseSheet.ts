import {
  type BaseSheet,
  fetchBaseSheet,
  saveBaseRecords,
} from '@/entities/attendance/api/baseAttendanceApi';
import { fetchSeasonIdOfTerm } from '@/entities/cohort/api/seasonApi';
import { type Track, TRACKS } from '@/entities/track/model/track';
import { useLoaded } from '@/shared/lib/useLoaded';

import { useSheetSave } from './useSheetSave';

async function loadBaseSheet(key: string): Promise<BaseSheet> {
  const [baseTerm, trackKey] = key.split('|');
  const track = TRACKS.find((item) => item === trackKey);
  if (!track) throw new Error(`알 수 없는 부문입니다: ${trackKey}`);
  return fetchBaseSheet(track, { season_id: await fetchSeasonIdOfTerm(Number(baseTerm)) });
}

/** BASE 출석부 조회(ATT-37)와 저장(ATT-38). track이 null이면 읽지 않는다. */
export function useBaseSheet(baseTerm: number, track: Track | null) {
  const {
    data: sheet,
    error,
    isLoading,
    reload,
  } = useLoaded(track && `${baseTerm}|${track}`, loadBaseSheet, true);
  const { isSaving, save } = useSheetSave(saveBaseRecords, isLoading, reload);

  return {
    sheet: sheet ?? undefined,
    error,
    isLoading,
    isSaving,
    /** 최신 값이 아닐 수 있어 저장을 막아야 하는 동안. 읽기에 실패하면 다시 불러올 때까지 막는다. */
    isLocked: isSaving || isLoading || error !== null,
    reload,
    save,
  };
}
