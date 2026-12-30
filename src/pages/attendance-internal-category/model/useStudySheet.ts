import { useCallback, useEffect, useRef, useState } from 'react';

import {
  fetchStudyRounds,
  fetchStudySheet,
  type StudyRoundList,
  type StudySheet,
} from '@/entities/attendance/api/studyAttendanceApi';

/** 출결표(ATT-48)와 회차 목록(ATT-49). 승인 뒤 둘이 어긋나지 않게 함께 불러온다. */
export type LoadedStudySheet = StudySheet & { roundList: StudyRoundList };

export function useStudySheet(groupId: number | null, groups: unknown) {
  const [revision, setRevision] = useState(0);
  const [sheets, setSheets] = useState<ReadonlyMap<number, LoadedStudySheet>>(new Map());
  const [failure, setFailure] = useState<{
    groupId: number;
    revision: number;
    error: string;
  } | null>(null);
  // reload()를 기다리는 쪽. 다시 읽기가 성공하든 실패하든 끝나면 모두 깨운다.
  const waitersRef = useRef<(() => void)[]>([]);
  const reload = useCallback(
    () =>
      new Promise<void>((resolve) => {
        waitersRef.current.push(resolve);
        setRevision((value) => value + 1);
      }),
    [],
  );

  useEffect(() => {
    // 읽던 중 스터디를 옮기면 이 요청은 버리고, 다음 요청이 끝날 때 깨운다.
    const wake = () => waitersRef.current.splice(0).forEach((resolve) => resolve());
    if (groupId === null) {
      wake();
      return;
    }
    let cancelled = false;
    Promise.all([fetchStudySheet(groupId), fetchStudyRounds(groupId)])
      .then(([loaded, roundList]) => {
        const sheet: LoadedStudySheet = { ...loaded, roundList };
        if (!cancelled) {
          setSheets((previous) => new Map(previous).set(groupId, sheet));
          setFailure((previous) => (previous?.groupId === groupId ? null : previous));
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setFailure({
            groupId,
            revision,
            error: error instanceof Error ? error.message : '스터디 출결표를 불러오지 못했습니다.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) wake();
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, groups, revision]);

  const sheet = groupId === null ? undefined : sheets.get(groupId);
  const error =
    failure?.groupId === groupId && failure.revision === revision ? failure.error : undefined;
  // 마지막 읽기가 실패했으면 보이는 표가 옛 값일 수 있다. 다시 읽는 동안에도 성공할 때까지 유지한다.
  const isReloadFailed = failure !== null && failure.groupId === groupId;
  return { sheet, error, isReloadFailed, isLoading: groupId !== null && !sheet && !error, reload };
}
