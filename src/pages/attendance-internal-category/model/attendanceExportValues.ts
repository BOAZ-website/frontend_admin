/** 내부 카테고리 출결 CSV 열별 값. 열 구성은 화면에서 정하고, 한 칸의 값은 여기서 만든다. */
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { BLANK_CELL, type CsvCell } from '@/shared/lib/csv';

/** CSV 추출 및 미리보기용 출결 상태 코드 (출석:1, 지각:2, 조퇴:3, 결석:4, 인정결석:5, 비대면:6, 무단지각:0, 무단결석:X) */
export const EXPORT_ATTEND_STATUS_CODE: Record<AttendanceStatus, string> = {
  present: '1',
  late: '2',
  earlyLeave: '3',
  absent: '4',
  excusedAbsent: '5',
  remote: '6',
  unexcusedLate: '0',
  unexcusedAbsent: 'X',
  unmarked: '-',
};

/** 내보내기에 필요한 필드만 가진 행. 값이 없을 수 있는 칸은 모두 선택값이다. */
export interface AttendanceExportRow {
  id?: string;
  term?: number | null;
  name?: string | null;
  track?: string | null;
  teamId?: string;
  weekData?: Record<number, { status?: AttendanceStatus; memo?: string } | undefined>;
  studyTypeLabel?: '멘멘' | '친바' | null;
  /** 점수 API에서 읽는 값(참여 횟수·총점·병행 점수)은 읽지 못했으면 null이다. */
  attendedCount?: number | null;
  hasAllStudyRounds?: boolean;
  totalScore?: number | null;
  parallelScore?: number | null;
  absenceCount?: number;
  unexcusedAbsenceCount?: number;
  lateEarlyLeaveCount?: number;
  remoteCount?: number;
  isConcurrent?: boolean;
}

export const termValue = (row: AttendanceExportRow | undefined): CsvCell => `${row?.term ?? 28}기`;

export const nameValue = (row: AttendanceExportRow | undefined): CsvCell => row?.name ?? '';

/** 부문 이름. 없으면 `fallback`(없음을 `-`로 적는 표는 BLANK_CELL). */
export const trackValue = (trackName: string, fallback: CsvCell = ''): CsvCell =>
  trackName || fallback;

/** 출결 코드 칸. 기록이 없으면 화면과 같이 `-`를 적는다(수식 방지 대상 아님). */
export const weekStatusValue = (row: AttendanceExportRow | undefined, weekNum: number): CsvCell => {
  const status = row?.weekData?.[weekNum]?.status || 'unmarked';
  return status === 'unmarked' ? BLANK_CELL : EXPORT_ATTEND_STATUS_CODE[status] || BLANK_CELL;
};

/** 점수 API에서 읽지 못한 값(null)은 0이 아니라 `-`로 적는다. */
const scoreCell = (value: number | null | undefined): CsvCell =>
  value === null ? BLANK_CELL : (value ?? 0);

/** 횟수·점수 칸은 숫자 그대로. 값이 없으면 0, 읽지 못했으면 `-`. */
export const countValue = (
  row: AttendanceExportRow | undefined,
  key:
    'absenceCount' | 'unexcusedAbsenceCount' | 'lateEarlyLeaveCount' | 'remoteCount' | 'totalScore',
): CsvCell => scoreCell(row?.[key]);

/** 병행 점수 칸. 병행하지 않으면 `-`. */
export const parallelScoreValue = (row: AttendanceExportRow | undefined): CsvCell =>
  row?.isConcurrent ? scoreCell(row.parallelScore) : BLANK_CELL;

export const concurrentValue = (row: AttendanceExportRow | undefined): CsvCell =>
  row?.isConcurrent ? '병행' : '비병행';

/** 팀별 점수 열: 그 팀 소속이 아니면 `-`. */
export const teamScoreValue = (row: AttendanceExportRow | undefined, teamId: string): CsvCell =>
  row?.teamId === teamId ? scoreCell(row.totalScore) : BLANK_CELL;

export const studyTypeValue = (row: AttendanceExportRow): CsvCell => row.studyTypeLabel ?? '';

export const memoValue = (row: AttendanceExportRow, week: number): CsvCell =>
  row.weekData?.[week]?.memo ?? '';

export const attendedCountValue = (row: AttendanceExportRow | undefined): CsvCell =>
  row?.attendedCount === null ? BLANK_CELL : `${row?.attendedCount ?? 0}회`;

export const leaderValue = (isLeader: boolean): CsvCell => (isLeader ? '1' : BLANK_CELL);

/** 스터디 점수: 모든 회차가 확정되기 전에는 빈칸, 읽지 못했으면 `-`. */
export const studyScoreValue = (row: AttendanceExportRow): CsvCell =>
  row.totalScore === null || row.hasAllStudyRounds ? scoreCell(row.totalScore) : '';
