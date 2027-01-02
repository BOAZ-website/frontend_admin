import type {
  AdvDashboard,
  AdvMember,
  AdvSheetMember,
  AdvSheetTeam,
  AdvStatus,
  AdvWeekSheet,
  SaveAdvRecordsRequest,
} from '@/entities/attendance/api/advAttendanceApi';
import { sessionKey } from '@/entities/attendance/model/lib';
import type { AttendanceState, AttendanceStatus } from '@/entities/attendance/model/types';
import type { WeekInfo } from '@/entities/attendance/model/week';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';

import type { InternalAttendee } from '../ui/InternalCategoryAttendancePage';
import { changedCell, SCREEN_STATUS_OF, toWeekInfo } from './sheetRecords';

type AdvDashboardRow = AdvDashboard['rows'][number];

/** 표로 그릴 출석부. 전체 주차 출석부(ATT-41)와 부문 출석부(ATT-85)를 같은 함수로 그린다. 부문 출석부에는 팀이 없는 회원도 있다. */
export interface AdvBoard {
  weeks: AdvDashboard['weeks'];
  rows: (Omit<AdvDashboardRow, 'group_id' | 'group_name' | 'cells'> & {
    group_id: number | null;
    group_name: string | null;
    cells: Omit<AdvDashboardRow['cells'][number], 'status'>[];
  })[];
}

/** 표 줄의 팀 id. 팀이 없으면 빈 글자다. */
const teamIdOf = (row: AdvBoard['rows'][number]): string => String(row.group_id ?? '');

/** 주차 탭. teamId를 주면 그 팀의 승인 대기 주차를 표시한다. */
export function advSheetWeeks(
  dashboard: AdvDashboard,
  teamId?: string,
): (WeekInfo & { isPendingReview: boolean })[] {
  const pendingWeekIds = new Set(
    dashboard.rows
      .filter((row) => String(row.group_id) === teamId)
      .flatMap((row) => row.cells.filter((cell) => cell.submission_status === 'PENDING'))
      .map((cell) => cell.week_id),
  );
  return dashboard.weeks.map((week) => ({
    ...toWeekInfo(week, !week.is_future),
    isPendingReview: pendingWeekIds.has(week.week_id),
  }));
}

/** 주차 번호 → 시작일. ADV는 진행일을 받지 않는다. 휴강 주차는 넣지 않는다. */
export function advSheetDates(dashboard: AdvDashboard): Record<number, string> {
  return Object.fromEntries(
    dashboard.weeks.flatMap((week) => (week.is_void ? [] : [[week.week_no, week.start_date]])),
  );
}

/** 그 주차에 출결을 받지 않는 회원: 휴동이거나, 병행 포기일이 든 주차부터. */
export const isAdvInactive = (
  member: Pick<AdvMember, 'is_on_leave' | 'parallel_quit_on'>,
  weekEndDate: string | undefined,
): boolean =>
  member.is_on_leave ||
  (member.parallel_quit_on !== null &&
    weekEndDate !== undefined &&
    weekEndDate >= member.parallel_quit_on);

/** 팀마다 회원 한 줄. weekNo가 0(전체 주차)이면 지금까지 시작한 마지막 주차로 쉬는 회원인지 본다. */
export function advSheetAttendees(board: AdvBoard, weekNo: number): InternalAttendee[] {
  const week = board.weeks
    .filter((item) => (weekNo === 0 ? !item.is_future : item.week_no === weekNo))
    .at(-1);
  return board.rows.map((row) => ({
    id: String(row.enrollment_id),
    userId: row.member_id,
    eventId: '',
    teamId: teamIdOf(row),
    teamName: row.group_name ?? '',
    name: displayNameOf(row.name, row.name_suffix),
    term: row.term,
    track: row.track,
    status: 'unmarked',
    checkedInAt: '-',
    isInactive: isAdvInactive(row, week?.end_date),
  }));
}

function attendanceOf(
  cells: readonly {
    weekNo: number;
    teamId: string;
    enrollmentId: number;
    status: AdvStatus | null;
    /** 최근 정정 사유. 정정한 적이 없으면 빈 글자이고, 주차 출석부를 읽기 전에는 없다. */
    reason?: string;
  }[],
): AttendanceState {
  const state: AttendanceState = {};
  for (const { weekNo, teamId, enrollmentId, status, reason } of cells) {
    const session = (state[sessionKey(`w${weekNo}`, 'study', teamId)] ??= {
      statuses: {},
      photo: null,
      submitted: false,
      submittedAt: null,
    });
    session.statuses[enrollmentId] = status ? SCREEN_STATUS_OF[status] : 'unmarked';
    if (reason !== undefined) (session.memos ??= {})[enrollmentId] = reason;
  }
  return state;
}

/** 마감 뒤 미제출 칸은 서버가 어떤 상태를 주든 무단결석으로 보이고 센다. */
const countedStatusOf = (cell: {
  effective_status: AdvStatus | null;
  is_missing_submission: boolean;
}): AdvStatus | null => (cell.is_missing_submission ? 'UNEXCUSED_ABSENCE' : cell.effective_status);

/** 표에 보이는 출결. 고른 주차는 주차 출석부의 값을 쓴다. */
export function buildAdvAttendance(
  board: AdvBoard,
  weekSheet: AdvWeekSheet | undefined,
): AttendanceState {
  const weekNoOf = new Map(board.weeks.map((week) => [week.week_id, week.week_no]));
  return {
    ...attendanceOf(
      board.rows.flatMap((row) =>
        row.cells.map((cell) => ({
          weekNo: weekNoOf.get(cell.week_id) ?? 0,
          teamId: teamIdOf(row),
          enrollmentId: row.enrollment_id,
          status: countedStatusOf(cell),
        })),
      ),
    ),
    ...attendanceOf(
      (weekSheet?.teams ?? []).flatMap((team) =>
        team.members.map((member) => ({
          weekNo: weekSheet?.week.week_no ?? 0,
          teamId: String(team.group_id),
          enrollmentId: member.enrollment_id,
          status: countedStatusOf(member),
          reason: member.reason ?? '',
        })),
      ),
    ),
  };
}

export const missingCellKey = (teamId: string, enrollmentId: string, weekNo: number): string =>
  `${teamId}|${enrollmentId}|${weekNo}`;

/** 마감이 지났는데 제출과 기록이 없는 칸. */
export function advMissingCells(board: AdvBoard): Set<string> {
  const weekNoOf = new Map(board.weeks.map((week) => [week.week_id, week.week_no]));
  return new Set(
    board.rows.flatMap((row) =>
      row.cells
        .filter((cell) => cell.is_missing_submission)
        .map((cell) =>
          missingCellKey(teamIdOf(row), String(row.enrollment_id), weekNoOf.get(cell.week_id) ?? 0),
        ),
    ),
  );
}

export const advTeamOf = (
  sheet: AdvWeekSheet | undefined,
  teamId: string | undefined,
): AdvSheetTeam | undefined => sheet?.teams.find((team) => String(team.group_id) === teamId);

/** 저장된 기록의 상태. 미제출 칸은 기록이 없으므로 미정이다. */
export const recordedStatusOf = (
  cell: Pick<AdvSheetMember, 'record'> | undefined,
): AttendanceStatus => (cell?.record ? SCREEN_STATUS_OF[cell.record.status] : 'unmarked');

/** 고른 주차를 고치는 방법: 바로 고르거나(INLINE), 수정 버튼으로 고친다(BUTTON). 고칠 수 없으면 null이다. */
export type AdvEditMode = 'INLINE' | 'BUTTON' | null;

/** 팀 화면에서 수정 버튼으로 고치는 주차인지. 막혔거나(부문 입력 주차, 승인 대기) 휴강, 시작 전이면 아니다. */
export const canCorrectAdvWeek = (
  sheet: AdvWeekSheet | undefined,
  teamId: string | undefined,
): boolean =>
  !!sheet &&
  !!advTeamOf(sheet, teamId)?.can_direct_edit &&
  !sheet.week.is_void &&
  (sheet.week.is_closed || sheet.week.is_current);

/** 지금 고칠 수 있는 칸의 회원. 승인 대기로 잠겼거나 쉬는 회원이면 undefined다. */
export function editableAdvMember(
  sheet: AdvWeekSheet,
  teamId: string,
  enrollmentId: number,
): AdvSheetMember | undefined {
  if (!canCorrectAdvWeek(sheet, teamId)) return undefined;
  return advTeamOf(sheet, teamId)?.members.find(
    (member) =>
      member.enrollment_id === enrollmentId && !isAdvInactive(member, sheet.week.end_date),
  );
}

/** 고른 상태를 저장 요청(ATT-42)으로 바꾼다. 바뀌는 것이 없거나 고칠 수 없는 칸이면 null이다. */
export function advCellRequest(
  sheet: AdvWeekSheet,
  teamId: string,
  enrollmentId: number,
  status: AttendanceStatus,
  reason?: string,
): SaveAdvRecordsRequest | null {
  const member = editableAdvMember(sheet, teamId, enrollmentId);
  const changed =
    member && changedCell(sheet.allowed_statuses, enrollmentId, member.record, status, reason);
  return changed
    ? { week_id: sheet.week.week_id, group_id: Number(teamId), cells: [changed] }
    : null;
}
