import { useLoaded } from '@/shared/lib/useLoaded';

import { fetchAttendanceMeta } from '../api/attendanceApi';
import type { AttendanceMetaResponse } from './dto';

export interface AttendanceMetaState {
  meta: AttendanceMetaResponse | null;
  error: Error | null;
  reload: () => void;
}

function loadAttendanceMeta(key: string) {
  const [, semester] = JSON.parse(key) as [string, string | null];
  return fetchAttendanceMeta({ semester: semester ?? undefined });
}

/**
 * 출결 화면 기준 데이터(반기·주차 상태와 날짜·기본 주차)를 API에서 읽는다.
 * semester를 생략하면 현재 반기 기준이다. 읽는 중에는 meta와 error가 모두 null이다(다시 읽을 때는 읽은 meta를 둔다).
 * loginKey는 로그인할 때마다 다른 값이고, null(로그인 전)이면 읽지 않는다.
 */
export function useAttendanceMeta(loginKey: string | null, semester?: string): AttendanceMetaState {
  const key = loginKey === null ? null : JSON.stringify([loginKey, semester ?? null]);
  const { data, error, isLoading, reload } = useLoaded(key, loadAttendanceMeta);
  return { meta: data, error: isLoading ? null : error, reload };
}
