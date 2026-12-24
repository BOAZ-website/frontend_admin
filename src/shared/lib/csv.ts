/** 시스템이 만든 표시값(빈 값 `-` 등). 사용자 입력이 아니므로 수식 방지 대상에서 뺀다. */
export interface PlainCell {
  readonly plain: string;
}

/**
 * CSV 한 칸의 값. 숫자는 따옴표 없이 그대로 내보내 스프레드시트가 숫자로 읽게 하고,
 * 문자열은 사용자 입력으로 보고 수식을 막으며, PlainCell은 그대로 적는다.
 */
export type CsvCell = number | string | PlainCell;

/** 값이 없음을 화면과 같이 `-`로 보이는 칸. */
export const BLANK_CELL: PlainCell = { plain: '-' };

const quote = (text: string) => `"${text.replace(/"/g, '""')}"`;

/** 원문 맨 앞의 탭·CR, 또는 앞 공백 뒤의 `=` `+` `-` `@`로 시작하면 수식으로 읽힌다. */
const isFormulaLike = (text: string) => /^[\t\r]/.test(text) || /^\s*[=+\-@]/.test(text);

export function encodeCsvCell(cell: CsvCell): string {
  if (typeof cell === 'number') return String(cell);
  if (typeof cell === 'string') return quote(isFormulaLike(cell) ? `'${cell}` : cell);
  return quote(cell.plain);
}

/** 머리글을 포함한 모든 줄을 같은 방식으로 인코딩한다. BOM 한 번, 줄 구분 `\n`, 마지막 줄바꿈 포함. */
export function buildCsv(rows: readonly (readonly CsvCell[])[]): string {
  return '\uFEFF' + rows.map((row) => row.map(encodeCsvCell).join(',') + '\n').join('');
}

export function downloadCsv(content: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
