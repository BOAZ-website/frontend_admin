import { BLANK_CELL, buildCsv } from '@/shared/lib/csv';

export interface ScoreCsvRecord {
  term: number;
  trackLabel: string;
  name: string;
  sessionWeeks: readonly string[];
  /** 지각·조퇴·결석·출석점수·스터디 점수·총 점수 순서. 값이 없으면 null. */
  scores: readonly (number | null)[];
}

/** 점수 집계표 CSV 한 파일의 내용. 점수는 숫자 그대로, 값이 없으면 `-`를 적는다. */
export function buildScoreCsv(weekLabels: readonly string[], records: readonly ScoreCsvRecord[]) {
  const columns = [
    '기수',
    '부문',
    '이름',
    ...weekLabels,
    '지각',
    '조퇴',
    '결석',
    '출석점수',
    '스터디 점수',
    '총 점수',
  ];
  return buildCsv([
    columns,
    ...records.map((m) => [
      `${m.term}기`,
      m.trackLabel,
      m.name,
      ...m.sessionWeeks,
      ...m.scores.map((score) => score ?? BLANK_CELL),
    ]),
  ]);
}
