/** 셀 원문을 보존하고 스프레드시트 수식 실행을 막는다. */
export function escapeCsvCell(value: string): string {
  const sanitized = /^[=+\-@]/.test(value.trimStart()) ? `'${value}` : value;
  return `"${sanitized.replace(/"/g, '""')}"`;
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
