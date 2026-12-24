export interface ScoreCsvRecord {
  term: number;
  trackLabel: string;
  name: string;
  sessionWeeks: readonly string[];
  /** 지각·조퇴·결석·출석점수·스터디 점수·총 점수 순서. */
  scores: readonly (string | number)[];
}

/** 점수 집계표 CSV 한 파일의 내용. */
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
  const rows = records.map((m) => [
    `${m.term}기`,
    m.trackLabel,
    m.name,
    ...m.sessionWeeks,
    ...m.scores,
  ]);
  const csvCell = (value: string | number) => {
    if (typeof value === 'number') return String(value);
    return `"${value.replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
