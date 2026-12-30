import {
  isWeekColumn,
  matrixColumns,
  studyTeamColumns,
  type MatrixColumnKind,
  type StudyTeamColumnKind,
  type TableColumn,
} from './attendanceTableColumns';

/** 화면에만 있고 CSV에는 넣지 않는 열(#, 사유). */
type ScreenOnlyKind = 'index' | 'reason';
export type MatrixCsvKind = Exclude<MatrixColumnKind, ScreenOnlyKind>;
export type StudyCsvKind = Exclude<StudyTeamColumnKind, ScreenOnlyKind>;

type WeekItems = Parameters<typeof matrixColumns>[0]['weeks'];
/** 주차·회차 번호 → 진행 날짜. 정하지 않은 주차는 없거나 `-`다. */
type WeekDates = Readonly<Record<number, string | undefined>>;

function toCsvColumns<Kind extends string>(
  columns: readonly TableColumn<Kind>[],
  weekDates: WeekDates,
  weekLabelOf: (label: string, date: string) => string,
): TableColumn<Exclude<Kind, ScreenOnlyKind>>[] {
  return columns
    .filter(
      (column): column is TableColumn<Exclude<Kind, ScreenOnlyKind>> =>
        column.kind !== 'index' && column.kind !== 'reason',
    )
    .map((column) => {
      const date = isWeekColumn(column) ? weekDates[column.weekNum]?.trim() : undefined;
      return date && date !== '-' ? { ...column, label: weekLabelOf(column.label, date) } : column;
    });
}

/** BASE·ADV 출결 CSV의 열. 주차 머리글은 날짜이고, 날짜가 없으면 주차 이름이다. */
export const matrixCsvColumns = (weeks: WeekItems, isAdv: boolean, weekDates: WeekDates) =>
  toCsvColumns(
    matrixColumns({ weeks, isAdv, isSummary: true, ruleNotes: null }),
    weekDates,
    (_label, date) => date,
  );

/** 스터디 팀 출결 CSV의 열. 회차 머리글은 `날짜 (회차)`이고, 날짜가 없으면 회차 이름이다. */
export const studyCsvColumns = (rounds: WeekItems, isMentoring: boolean, weekDates: WeekDates) =>
  toCsvColumns(
    studyTeamColumns({ rounds, isMentoring, isSingleRound: false, isEditing: false }),
    weekDates,
    (label, date) => `${date} (${label})`,
  );
