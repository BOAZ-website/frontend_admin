export interface CsvColumn<Row> {
  label: string;
  exportValue: (row: Row) => string;
}

/** 내부 카테고리 출결 CSV 한 파일의 내용. 열은 화면 미리보기의 순서·선택을 그대로 따른다. */
export function buildAttendanceCsv<Row>(
  columns: readonly CsvColumn<Row>[],
  rows: readonly Row[],
): string {
  const headers = columns.map((col) => col.label);
  const exportData = rows.map((row) => columns.map((col) => col.exportValue(row)));
  return (
    '\uFEFF' +
    [
      headers.join(','),
      ...exportData.map((row) => row.map((c) => `"${(c ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n')
  );
}
