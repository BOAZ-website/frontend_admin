import { useCallback, useEffect, useState } from 'react';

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
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (groupId === null) return;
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
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, groups, revision]);

  const sheet = groupId === null ? undefined : sheets.get(groupId);
  const error =
    failure?.groupId === groupId && failure.revision === revision ? failure.error : undefined;
  return { sheet, error, isLoading: groupId !== null && !sheet && !error, reload };
}
