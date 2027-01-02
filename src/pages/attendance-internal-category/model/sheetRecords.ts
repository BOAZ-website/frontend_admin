/** 출석부(BASE ATT-37·38, ADV ATT-41·42·85·86)의 상태 이름, 주차, 칸 저장을 화면 모양과 잇는 공용 함수. */
import type { AdvRecordResult, AdvStatus } from '@/entities/attendance/api/advAttendanceApi';
import type { BaseRecordResult } from '@/entities/attendance/api/baseAttendanceApi';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import type { WeekInfo } from '@/entities/attendance/model/week';
import type { PeriodTypeValue } from '@/entities/cohort/model/seasonDto';
import { ApiError } from '@/shared/api/apiError';

/** 출석부의 상태를 화면 상태로. EXCUSED_ABSENCE가 '결석', APPROVED_ABSENCE가 '인정결석'이다. REMOTE는 ADV에만 있다. */
export const SCREEN_STATUS_OF: Record<AdvStatus, AttendanceStatus> = {
  PRESENT: 'present',
  LATE: 'late',
  EARLY_LEAVE: 'earlyLeave',
  EXCUSED_ABSENCE: 'absent',
  APPROVED_ABSENCE: 'excusedAbsent',
  REMOTE: 'remote',
  UNEXCUSED_LATE: 'unexcusedLate',
  UNEXCUSED_ABSENCE: 'unexcusedAbsent',
};

/** 출석부의 주차를 주차 탭과 표가 쓰는 모양으로. 번호는 점수 집계 화면과 같은 반기 공통 주차다. */
export function toWeekInfo(
  week: { week_no: number; period_type: PeriodTypeValue; is_closed: boolean; is_void: boolean },
  isOpen: boolean,
): WeekInfo {
  return {
    id: `w${week.week_no}`,
    weekNum: week.week_no,
    label: `${week.week_no}주차`,
    period: week.period_type === 'VACATION' ? '방학' : '학기',
    status: week.is_closed ? 'CLOSED' : isOpen ? 'OPEN' : 'UPCOMING',
    isVoid: week.is_void,
  };
}

/** 고른 상태를 저장할 칸으로 바꾼다. 바뀌는 것이 없거나 서버가 받지 않는 상태면 null이다. */
export function changedCell<Status extends AdvStatus>(
  allowed: readonly Status[],
  enrollmentId: number,
  record: { record_id: number; version: number; status: Status } | null,
  status: AttendanceStatus,
  reason?: string,
) {
  // 미정은 기록 지움(null)이다. 받지 않는 상태를 기록 지움으로 보내지 않게 따로 막는다.
  const next =
    status === 'unmarked' ? null : allowed.find((item) => SCREEN_STATUS_OF[item] === status);
  if (next === undefined || next === (record?.status ?? null)) return null;
  return {
    enrollment_id: enrollmentId,
    status: next,
    record_id: record?.record_id ?? null,
    version: record?.version ?? null,
    ...(reason ? { reason } : {}),
  };
}

/** 200 응답 안의 칸별 실패를 오류로 바꾼다. 실패한 칸이 없으면 null이다. */
export function saveFailureOf(
  results: readonly Pick<BaseRecordResult | AdvRecordResult, 'result' | 'error_code'>[],
): ApiError | null {
  const failure = results.find(({ result }) => result === 'CONFLICT' || result === 'INVALID');
  if (!failure) return null;
  // HTTP 상태가 없는 실패라 0으로 둔다. 알림창에는 오류 코드만 보인다(스터디 출결 저장과 같다).
  return failure.result === 'CONFLICT'
    ? new ApiError(
        0,
        failure.error_code ?? 'OPTIMISTIC_LOCK_CONFLICT',
        '다른 운영진이 먼저 출결을 변경했습니다. 최신 출결을 다시 불러옵니다.',
      )
    : new ApiError(0, failure.error_code ?? 'INVALID_INPUT_VALUE', '출결을 저장하지 못했습니다.');
}
