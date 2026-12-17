import { useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';

import { cellsInColumn, measureColumnWidth } from './measureColumnWidth';
import { NAME_MAX_WIDTH, nameColumnWidth } from './nameColumn';

/**
 * 이름 열 공통 규칙: 기본 112px, 긴 이름이 있으면 180px까지 맞춰 늘린다. 끌거나 더블클릭한 뒤에는 그 너비를 따른다.
 * 모든 표의 손잡이가 이 컴포넌트라서 열 이름이 '이름'이면 여기서 적용한다.
 */
function useNameColumnRule(
  ref: RefObject<HTMLSpanElement | null>,
  isName: boolean,
  width: number | undefined,
) {
  const isTouched = useRef(false);
  useLayoutEffect(() => {
    if (!isName) return;
    const header = ref.current?.closest('th');
    const table = header?.closest('table');
    if (!header || !table) return;
    const apply = () => {
      const cells = cellsInColumn(table.rows, header).filter((cell) => cell.tagName === 'TD');
      const name = nameColumnWidth(cells.map((cell) => cell.textContent?.trim() ?? ''));
      // 사용자가 끈 너비, 다른 열을 끌어 고정된 표의 너비는 건드리지 않는다.
      const isUserSized = isTouched.current || (name.isOver && (width ?? 0) > NAME_MAX_WIDTH);
      const isFrozen = table.style.tableLayout === 'fixed';
      for (const cell of cells) {
        cell.style.maxWidth = name.isOver && !isUserSized && !isFrozen ? `${NAME_MAX_WIDTH}px` : '';
      }
      if (isUserSized || isFrozen) return;
      header.style.width = `${name.width}px`;
      header.style.minWidth = `${name.width}px`;
      // 너비를 <col>로 주는 표는 머리 칸 너비가 먹지 않는다. 머리가 한 줄이라 칸 순서와 col 순서가 같다.
      const col = table.querySelector('colgroup')?.children[header.cellIndex];
      if (col instanceof HTMLElement && header.colSpan === 1) col.style.width = `${name.width}px`;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(table, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  });
  /** 끌기·더블클릭·키 조절을 시작할 때 부른다. 기본 너비로 걸어 둔 최소 너비를 풀어야 더 좁아진다. */
  return () => {
    isTouched.current = true;
    const header = ref.current?.closest('th');
    if (isName && header) header.style.minWidth = '';
  };
}

export interface ColumnResizeHandleProps {
  /** 열 이름. 화면 읽기 프로그램에 「○○ 열 너비 조절」로 읽힌다. */
  label: string;
  /** 지금 열 너비(px). 아직 재지 않았으면 비운다. */
  width?: number;
  /** 이 손잡이를 끄는 중. 막대를 칸 높이만큼 진하게 보인다. */
  isActive: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLSpanElement>) => void;
  onAutoFit: (width: number, header: HTMLTableCellElement) => void;
  onKeyDown: (event: KeyboardEvent<HTMLSpanElement>) => void;
}

/**
 * 표 머리 칸 오른쪽 끝의 열 너비 손잡이. 출결 입력 표의 손잡이와 같은 모양이다:
 * 평소에는 짧고 연한 막대, 올리면 조금 길고 진해지고, 끄는 동안 칸 높이만큼 진하게 보인다.
 * 머리 칸(th)에 relative를 주고 그 안 끝에 넣는다. 끌기·키보드 ←·→ 처리는 useColumnResize가 준다.
 */
export function ColumnResizeHandle({
  label,
  width,
  isActive,
  onPointerDown,
  onKeyDown,
  onAutoFit,
}: ColumnResizeHandleProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const touchNameColumn = useNameColumnRule(ref, label === '이름', width);
  const autoFit = (handle: HTMLSpanElement) => {
    const header = handle.closest('th');
    if (!header) return;
    const width = measureColumnWidth(header);
    if (width) onAutoFit(width, header);
  };

  return (
    // 막대를 열 경계선 위에 가운데로 둔다. 마지막 열은 표 밖으로 나가 가로 스크롤을 만들지 않게 칸 안쪽 끝에 둔다.
    <span
      ref={ref}
      role="separator"
      data-column-resize-handle=""
      aria-orientation="vertical"
      aria-label={`${label} 열 너비 조절`}
      aria-valuenow={width}
      title="열 너비 조절 · 더블클릭으로 제목에 맞추기"
      tabIndex={0}
      onPointerDown={(event) => {
        touchNameColumn();
        onPointerDown(event);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        touchNameColumn();
        autoFit(event.currentTarget);
      }}
      onKeyDown={(event) => {
        touchNameColumn();
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          autoFit(event.currentTarget);
        } else {
          onKeyDown(event);
        }
      }}
      className="group/resize absolute inset-y-0 -right-1.5 z-20 flex w-3 cursor-col-resize touch-none select-none items-center justify-center focus-visible:outline-none [th:last-child_&]:right-0 [th:last-child_&]:justify-end"
    >
      <span
        aria-hidden="true"
        className={`w-0.5 rounded-full transition-all ${
          isActive
            ? 'h-full bg-slate-400'
            : 'h-3 bg-slate-200 group-hover/resize:h-4.5 group-hover/resize:bg-slate-400 group-focus-visible/resize:h-4.5 group-focus-visible/resize:bg-slate-500 forced-colors:bg-[CanvasText]'
        }`}
      />
    </span>
  );
}
