import type { AttendanceEvent } from './types';

/**
 * 행사가 그 반기(반기의 BASE 기수) 소속인지. 행사는 한 반기에만 속한다.
 * 한 반기에는 BASE 기수와 그 앞 기수(ADV)가 함께 활동하므로, 대상 기수 중 가장 최근 기수가 소속 반기의 기수다.
 * 대상 기수에 그 기수가 있는지만 보면 [26, 27] 행사가 26-1과 26-2에 모두 들어간다.
 */
export function isEventInSemester(
  event: Pick<AttendanceEvent, 'targetTerms'>,
  cohort: number,
): boolean {
  return Math.max(...event.targetTerms) === cohort;
}
