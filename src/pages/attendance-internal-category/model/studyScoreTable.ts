/**
 * 스터디 점수 현황 표 3개(전체, 멘멘 전체, 일반 전체)의 열 구성과 줄 순서.
 * 화면 표와 CSV 내보내기가 같은 구성을 쓴다.
 */
import { BLANK_CELL, buildCsv } from '@/shared/lib/csv';
import type { StudyScoreGroupDto, StudyScoreRowDto } from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { getTrackLabel, TRACKS } from '@/entities/track/model/track';
import type { StudyPeriod } from '@/entities/study-team/model/dto';
import { INDEX_WIDTH } from '@/shared/ui/table/columnWidths';

import type { StudyScoreView } from './studyScoreView';
import { STUDY_SCORE_COL_WIDTHS as WIDTH } from './tableColumnWidths';

/** 점수 열 이름. */
const LABEL = {
  study: '스터디 점수',
  penalty: '미이수 감점',
  leader: '팀장 가점',
  chinba: '친바 참여 점수',
} as const;

/** 머리글 아래 포함 항목 안내에 쓰는 짧은 이름. */
const NOTE_LABEL = {
  chinba: '친바 가점',
  study: '스터디 점수',
  penalty: '미이수 감점',
  leader: '팀장 가점',
} as const;

/** 일반 스터디 하나의 점수에 들어가는 항목. */
const GENERAL_SCORE_NOTE = [
  `${NOTE_LABEL.study} + ${NOTE_LABEL.penalty}`,
  `+ ${NOTE_LABEL.leader}`,
] as const;

/** 멘멘 스터디 하나의 점수에 들어가는 항목. */
const MENTORING_SCORE_NOTE = [
  `${NOTE_LABEL.chinba} + ${NOTE_LABEL.study}`,
  `+ ${NOTE_LABEL.penalty} + ${NOTE_LABEL.leader}`,
] as const;

/** 스터디 팀 표 점수 열의 포함 항목. 점수 집계 표의 총 점수 안내와 같은 글자다. */
export const STUDY_TEAM_SCORE_NOTE = {
  GENERAL: GENERAL_SCORE_NOTE,
  MENTORING: MENTORING_SCORE_NOTE,
} as const;

/** 표 한 칸의 값. null은 화면과 CSV에 `-`로 보이는 빈 값이다. */
type ScoreCell = string | number | null;

/**
 * 표의 한 열. 머리글, 본문 칸, CSV가 모두 이 목록에서 나온다. `kind`는 본문 칸의 모양이다.
 * 번호 열(`index`)은 화면에만 보이고 CSV에는 넣지 않는다.
 * `mergeKeyOf`가 있으면 같은 값이 이어지는 줄을 한 칸으로 합친다.
 */
export type ScoreColumn<Line> = {
  id: string;
  label: string;
  /** 기본 너비(px). */
  width: number;
  /** 머리글 아래에 적는 포함 항목. 화면에만 보이고 CSV에는 넣지 않는다. */
  note?: readonly string[];
} & (
  | { kind: 'index' }
  | { kind: 'text' | 'name' | 'round'; valueOf: (line: Line) => string | null }
  | { kind: 'merged'; valueOf: (line: Line) => string; mergeKeyOf: (line: Line) => string }
  | { kind: 'count' | 'absence' | 'score' | 'total'; valueOf: (line: Line) => number | null }
);

/** 회원 한 명이 한 스터디에서 받은 점수 한 줄. */
export interface StudyLine {
  row: StudyScoreRowDto;
  group: StudyScoreGroupDto;
}

/** 전체 표의 한 줄(회원 한 명). */
export interface MemberLine {
  row: StudyScoreRowDto;
}

/** 소수 둘째 자리까지 반올림한 점수. 값이 없으면 null. */
const roundedScore = (value: number | null): number | null =>
  value === null ? null : Math.round(value * 100) / 100;

const isRoundAttended = (status: AttendanceStatus) =>
  !['absent', 'excusedAbsent', 'unexcusedAbsent', 'unmarked'].includes(status);

const roundText = (status: AttendanceStatus | null) =>
  status === null ? null : isRoundAttended(status) ? '출석' : '결석';

/** 같은 묶음끼리 모은다. 묶음은 처음 나온 순서, 묶음 안은 받은 순서(서버 순서)를 지킨다. */
function groupInOrder<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()].flat();
}

/** 스터디별로 묶은 줄. 스터디는 `groupIds`(서버가 준 스터디 목록) 순서이고, 목록에 없는 스터디는 뒤에 둔다. */
function linesOf(
  rows: readonly StudyScoreRowDto[],
  kind: StudyScoreGroupDto['study_kind'],
  groupIds: readonly string[],
): StudyLine[] {
  const lines = rows.flatMap((row) =>
    row.studyGroups.filter((group) => group.study_kind === kind).map((group) => ({ row, group })),
  );
  const rankOf = new Map(groupIds.map((id, index) => [id, index]));
  const rank = ({ group }: StudyLine) => rankOf.get(group.groupId) ?? groupIds.length;
  return groupInOrder(lines, (line) => line.group.groupId).sort((a, b) => rank(a) - rank(b));
}

const roundColumns = (lines: readonly StudyLine[], minCount: number): ScoreColumn<StudyLine>[] =>
  Array.from(
    { length: Math.max(minCount, ...lines.map((line) => line.group.plannedSessions)) },
    (_, index) => ({
      kind: 'round',
      id: `round-${index + 1}`,
      label: `${index + 1}회차`,
      width: WIDTH.round,
      valueOf: ({ group }) => roundText(group.rounds[index] ?? null),
    }),
  );

const INDEX_COLUMN: ScoreColumn<MemberLine> = {
  kind: 'index',
  id: 'index',
  label: '#',
  width: INDEX_WIDTH,
};
const NAME_COLUMN: ScoreColumn<MemberLine> = {
  kind: 'name',
  id: 'name',
  label: '이름',
  width: WIDTH.name,
  valueOf: ({ row }) => row.name,
};
const TERM_COLUMN: ScoreColumn<MemberLine> = {
  kind: 'text',
  id: 'term',
  label: '기수',
  width: WIDTH.term,
  valueOf: ({ row }) => `${row.term}기`,
};

/** 스터디 하나의 점수, 미이수 감점, 팀장 가점. 멘멘 표와 일반 표가 같다. */
const STUDY_SCORE_COLUMNS: readonly ScoreColumn<StudyLine>[] = [
  {
    kind: 'score',
    id: 'study',
    label: LABEL.study,
    width: WIDTH.score,
    valueOf: ({ group }) => roundedScore(group.points),
  },
  {
    kind: 'score',
    id: 'penalty',
    label: LABEL.penalty,
    width: WIDTH.score,
    valueOf: ({ group }) => roundedScore(group.points === null ? null : group.failPenalty),
  },
  {
    kind: 'score',
    id: 'leader',
    label: LABEL.leader,
    width: WIDTH.score,
    valueOf: ({ group }) => roundedScore(group.leaderBonus),
  },
];

const totalColumn = (width: number, note: readonly string[]): ScoreColumn<StudyLine> => ({
  kind: 'total',
  id: 'total',
  label: '총 점수',
  width,
  note,
  valueOf: ({ group }) => roundedScore(group.totalScore),
});

export function mentoringTable(
  rows: readonly StudyScoreRowDto[],
  groupIds: readonly string[],
  cohort: number,
) {
  // 부문은 정해진 순서로, 부문 안의 조는 스터디 목록 순서 그대로 둔다.
  const lines = linesOf(rows, 'MENMEN', groupIds).sort(
    (a, b) => TRACKS.indexOf(a.group.track) - TRACKS.indexOf(b.group.track),
  );
  const columns: ScoreColumn<StudyLine>[] = [
    INDEX_COLUMN,
    {
      kind: 'merged',
      id: 'track',
      label: '부문',
      width: WIDTH.track,
      valueOf: ({ group }) => getTrackLabel(group.track, cohort),
      mergeKeyOf: ({ group }) => group.track,
    },
    {
      kind: 'merged',
      id: 'team',
      label: '조',
      width: WIDTH.team,
      valueOf: ({ group }) => group.name,
      mergeKeyOf: ({ group }) => group.groupId,
    },
    NAME_COLUMN,
    ...roundColumns(lines, 7),
    {
      kind: 'count',
      id: 'chinbaCount',
      label: '친바 참여 횟수',
      width: WIDTH.longCount,
      valueOf: ({ group }) => group.chinbaPresentCount ?? null,
    },
    {
      kind: 'score',
      id: 'chinbaScore',
      label: LABEL.chinba,
      width: WIDTH.score,
      valueOf: ({ group }) => roundedScore(group.chinbaPoints),
    },
    {
      kind: 'count',
      id: 'menmenCount',
      label: '멘멘 참여 횟수',
      width: WIDTH.longCount,
      valueOf: ({ group }) => group.presentCount,
    },
    ...STUDY_SCORE_COLUMNS,
    totalColumn(WIDTH.studyTotal, MENTORING_SCORE_NOTE),
  ];
  return { lines, columns };
}

export function generalTable(rows: readonly StudyScoreRowDto[], groupIds: readonly string[]) {
  const lines = linesOf(rows, 'GENERAL', groupIds);
  const columns: ScoreColumn<StudyLine>[] = [
    INDEX_COLUMN,
    {
      kind: 'merged',
      id: 'study-name',
      label: '스터디명',
      width: WIDTH.team,
      valueOf: ({ group }) => group.name,
      mergeKeyOf: ({ group }) => group.groupId,
    },
    NAME_COLUMN,
    TERM_COLUMN,
    ...roundColumns(lines, 8),
    {
      kind: 'count',
      id: 'heldRounds',
      label: '진행 회차',
      width: WIDTH.count,
      valueOf: ({ group }) => group.confirmedRoundCount,
    },
    {
      kind: 'absence',
      id: 'absences',
      label: '결석 횟수',
      width: WIDTH.count,
      valueOf: ({ group }) => group.absentCount,
    },
    ...STUDY_SCORE_COLUMNS,
    totalColumn(WIDTH.studyTotal, GENERAL_SCORE_NOTE),
  ];
  return { lines, columns };
}

export function overallTable(
  rows: readonly StudyScoreRowDto[],
  groupIds: readonly string[],
  period: StudyPeriod,
  cohort: number,
) {
  const lines: MemberLine[] = rows.map((row) => ({ row }));
  // 열은 스터디(groupId)마다 하나이고, 순서는 서버가 준 스터디 목록 순서다. 이름은 부문 안에서만 겹치지 않으므로, 겹치면 머리글에 부문을 붙인다.
  const generalStudies = [
    ...new Map(
      linesOf(rows, 'GENERAL', groupIds).map(({ group }) => [group.groupId, group]),
    ).values(),
  ];
  const labelOf = (study: StudyScoreGroupDto) =>
    generalStudies.filter((other) => other.name === study.name).length > 1
      ? `${study.name} (${getTrackLabel(study.track, cohort)})`
      : study.name;
  const menmenColumn: ScoreColumn<MemberLine> = {
    kind: 'score',
    id: 'menmen',
    label: '멘멘 스터디',
    width: WIDTH.score,
    valueOf: ({ row }) =>
      row.studyGroups.some((group) => group.study_kind === 'MENMEN')
        ? roundedScore(row.studyKindSubtotals.MENMEN)
        : null,
  };
  const columns: ScoreColumn<MemberLine>[] = [
    INDEX_COLUMN,
    TERM_COLUMN,
    NAME_COLUMN,
    ...(period === '방학' ? [menmenColumn] : []),
    ...generalStudies.map((study): ScoreColumn<MemberLine> => ({
      kind: 'score',
      id: `study-${study.groupId}`,
      label: labelOf(study),
      width: WIDTH.team,
      valueOf: ({ row }) =>
        roundedScore(
          row.studyGroups.find((group) => group.groupId === study.groupId)?.totalScore ?? null,
        ),
    })),
    {
      kind: 'count',
      id: 'studyCount',
      label: '참여 스터디 수',
      width: WIDTH.longCount,
      valueOf: ({ row }) => row.studyGroups.length,
    },
    {
      kind: 'total',
      id: 'total',
      label: '최종 스터디 점수',
      width: WIDTH.overallTotal,
      valueOf: ({ row }) => roundedScore(row.totalScore),
    },
  ];
  return { lines, columns };
}

const cellsOf = <Line>({
  lines,
  columns,
}: {
  lines: readonly Line[];
  columns: readonly ScoreColumn<Line>[];
}): ScoreCell[][] => {
  const csvColumns = columns.filter((column) => column.kind !== 'index');
  return [
    csvColumns.map((column) => column.label),
    ...lines.map((line) => csvColumns.map((column) => column.valueOf(line))),
  ];
};

/**
 * 번호 열을 뺀, 화면에 보이는 표와 같은 머리글·줄 순서의 값. 합친 칸(부문·조·스터디명)은 줄마다 같은 값을 반복한다.
 * `rows`는 화면에서 이미 `view`로 거른 목록이다.
 */
export function studyScoreTableCells(
  view: StudyScoreView,
  rows: readonly StudyScoreRowDto[],
  groupIds: readonly string[],
  period: StudyPeriod,
  cohort: number,
): ScoreCell[][] {
  if (view === 'MENTORING') return cellsOf(mentoringTable(rows, groupIds, cohort));
  if (view === 'GENERAL') return cellsOf(generalTable(rows, groupIds));
  return cellsOf(overallTable(rows, groupIds, period, cohort));
}

/** 점수는 반올림한 숫자 그대로, 값이 없으면 `-`를 적는다. */
export function buildStudyScoreCsv(cells: readonly (readonly ScoreCell[])[]): string {
  return buildCsv(cells.map((row) => row.map((cell) => cell ?? BLANK_CELL)));
}
