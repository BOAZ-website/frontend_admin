import type {
  BaseRecordResult,
  BaseSheet,
  BaseStatus,
  SaveBaseRecordsRequest,
} from '@/entities/attendance/api/baseAttendanceApi';
import { sessionKey } from '@/entities/attendance/model/lib';
import type { AttendanceState, AttendanceStatus } from '@/entities/attendance/model/types';
import { defaultWeekNum, type WeekInfo } from '@/entities/attendance/model/week';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { ApiError } from '@/shared/api/apiError';

import type { InternalAttendee, TeamMeta } from '../ui/InternalCategoryAttendancePage';

/** 출석부(ATT-37)의 상태를 화면 상태로. EXCUSED_ABSENCE가 '결석', APPROVED_ABSENCE가 '인정결석'이다. */
const SCREEN_STATUS_OF: Record<BaseStatus, AttendanceStatus> = {
  PRESENT: 'present',
  LATE: 'late',
  EARLY_LEAVE: 'earlyLeave',
  EXCUSED_ABSENCE: 'absent',
  APPROVED_ABSENCE: 'excusedAbsent',
  UNEXCUSED_LATE: 'unexcusedLate',
  UNEXCUSED_ABSENCE: 'unexcusedAbsent',
};

/** 출석부의 주차를 주차 탭과 표가 쓰는 모양으로. 번호는 점수 집계 화면과 같은 반기 공통 주차다. */
export function baseSheetWeeks(sheet: BaseSheet): WeekInfo[] {
  return sheet.weeks.map((week) => ({
    id: `w${week.week_no}`,
    weekNum: week.week_no,
    label: `${week.week_no}주차`,
    period: week.period_type === 'VACATION' ? '방학' : '학기',
    status: week.is_closed ? 'CLOSED' : week.is_current ? 'OPEN' : 'UPCOMING',
    isVoid: week.is_void,
  }));
}

/**
 * 기간을 고르지 않았을 때 여는 기간: 진행 중인 주차의 기간. 없으면(기간 사이, 종료된 반기) 마지막으로 끝난 주차를 따른다.
 * 주차를 아직 읽지 못했으면 null이다.
 */
export function defaultBasePeriod(weeks: readonly WeekInfo[]): 'VACATION' | 'SEMESTER' | null {
  const current = weeks.find((week) => week.weekNum === defaultWeekNum(weeks));
  return current ? (current.period === '방학' ? 'VACATION' : 'SEMESTER') : null;
}

/**
 * 저장해 둔 주차를 고를 수 있는 주차로 바꾼다. 휴강 주차면 휴강이 아닌 가장 가까운 주차(거리가 같으면 앞 주차)다.
 * 목록에 없는 주차이거나 고를 주차가 없으면 전체 주차(0)다.
 */
export function selectableBaseWeek(weeks: readonly WeekInfo[], weekNum: number): number {
  if (!weeks.some((week) => week.weekNum === weekNum)) return 0;
  const [nearest] = weeks
    .filter((week) => !week.isVoid)
    .map((week) => week.weekNum)
    .sort((a, b) => Math.abs(a - weekNum) - Math.abs(b - weekNum) || a - b);
  return nearest ?? 0;
}

/** 주차 번호 → 진행일. 날짜가 없는 주차(휴강 등)는 넣지 않는다. */
export function baseSheetDates(sheet: BaseSheet): Record<number, string> {
  return Object.fromEntries(
    sheet.weeks.flatMap((week) =>
      week.session.held_on ? [[week.week_no, week.session.held_on]] : [],
    ),
  );
}

export function baseSheetAttendees(
  sheet: BaseSheet,
  team: Pick<TeamMeta, 'id' | 'name'>,
): InternalAttendee[] {
  return sheet.rows.map((row) => ({
    id: String(row.enrollment_id),
    eventId: '',
    teamId: team.id,
    teamName: team.name,
    name: displayNameOf(row.name, row.name_suffix),
    term: row.term,
    track: sheet.track,
    status: 'unmarked',
    checkedInAt: '-',
  }));
}

export function buildBaseAttendance(sheet: BaseSheet, teamId: string): AttendanceState {
  return Object.fromEntries(
    sheet.weeks.map((week) => {
      const cells = sheet.rows.map((row) => ({
        key: String(row.enrollment_id),
        cell: row.cells.find((item) => item.week_id === week.week_id),
      }));
      return [
        sessionKey(`w${week.week_no}`, 'study', teamId),
        {
          statuses: Object.fromEntries(
            cells.map(({ key, cell }) => [
              key,
              cell?.record ? SCREEN_STATUS_OF[cell.record.status] : 'unmarked',
            ]),
          ),
          memos: Object.fromEntries(cells.map(({ key, cell }) => [key, cell?.reason ?? ''])),
          photo: null,
          submitted: false,
          submittedAt: null,
        },
      ];
    }),
  );
}

/** 지금 출석부에서 고칠 수 있는 칸인지. 다시 읽은 뒤 주차가 막히거나 명단에서 빠지면 false다. */
export function canEditBaseCell(sheet: BaseSheet, enrollmentId: number, weekNo: number): boolean {
  const week = sheet.weeks.find((item) => item.week_no === weekNo);
  const row = sheet.rows.find((item) => item.enrollment_id === enrollmentId);
  return !!week?.can_edit && !!row?.cells.some((item) => item.week_id === week.week_id);
}

/** 고른 상태를 저장 요청(ATT-38)으로 바꾼다. 바뀌는 것이 없거나 고칠 수 없는 칸이면 null이다. */
export function baseCellRequest(
  sheet: BaseSheet,
  enrollmentId: number,
  weekNo: number,
  status: AttendanceStatus,
  reason?: string,
): SaveBaseRecordsRequest | null {
  const week = sheet.weeks.find((item) => item.week_no === weekNo);
  const cell = sheet.rows
    .find((row) => row.enrollment_id === enrollmentId)
    ?.cells.find((item) => item.week_id === week?.week_id);
  if (!week?.can_edit || !cell) return null;
  // 미정은 기록 지움(null)이다. 받지 않는 상태를 기록 지움으로 보내지 않게 따로 막는다.
  const next =
    status === 'unmarked'
      ? null
      : sheet.allowed_statuses.find((item) => SCREEN_STATUS_OF[item] === status);
  if (next === undefined || next === (cell.record?.status ?? null)) return null;
  return {
    week_id: week.week_id,
    track: sheet.track,
    cells: [
      {
        enrollment_id: enrollmentId,
        status: next,
        record_id: cell.record?.record_id ?? null,
        version: cell.record?.version ?? null,
        ...(reason ? { reason } : {}),
      },
    ],
  };
}

/** 200 응답 안의 칸별 실패를 오류로 바꾼다. 실패한 칸이 없으면 null이다. */
export function baseSaveFailure(results: readonly BaseRecordResult[]): ApiError | null {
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
