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

export interface CsvOptions {
  /**
   * 탭·CR로만 시작하는 값은 막지 않고, 앞 공백은 Java `String.stripLeading()`(Character.isWhitespace)
   * 기준으로 본다. 백엔드 CsvService와 같은 결과를 내야 하는 파일에 쓴다.
   */
  skipLeadingControlGuard?: boolean;
}

// Character.isWhitespace: 공백 문자 중 줄 바꿈 없는 공백(U+00A0, U+2007, U+202F)과 U+0085, U+FEFF는 제외한다.
// 제어 문자를 정규식 리터럴에 쓰면 lint가 막으므로 문자열로 만든다.
/* eslint-disable no-control-regex -- Java stripLeading()이 지우는 제어 문자를 그대로 나열한다. */
const JAVA_STRIP_LEADING = new RegExp(
  '^[\\t\\n\\u000B\\f\\r\\u001C-\\u001F \\u1680\\u2000-\\u2006\\u2008-\\u200A\\u2028\\u2029\\u205F\\u3000]*[=+\\-@]',
);
/* eslint-enable no-control-regex */

/** 앞 공백 뒤의 `=` `+` `-` `@`, 그리고(기본 모드에서) 원문 맨 앞의 탭·CR은 수식으로 읽힌다. */
const isFormulaLike = (text: string, { skipLeadingControlGuard }: CsvOptions) =>
  skipLeadingControlGuard
    ? JAVA_STRIP_LEADING.test(text)
    : /^[\t\r]/.test(text) || /^\s*[=+\-@]/.test(text);

export function encodeCsvCell(cell: CsvCell, options: CsvOptions = {}): string {
  if (typeof cell === 'number')
    return Number.isFinite(cell) ? String(cell) : quote(BLANK_CELL.plain);
  if (typeof cell === 'string') return quote(isFormulaLike(cell, options) ? `'${cell}` : cell);
  return quote(cell.plain);
}

/** 머리글을 포함한 모든 줄을 같은 방식으로 인코딩한다. BOM 한 번, 줄 구분 `\n`, 마지막 줄바꿈 포함. */
export function buildCsv(rows: readonly (readonly CsvCell[])[], options: CsvOptions = {}): string {
  return (
    '\uFEFF' +
    rows.map((row) => row.map((cell) => encodeCsvCell(cell, options)).join(',') + '\n').join('')
  );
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
