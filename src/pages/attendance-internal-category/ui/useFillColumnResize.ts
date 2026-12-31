import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

import type { ColumnResizeHandleProps } from '@/shared/ui/table/ColumnResizeHandle';
import { measureColumnWidth } from '@/shared/ui/table/measureColumnWidth';

type ColWidths = Readonly<Record<string, number>>;
type WidthsByLayout = Readonly<Record<string, ColWidths>>;

/** 키보드 ←·→ 한 번에 바뀌는 열 너비(px). 다른 표(useColumnResize)와 같다. */
const RESIZE_STEP_PX = 16;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isColWidths = (value: unknown): value is ColWidths =>
  isRecord(value) &&
  Object.values(value).every((w) => typeof w === 'number' && Number.isFinite(w) && w > 0);

function loadWidths(storageKey: string | undefined): WidthsByLayout {
  if (!storageKey) return {};
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}');
    if (!isRecord(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter((entry): entry is [string, ColWidths] => isColWidths(entry[1])),
    );
  } catch {
    return {};
  }
}

interface FillColumnResizeOptions {
  /** 표 모양(열 구성). 끈 너비를 이 값마다 따로 기억해 열 구성이 다른 표로 옮겨 가지 않게 한다. */
  layoutKey: string;
  /** 열 id → 기본 너비(px). */
  defaults: ColWidths;
  /** 남는 폭을 받는 열(비고 열, 없으면 마지막 열). */
  fillKey: string;
  /** false면 끌기 전에는 남는 폭을 모든 열이 나눠 갖는다. */
  fillsFromStart?: boolean;
  /** 제목 말고도 지켜야 하는 최소 너비(버튼이 든 열). */
  minWidths?: ColWidths;
  /** 주면 끈 너비를 브라우저 탭을 닫을 때까지 기억한다. */
  storageKey?: string;
}

/**
 * 출결 관리 표의 열 너비. 열마다 정한 너비를 그대로 쓰고, 상자에 남는 폭은 fillKey 열 하나가 받는다.
 * 쓰는 법: 머리 칸마다 data-column-id와 widthOf(id) 너비, 손잡이(handleProps)를 주고
 * 표에는 `w-full table-fixed`와 tableStyleOf(열 너비의 합)를 준다.
 */
export function useFillColumnResize({
  layoutKey,
  defaults,
  fillKey,
  fillsFromStart = true,
  minWidths,
  storageKey,
}: FillColumnResizeOptions) {
  const [resizedWidths, setResizedWidths] = useState(() => loadWidths(storageKey));
  const [resizingKey, setResizingKey] = useState<string | null>(null);
  const resized = resizedWidths[layoutKey];
  const hasResized = resized !== undefined;
  const colWidths = useMemo<ColWidths>(() => ({ ...defaults, ...resized }), [defaults, resized]);

  // 끄는 동안에는 쓰지 않고 마쳤을 때 한 번 기억한다.
  useEffect(() => {
    if (!storageKey || resizingKey !== null || !hasResized) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(resizedWidths));
    } catch {
      // 저장소를 쓸 수 없으면(사생활 보호 모드 등) 기억하지 않을 뿐 표는 그대로 동작한다.
    }
  }, [hasResized, resizedWidths, resizingKey, storageKey]);

  /**
   * 가장 좁은 너비. 제목이 다 보이는 너비이고, 남는 폭을 받는 열은 표가 상자에 딱 맞을 때까지만 줄어든다.
   * 더 줄인 값은 화면에 나타나지 않아 저장값만 어긋난다.
   */
  const minWidthOf = (cell: HTMLTableCellElement, key: string) => {
    const titleWidth = Math.max(
      measureColumnWidth(cell) ?? cell.offsetWidth,
      minWidths?.[key] ?? 0,
    );
    const table = cell.closest('table');
    if (key !== fillKey || !table?.parentElement) return titleWidth;
    const overflow = Math.max(0, table.offsetWidth - table.parentElement.clientWidth);
    return Math.max(titleWidth, cell.offsetWidth - overflow);
  };
  /**
   * 같은 줄 열들의 지금 너비. 남는 폭을 받는 열은 빼서, 다른 열을 넓히면 남는 폭부터 줄어들게 한다.
   * 올림하면 합이 상자보다 넓어져 가로 스크롤이 생기므로 내린다.
   */
  const shownWidths = (cell: HTMLTableCellElement): ColWidths =>
    Object.fromEntries(
      [...(cell.parentElement?.querySelectorAll<HTMLElement>('[data-column-id]') ?? [])]
        .filter((th) => th.dataset.columnId !== fillKey)
        .map((th) => [th.dataset.columnId ?? '', Math.floor(th.getBoundingClientRect().width)]),
    );
  /** 처음 바꿀 때 다른 열은 화면에 보이던 너비로 고정한다. 기본 너비로 돌리면 표가 한 번에 튄다. */
  const resizeColumn = (key: string, width: number, shown: ColWidths) =>
    setResizedWidths((prev) => ({
      ...prev,
      [layoutKey]: { ...(prev[layoutKey] ?? shown), [key]: width },
    }));

  const startResize = (event: ReactPointerEvent<HTMLElement>, key: string) => {
    const cell = event.currentTarget.closest('th');
    if (!cell) return;
    event.preventDefault();
    const startWidth = cell.offsetWidth;
    const minWidth = minWidthOf(cell, key);
    const shown = shownWidths(cell);
    const startX = event.clientX;
    setResizingKey(key);

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (moveEvent: PointerEvent) => {
      resizeColumn(key, Math.max(minWidth, startWidth + moveEvent.clientX - startX), shown);
    };
    const handlePointerUp = () => {
      setResizingKey(null);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const nudgeWidth = (event: KeyboardEvent<HTMLElement>, key: string) => {
    const step = { ArrowLeft: -RESIZE_STEP_PX, ArrowRight: RESIZE_STEP_PX }[event.key];
    const cell = event.currentTarget.closest('th');
    if (step === undefined || !cell) return;
    event.preventDefault();
    resizeColumn(key, Math.max(minWidthOf(cell, key), cell.offsetWidth + step), shownWidths(cell));
  };

  return {
    colWidths,
    hasResized,
    /** 머리 칸 너비. 남는 폭을 받는 열은 비운다. 표 최소 너비가 열 너비의 합이라 정한 너비보다 좁아지지 않는다. */
    widthOf: (key: string) =>
      key === fillKey && (fillsFromStart || hasResized) ? undefined : colWidths[key],
    /** 표 style. 이름 열 공통 규칙(ColumnResizeHandle)은 tableLayout이 fixed로 적힌 표의 너비를 건드리지 않는다. */
    tableStyleOf: (minWidth: number): CSSProperties => ({
      tableLayout: hasResized ? 'fixed' : undefined,
      minWidth,
    }),
    /** 머리 칸 손잡이(ColumnResizeHandle)의 속성. */
    handleProps: (key: string, label: string): ColumnResizeHandleProps => ({
      label,
      width: colWidths[key],
      isActive: resizingKey === key,
      onPointerDown: (event) => startResize(event, key),
      onAutoFit: (_width, header) =>
        resizeColumn(key, minWidthOf(header, key), shownWidths(header)),
      onKeyDown: (event) => nudgeWidth(event, key),
    }),
  };
}
