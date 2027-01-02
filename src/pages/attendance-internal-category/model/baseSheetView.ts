import type {
  BaseSheet,
  SaveBaseRecordsRequest,
} from '@/entities/attendance/api/baseAttendanceApi';
import { sessionKey } from '@/entities/attendance/model/lib';
import type { AttendanceState, AttendanceStatus } from '@/entities/attendance/model/types';
import { defaultWeekNum, type WeekInfo } from '@/entities/attendance/model/week';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';

import type { InternalAttendee, TeamMeta } from '../ui/InternalCategoryAttendancePage';
import { changedCell, SCREEN_STATUS_OF, toWeekInfo } from './sheetRecords';

export function baseSheetWeeks(sheet: BaseSheet): WeekInfo[] {
  return sheet.weeks.map((week) => toWeekInfo(week, week.is_current));
}

/**
 * 기간을 고르지 않았을 때 여는 기간: 진행 중인 주차의 기간. 없으면(기간 사이, 종료된 반기) 마지막으로 끝난 주차를 따른다.
 * 주차를 아직 읽지 못했으면 null이다.
 */
export function defaultBasePeriod(weeks: readonly WeekInfo[]): 'VACATION' | 'SEMESTER' | null {
  const current = weeks.find((week) => week.weekNum === defaultWeekNum(weeks));
  return current ? (current.period === '방학' ? 'VACATION' : 'SEMESTER') : null;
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
  const changed = changedCell(sheet.allowed_statuses, enrollmentId, cell.record, status, reason);
  return changed && { week_id: week.week_id, track: sheet.track, cells: [changed] };
}
