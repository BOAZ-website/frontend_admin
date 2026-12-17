import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

import type { ColumnResizeHandleProps } from './ColumnResizeHandle';
import { measureColumnWidth } from './measureColumnWidth';

type ColumnWidths = Readonly<Record<string, number>>;
interface SavedWidths {
  widths: ColumnWidths;
  /** 처음 그린 너비. 새로고침 뒤에도 이보다 좁게 줄이지 못하게 함께 둔다. */
  defaults: ColumnWidths;
}

/** 키보드 ←·→ 한 번에 바뀌는 열 너비(px). */
const RESIZE_STEP_PX = 16;
/** 끌 수 있는 열의 머리 칸에 붙이는 data 속성. 값은 열 id. */
const COLUMN_ID_ATTR = 'data-column-id';

const isColumnWidths = (value: unknown): value is ColumnWidths =>
  typeof value === 'object' &&
  value !== null &&
  Object.values(value).every((w) => typeof w === 'number' && Number.isFinite(w) && w > 0);

/** 저장해 둔 열 너비. 없거나 모양이 다르면(다른 판에서 저장 등) null. */
function loadWidths(key: string | undefined): SavedWidths | null {
  if (!key) return null;
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { widths, defaults } = parsed as Record<string, unknown>;
    return isColumnWidths(widths) && isColumnWidths(defaults) ? { widths, defaults } : null;
  } catch {
    return null;
  }
}

function saveWidths(key: string, saved: SavedWidths) {
  try {
    sessionStorage.setItem(key, JSON.stringify(saved));
  } catch {
    // 저장소를 쓸 수 없으면(사생활 보호 모드 등) 기억하지 않을 뿐 표는 그대로 동작한다.
  }
}

interface UseColumnResizeOptions {
  /** 지금 보이는 열의 id(왼쪽부터). 열마다 머리 칸에 data-column-id로 같은 id를 단다. */
  columnIds: readonly string[];
  /**
   * 주면 끌어 정한 열 너비를 이 이름으로 sessionStorage에 두어 새로고침해도 그대로 연다.
   * 브라우저 탭을 닫으면 지워져 다음에는 기본 너비로 연다. 예: 'boaz_semester_roster_columns'.
   */
  storageKey?: string;
  /** 아직 재지 않은 열의 너비(px). DataTable은 열 정의의 size를 준다. */
  fallbackWidth?: (id: string) => number | undefined;
}

export interface ColumnResize {
  /** 끌어서 정한 열 너비(px). 아직 끌지 않았으면 undefined(브라우저가 내용에 맞춘다). */
  widthOf: (id: string) => number | undefined;
  /** 표(table)에 줄 style. 끈 뒤에는 열 너비 합으로 고정하고, 상자보다 넓으면 가로로 넘긴다. */
  tableStyle: CSSProperties | undefined;
  /** 머리 칸(th)에 넣을 손잡이(ColumnResizeHandle)의 속성. */
  handleProps: (id: string, label: string) => ColumnResizeHandleProps;
}

/**
 * 표 열 너비를 머리 칸 오른쪽 끝을 끌어(또는 키보드 ←·→로) 바꾼다. 모든 표가 같은 규칙을 쓴다.
 * - 처음에는 브라우저가 내용에 맞춰 너비를 정한다. 끌기·더블클릭 모두 제목이 다 보이는 너비까지 줄일 수 있고,
 *   줄여서 생긴 폭은 오른쪽 빈 칸이 채운다(마지막 열도 줄어든다).
 * - 열의 왼쪽을 두고 오른쪽으로 넓히다가, 열 오른쪽 끝이 표 상자 오른쪽 끝에 닿으면 그때부터는
 *   그 자리에 두고 가로로 넘겨 왼쪽으로 넓힌다.
 * 쓰는 법: 머리 칸마다 data-column-id={id}와 relative를 주고 그 안에 <ColumnResizeHandle {...handleProps(id, 이름)} />,
 * 너비는 widthOf(id)를 th(머리가 두 줄이면 col)의 width로, table에는 tableStyle을 준다.
 */
export function useColumnResize({
  columnIds,
  storageKey,
  fallbackWidth,
}: UseColumnResizeOptions): ColumnResize {
  const [saved] = useState(() => loadWidths(storageKey));
  const [widths, setWidths] = useState<ColumnWidths | null>(saved?.widths ?? null);
  const [resizingId, setResizingId] = useState<string | null>(null);
  // 표가 새 너비로 그려진 뒤에 넘겨야 넘길 수 있는 길이가 늘어나 있으므로, 넘길 위치를 두었다가 그린 직후에 넘긴다.
  const pendingScroll = useRef<{ box: HTMLElement; left: number } | null>(null);
  // 끄는 동안 이벤트 처리기가 마지막으로 그린 너비와 비교하도록 둔다(처리기는 끌기 시작할 때 만들어진다).
  const shownWidths = useRef(widths);
  useLayoutEffect(() => {
    shownWidths.current = widths;
    if (!pendingScroll.current) return;
    pendingScroll.current.box.scrollLeft = pendingScroll.current.left;
    pendingScroll.current = null;
  }, [widths]);
  const defaultWidths = useRef<ColumnWidths | null>(saved?.defaults ?? null);

  /** 끌기를 마쳤을 때·키로 바꿨을 때 한 번 기억한다(끄는 동안 움직일 때마다 쓰지 않는다). */
  const remember = (next: ColumnWidths | null) => {
    if (storageKey && next && defaultWidths.current)
      saveWidths(storageKey, { widths: next, defaults: defaultWidths.current });
  };
  /**
   * 지금 그려진 열 너비. 아직 정하지 않은 열(편집할 때만 보이는 열 등)은 화면에서 재어 채우고,
   * 그 열의 기본 너비도 이때 잰 값으로 둔다.
   */
  const widthsFrom = (th: HTMLElement): ColumnWidths => {
    const cells = th.closest('thead')?.querySelectorAll<HTMLElement>(`[${COLUMN_ID_ATTR}]`) ?? [];
    const measured = Object.fromEntries(
      [...cells].map((cell) => [
        cell.getAttribute(COLUMN_ID_ATTR) ?? '',
        Math.ceil(cell.getBoundingClientRect().width),
      ]),
    );
    defaultWidths.current = { ...measured, ...defaultWidths.current };
    return { ...measured, ...widths };
  };
  /** 가장 좁게 줄일 수 있는 너비는 제목이 다 보이는 너비다. */
  const limitToTitle = (th: HTMLElement, id: string) => {
    const width = measureColumnWidth(th as HTMLTableCellElement);
    if (width && defaultWidths.current)
      defaultWidths.current = { ...defaultWidths.current, [id]: width };
  };
  /** 끌기 시작할 때의 표 상자, 그 넘긴 위치, 상자 안에서 이 열의 왼쪽 끝 위치(px). */
  const anchorOf = (th: HTMLElement) => {
    const box = th.closest('table')?.parentElement;
    if (!box) return null;
    const colLeft =
      th.getBoundingClientRect().left - box.getBoundingClientRect().left - box.clientLeft;
    return { box, colLeft, fromScroll: box.scrollLeft };
  };
  const resize = (
    anchor: ReturnType<typeof anchorOf>,
    base: ColumnWidths,
    id: string,
    width: number,
  ): ColumnWidths => {
    const next = Math.max(defaultWidths.current?.[id] ?? 0, Math.round(width));
    const shown = shownWidths.current;
    // 같은 너비면(가장 좁은 너비에서 더 끄는 등) 표를 다시 그리지 않는다.
    if (shown && shown[id] === next && Object.keys(base).every((key) => key in shown)) return shown;
    const nextWidths = { ...base, [id]: next };
    setWidths(nextWidths);
    if (anchor) {
      const overflow = Math.max(0, anchor.colLeft + next - anchor.box.clientWidth);
      pendingScroll.current = { box: anchor.box, left: anchor.fromScroll + overflow };
    }
    return nextWidths;
  };

  const startResize = (id: string) => (event: ReactPointerEvent<HTMLSpanElement>) => {
    const handle = event.currentTarget;
    const th = handle.closest<HTMLElement>(`[${COLUMN_ID_ATTR}]`);
    if (!th) return;
    event.preventDefault();
    const base = widthsFrom(th);
    limitToTitle(th, id);
    const fromX = event.clientX;
    const anchor = anchorOf(th);
    handle.setPointerCapture(event.pointerId);
    setResizingId(id);
    let last: ColumnWidths | null = null;
    const move = (e: PointerEvent) => {
      last = resize(anchor, base, id, base[id] + e.clientX - fromX);
    };
    const stop = () => {
      remember(last);
      setResizingId(null);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };
  const nudgeWidth = (id: string) => (event: KeyboardEvent<HTMLSpanElement>) => {
    const step = { ArrowLeft: -RESIZE_STEP_PX, ArrowRight: RESIZE_STEP_PX }[event.key];
    const th = event.currentTarget.closest<HTMLElement>(`[${COLUMN_ID_ATTR}]`);
    if (step === undefined || !th) return;
    event.preventDefault();
    const base = widthsFrom(th);
    limitToTitle(th, id);
    remember(resize(anchorOf(th), base, id, base[id] + step));
  };

  const widthOf = (id: string) => widths?.[id] ?? (widths ? fallbackWidth?.(id) : undefined);
  const shownTotal = columnIds.map((id) => widthOf(id));
  // 끈 뒤에 새로 보인 열(편집할 때만 보이는 열 등)의 너비를 모르면, 고정하지 않고 브라우저가 다시 맞추게 둔다.
  const isFixed = widths !== null && shownTotal.every((w) => w !== undefined);
  return {
    widthOf,
    tableStyle: isFixed
      ? ({
          tableLayout: 'fixed',
          width: shownTotal.reduce<number>((sum, w) => sum + (w ?? 0), 0),
          minWidth: '100%',
          // 줄여서 상자보다 좁아지면 남는 폭은 오른쪽 빈 칸이 채운다(tailwind.css의 같은 이름 규칙).
          '--column-fill-last': 1,
        } as CSSProperties)
      : undefined,
    handleProps: (id, label) => ({
      label,
      width: widthOf(id),
      isActive: resizingId === id,
      onPointerDown: startResize(id),
      onAutoFit: (width, header) => {
        const base = widthsFrom(header);
        defaultWidths.current = {
          ...defaultWidths.current,
          [id]: Math.min(defaultWidths.current?.[id] ?? width, width),
        };
        remember(resize(anchorOf(header), base, id, width));
      },
      onKeyDown: nudgeWidth(id),
    }),
  };
}
