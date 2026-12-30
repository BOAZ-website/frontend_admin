import { BLANK_CELL, buildCsv } from '@/shared/lib/csv';

import { SCORE_COLUMNS, type ScoreValues } from './scoreColumns';

export interface ScoreCsvRecord {
  term: number;
  trackLabel: string;
  name: string;
  sessionWeeks: readonly string[];
  /** 회원 한 명의 점수. 병행 회원은 본래 부문과 병행 부문을 합친 값이다. */
  scores: ScoreValues;
}

/** 점수 집계표 CSV 한 파일의 내용. 점수는 숫자 그대로, 값이 없으면 `-`를 적는다. */
export function buildScoreCsv(
  weekLabels: readonly string[],
  records: readonly ScoreCsvRecord[],
): string {
  return buildCsv([
    [
      '기수',
      '부문',
      '이름',
      ...weekLabels,
      ...SCORE_COLUMNS.map((column) => column.csvLabel ?? column.label),
    ],
    ...records.map((m) => [
      `${m.term}기`,
      m.trackLabel,
      m.name,
      ...m.sessionWeeks,
      ...SCORE_COLUMNS.map((column) => m.scores[column.field] ?? BLANK_CELL),
    ]),
  ]);
}
