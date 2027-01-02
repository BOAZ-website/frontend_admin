import type {
  AdvTrackSheet,
  AdvTrackSheetRow,
  SaveAdvTrackRecordsRequest,
} from '@/entities/attendance/api/advAttendanceApi';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { getTrackLabel, TRACKS, type Track } from '@/entities/track/model/track';

import { type AdvBoard, type AdvEditMode, isAdvInactive } from './advSheetView';
import { changedCell } from './sheetRecords';

/** ADV 출결 관리 목록의 부문 이름. 이 목록에서만 기수와 상관없이 분석을 "AI (분석)"으로 쓴다. */
export const advTrackName = (track: Track): string =>
  track === 'ANALYSIS' ? 'AI (분석)' : getTrackLabel(track, null);

/** 부문 전체 칸과 그 화면의 제목. */
export const advTrackViewTitle = (track: Track): string =>
  `${track === 'ANALYSIS' ? 'AI' : advTrackName(track)} 출석 현황`;

/** 부문 전체 칸을 고른 값. 팀 id 자리에 저장하므로 팀 id와 겹치지 않게 앞말을 붙인다. */
export const advTrackViewId = (track: Track): string => `TRACK:${track}`;

export const advTrackOfViewId = (viewId: string): Track | undefined =>
  TRACKS.find((track) => advTrackViewId(track) === viewId);

/** 부문 출석부(ATT-85)를 팀 화면의 표와 같은 모양으로 바꾼다. 줄의 부문은 회원의 본래 부문이 아니라 고른 부문이다. */
export const advTrackBoard = (sheet: AdvTrackSheet): AdvBoard => ({
  weeks: sheet.weeks.map((week) => ({ ...week, is_future: !week.is_current && !week.is_closed })),
  rows: sheet.rows.map((row) => ({ ...row, track: sheet.track })),
});

/**
 * 부문 전체에서 고른 주차를 고치는 방법. 진행 중 주차는 바로 고르고(INLINE), 지난 주차는 수정 버튼으로 고친다(BUTTON).
 * 막혔거나(팀장 입력 주차, 종료된 반기) 휴강, ADV 시작 전, 아직 오지 않은 주차면 null이다.
 */
export function advTrackEditModeOf(sheet: AdvTrackSheet | undefined, weekNo: number): AdvEditMode {
  const week = sheet?.weeks.find((item) => item.week_no === weekNo);
  if (!week?.can_edit || week.activity_week_no === null) return null;
  return week.is_closed ? 'BUTTON' : week.is_current ? 'INLINE' : null;
}

/** 이 회원의 그 주차 칸. */
export function advTrackCellOf(
  sheet: AdvTrackSheet | undefined,
  enrollmentId: number,
  weekNo: number,
): AdvTrackSheetRow['cells'][number] | undefined {
  const weekId = sheet?.weeks.find((week) => week.week_no === weekNo)?.week_id;
  return sheet?.rows
    .find((row) => row.enrollment_id === enrollmentId)
    ?.cells.find((cell) => cell.week_id === weekId);
}

/** 지금 고칠 수 있는 칸인지. 입력 주차가 아니거나 명단에 없거나 쉬는 회원이면 false다. */
export function canEditAdvTrackCell(
  sheet: AdvTrackSheet,
  enrollmentId: number,
  weekNo: number,
): boolean {
  const row = sheet.rows.find((item) => item.enrollment_id === enrollmentId);
  const week = sheet.weeks.find((item) => item.week_no === weekNo);
  return (
    advTrackEditModeOf(sheet, weekNo) !== null &&
    row !== undefined &&
    !isAdvInactive(row, week?.end_date)
  );
}

/** 고른 상태를 저장 요청(ATT-86)으로 바꾼다. 바뀌는 것이 없거나 고칠 수 없는 칸이면 null이다. */
export function advTrackCellRequest(
  sheet: AdvTrackSheet,
  enrollmentId: number,
  weekNo: number,
  status: AttendanceStatus,
  reason?: string,
): SaveAdvTrackRecordsRequest | null {
  const cell = advTrackCellOf(sheet, enrollmentId, weekNo);
  if (!cell || !canEditAdvTrackCell(sheet, enrollmentId, weekNo)) return null;
  const changed = changedCell(sheet.allowed_statuses, enrollmentId, cell.record, status, reason);
  return changed && { week_id: cell.week_id, track: sheet.track, cells: [changed] };
}
