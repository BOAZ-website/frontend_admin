import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cellsInColumn } from '../src/shared/ui/table/measureColumnWidth.ts';

test('열 너비를 잴 때 그룹 머리글과 행 병합을 건너뛰고 같은 열의 셀을 찾는다', () => {
  const cell = (colSpan = 1, rowSpan = 1) => ({ colSpan, rowSpan }) as HTMLTableCellElement;
  const head = {} as HTMLElement;
  const body = {} as HTMLElement;
  const row = (parentElement: HTMLElement, ...cells: HTMLTableCellElement[]) =>
    ({ parentElement, cells }) as unknown as HTMLTableRowElement;
  const target = cell();
  const first = cell();
  const second = cell();
  const rows = [
    row(head, cell(1, 2), cell(2)),
    row(head, target, cell()),
    row(body, cell(1, 2), first, cell()),
    row(body, second, cell()),
    row(body, cell(3)),
  ];
  assert.deepEqual(cellsInColumn(rows, target), [target, first, second]);
});
