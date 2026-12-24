/**
 * 스터디 점수 현황 표 3개(전체, 멘멘 전체, 일반 전체)의 열 구성과 줄 순서.
 * 화면 표와 CSV 내보내기가 같은 구성을 쓴다.
 */
import type { StudyScoreGroupDto, StudyScoreRowDto } from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { getTrackLabel, TRACKS } from '@/entities/track/model/track';
import type { StudyPeriod } from '@/entities/study-team/model/dto';

import type { StudyScoreView } from './studyScoreView';

export interface ScoreColumn {
  id: string;
  label: string;
  isTotal?: boolean;
}

/** 표 한 칸의 값. null은 화면에 `-`로 보이는 빈 값이다. */
export type ScoreCell = string | number | null;

/** 소수 둘째 자리까지 반올림한 점수. 값이 없으면 null. */
export const roundedScore = (value: number | null): number | null =>
  value === null ? null : Math.round(value * 100) / 100;

export const isRoundAttended = (status: AttendanceStatus) =>
  !['absent', 'excusedAbsent', 'unexcusedAbsent', 'unmarked'].includes(status);

const roundText = (status: AttendanceStatus | null): ScoreCell =>
  status === null ? null : isRoundAttended(status) ? '출석' : '결석';

export const linesOf = (
  rows: readonly StudyScoreRowDto[],
  kind: StudyScoreGroupDto['study_kind'],
) =>
  rows.flatMap((row) =>
    row.studyGroups.filter((group) => group.study_kind === kind).map((group) => ({ row, group })),
  );

const roundColumns = (roundCount: number): ScoreColumn[] =>
  Array.from({ length: roundCount }, (_, index) => ({
    id: `round-${index + 1}`,
    label: `${index + 1}회차`,
  }));

export function mentoringTable(rows: readonly StudyScoreRowDto[]) {
  const lines = linesOf(rows, 'MENMEN').sort(
    (a, b) =>
      TRACKS.indexOf(a.group.track) - TRACKS.indexOf(b.group.track) ||
      a.group.name.localeCompare(b.group.name, 'ko'),
  );
  const roundCount = Math.max(7, ...lines.map((line) => line.group.plannedSessions));
  const columns: ScoreColumn[] = [
    { id: 'track', label: '부문' },
    { id: 'team', label: '조' },
    { id: 'name', label: '이름' },
    ...roundColumns(roundCount),
    { id: 'chinbaCount', label: '친바 참여 횟수' },
    { id: 'chinbaScore', label: '친바 참여 점수' },
    { id: 'menmenCount', label: '멘멘 참여 횟수' },
    { id: 'study', label: '스터디 점수' },
    { id: 'penalty', label: '미이수 감점' },
    { id: 'leader', label: '팀장 가점' },
    { id: 'total', label: '총 점수', isTotal: true },
  ];
  return { lines, roundCount, columns };
}

export function generalTable(rows: readonly StudyScoreRowDto[]) {
  const lines = linesOf(rows, 'GENERAL').sort((a, b) =>
    a.group.name.localeCompare(b.group.name, 'ko'),
  );
  const roundCount = Math.max(8, ...lines.map((line) => line.group.plannedSessions));
  const columns: ScoreColumn[] = [
    { id: 'study-name', label: '스터디명' },
    { id: 'name', label: '이름' },
    { id: 'term', label: '기수' },
    ...roundColumns(roundCount),
    { id: 'heldRounds', label: '진행 회차' },
    { id: 'absences', label: '결석 횟수' },
    { id: 'study', label: '스터디 점수' },
    { id: 'penalty', label: '미이수 감점' },
    { id: 'leader', label: '팀장 가점' },
    { id: 'total', label: '총 점수', isTotal: true },
  ];
  return { lines, roundCount, columns };
}

export function overallTable(
  rows: readonly StudyScoreRowDto[],
  period: StudyPeriod,
  cohort: number,
) {
  const hasMentoring = period === '방학';
  // 열은 스터디(groupId)마다 하나. 이름은 부문 안에서만 겹치지 않으므로, 겹치면 머리글에 부문을 붙인다.
  const generalStudies = [
    ...new Map(linesOf(rows, 'GENERAL').map(({ group }) => [group.groupId, group])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const labelOf = (study: StudyScoreGroupDto) =>
    generalStudies.filter((other) => other.name === study.name).length > 1
      ? `${study.name} (${getTrackLabel(study.track, cohort)})`
      : study.name;
  const columns: ScoreColumn[] = [
    { id: 'term', label: '기수' },
    { id: 'name', label: '이름' },
    ...(hasMentoring ? [{ id: 'menmen', label: '멘멘 스터디' }] : []),
    ...generalStudies.map((study) => ({ id: `study-${study.groupId}`, label: labelOf(study) })),
    { id: 'studyCount', label: '참여 스터디 수' },
    { id: 'total', label: '최종 스터디 점수', isTotal: true },
  ];
  return { hasMentoring, generalStudies, columns };
}

/**
 * 화면에 보이는 표와 같은 머리글·줄 순서의 값. 합친 칸(부문·조·스터디명)은 줄마다 같은 값을 반복한다.
 * `rows`는 화면에서 이미 `view`로 거른 목록이다.
 */
export function studyScoreTableCells(
  view: StudyScoreView,
  rows: readonly StudyScoreRowDto[],
  period: StudyPeriod,
  cohort: number,
): ScoreCell[][] {
  if (view === 'MENTORING') {
    const { lines, roundCount, columns } = mentoringTable(rows);
    return [
      columns.map((column) => column.label),
      ...lines.map(({ row, group }) => [
        getTrackLabel(group.track, cohort),
        group.name,
        row.name,
        ...Array.from({ length: roundCount }, (_, round) => roundText(group.rounds[round] ?? null)),
        group.chinbaPresentCount ?? null,
        roundedScore(group.chinbaPoints),
        group.presentCount,
        roundedScore(group.points),
        roundedScore(group.points === null ? null : group.failPenalty),
        roundedScore(group.leaderBonus),
        roundedScore(group.totalScore),
      ]),
    ];
  }
  if (view === 'GENERAL') {
    const { lines, roundCount, columns } = generalTable(rows);
    return [
      columns.map((column) => column.label),
      ...lines.map(({ row, group }) => [
        group.name,
        row.name,
        `${row.term}기`,
        ...Array.from({ length: roundCount }, (_, round) => roundText(group.rounds[round] ?? null)),
        group.confirmedRoundCount,
        group.absentCount,
        roundedScore(group.points),
        roundedScore(group.points === null ? null : group.failPenalty),
        roundedScore(group.leaderBonus),
        roundedScore(group.totalScore),
      ]),
    ];
  }
  const { hasMentoring, generalStudies, columns } = overallTable(rows, period, cohort);
  return [
    columns.map((column) => column.label),
    ...rows.map((row) => [
      `${row.term}기`,
      row.name,
      ...(hasMentoring
        ? [
            row.studyGroups.some((group) => group.study_kind === 'MENMEN')
              ? roundedScore(row.studyKindSubtotals.MENMEN)
              : null,
          ]
        : []),
      ...generalStudies.map((study) =>
        roundedScore(
          row.studyGroups.find((group) => group.groupId === study.groupId)?.totalScore ?? null,
        ),
      ),
      row.studyGroups.length,
      roundedScore(row.totalScore),
    ]),
  ];
}

/** 현재 인코딩(바이트 동일): 화면 글자와 같은 값. 줄 구분은 `\r\n`, 마지막 줄바꿈 없음. */
export function buildStudyScoreCsv(cells: readonly (readonly ScoreCell[])[]): string {
  const csv = cells
    .map((row) =>
      row
        .map((cell) => {
          const value = cell === null ? '-' : String(cell).trim();
          const safe =
            /^[=+@-]/.test(value) && !/^[+-]?\d+(?:\.\d+)?$/.test(value) && value !== '-'
              ? `'${value}`
              : value;
          return `"${safe.replace(/"/g, '""')}"`;
        })
        .join(','),
    )
    .join('\r\n');
  return '\uFEFF' + csv;
}
