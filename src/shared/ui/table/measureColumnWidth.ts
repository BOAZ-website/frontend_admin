/** Finds the cells in one visual column, accounting for merged headers and body rows. */
export function cellsInColumn(
  rows: Iterable<HTMLTableRowElement>,
  header: HTMLTableCellElement,
): HTMLTableCellElement[] {
  const columns: HTMLTableCellElement[][] = [];
  let target = -1;
  let rowGroup: HTMLElement | null = null;
  let occupiedUntil: number[] = [];
  let rowIndex = 0;

  for (const row of rows) {
    if (row.parentElement !== rowGroup) {
      rowGroup = row.parentElement;
      occupiedUntil = [];
    }
    let column = 0;
    for (const cell of row.cells) {
      while ((occupiedUntil[column] ?? 0) > rowIndex) column++;
      if (cell === header) target = column;
      if (cell.colSpan === 1) (columns[column] ??= []).push(cell);
      if (cell.rowSpan !== 1) {
        for (let offset = 0; offset < cell.colSpan; offset++) {
          occupiedUntil[column + offset] = cell.rowSpan === 0 ? Infinity : rowIndex + cell.rowSpan;
        }
      }
      column += cell.colSpan;
    }
    rowIndex++;
  }

  return columns[target] ?? [];
}

export function measureColumnWidth(header: HTMLTableCellElement): number | null {
  const table = header.closest('table');
  if (!table) return null;

  // Measure a single column with the same typography and cell padding outside the scroll layout.
  const probe = table.cloneNode(false) as HTMLTableElement;
  probe.removeAttribute('id');
  probe.setAttribute('inert', '');
  probe.setAttribute('aria-hidden', 'true');
  Object.assign(probe.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    visibility: 'hidden',
    width: 'max-content',
    minWidth: '0',
    maxWidth: 'none',
    tableLayout: 'auto',
  });
  const body = probe.createTBody();
  // 제목 행에만 맞춘다. 그보다 긴 내용은 그라데이션으로 흐리게 둔다.
  for (const source of cellsInColumn(table.tHead?.rows ?? [], header)) {
    const typography = getComputedStyle(source);
    const cell = source.cloneNode(true) as HTMLTableCellElement;
    cell.removeAttribute('id');
    cell.rowSpan = 1;
    Object.assign(cell.style, {
      width: 'auto',
      minWidth: '0',
      maxWidth: 'none',
      font: typography.font,
      letterSpacing: typography.letterSpacing,
      textTransform: typography.textTransform,
      whiteSpace: typography.whiteSpace,
    });
    cell.querySelectorAll('[data-column-resize-handle]').forEach((handle) => handle.remove());
    cell.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
    for (const text of cell.querySelectorAll<HTMLElement>(
      '.truncate, .overflow-hidden.whitespace-nowrap',
    )) {
      text.style.maxWidth = 'none';
    }
    body.insertRow().append(cell);
  }
  if (!body.rows.length) return null;

  table.after(probe);
  try {
    // 잰 칸에는 열 구분선(1px)이 없어서 더하지 않으면 글자가 1px 잘려 그라데이션이 남는다.
    return Math.ceil(probe.getBoundingClientRect().width) + 1;
  } finally {
    probe.remove();
  }
}
