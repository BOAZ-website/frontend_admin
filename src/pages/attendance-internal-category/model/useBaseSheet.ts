import { useEffect, useRef, useState } from 'react';

import {
  type BaseSheet,
  fetchBaseSheet,
  saveBaseRecords,
  type SaveBaseRecordsRequest,
} from '@/entities/attendance/api/baseAttendanceApi';
import { fetchSeasonIdOfTerm } from '@/entities/cohort/api/seasonApi';
import { type Track, TRACKS } from '@/entities/track/model/track';
import { alertApiError } from '@/shared/lib/alertApiError';
import { useLoaded } from '@/shared/lib/useLoaded';

import { baseSaveFailure } from './baseSheetView';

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
  const [isSaving, setIsSaving] = useState(false);
  // 저장한 뒤 다시 읽기가 끝나기를 기다리는 쪽. 성공하든 실패하든 끝나면 깨운다.
  const waitersRef = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (!isLoading) waitersRef.current.splice(0).forEach((resolve) => resolve());
  }, [isLoading]);

  /**
   * 실패하면 알리고, 성공하든 실패하든 출석부를 다시 읽는다. 옛 version으로 또 저장하지 않게 읽기가 끝날 때까지 잠근다.
   * onSaved는 잠금이 풀릴 때 함께 부른다(사유 창을 닫으면 누른 칸으로 포커스가 돌아간다).
   */
  const save = async (request: SaveBaseRecordsRequest, onSaved: () => void) => {
    if (isSaving) return;
    setIsSaving(true);
    let isSaved = false;
    try {
      const { results } = await saveBaseRecords(request);
      const failure = baseSaveFailure(results);
      if (failure) throw failure;
      isSaved = true;
    } catch (cause) {
      alertApiError(cause);
    }
    await new Promise<void>((resolve) => {
      waitersRef.current.push(resolve);
      reload();
    });
    setIsSaving(false);
    if (isSaved) onSaved();
  };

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
