import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

/**
 * 끄는 줄이 다른 줄의 이 비율 안으로 들어오면 그 줄이 자리를 내준다.
 * FAQ 편집 화면(content-faq/model/faqOrder.ts SWAP_RATIO)과 같은 값이다.
 */
const SWAP_RATIO = 0.3;

/** 손잡이로 끄는 중인 줄. dy는 위아래로 움직인 거리, toIndex는 놓으면 들어갈 자리(끄는 줄을 뺀 목록 기준). */
interface DragState {
  id: string;
  dy: number;
  toIndex: number;
  start: DragStart;
}

/** 끌기를 시작할 때 잰 값. */
interface DragStart {
  y: number;
  from: number;
  top: number;
  height: number;
  /** 줄 사이 간격. 끄는 줄이 지나간 줄은 끄는 줄 높이와 이 간격만큼 밀린다. */
  gap: number;
  minDy: number;
  maxDy: number;
  /** 끄는 줄을 뺀 나머지 줄의 id와 화면 위치. */
  rest: { id: string; top: number; height: number }[];
}

/**
 * 끄는 줄 위아래 끝(top·bottom)으로 들어갈 자리를 구한다. FAQ 편집 화면의 dropIndexOf와 같은 규칙이다.
 * 가로로 끄는 경우(지원서 문항 표 구성의 열)에는 top·height 자리에 left·width를 넣어 같이 쓴다.
 */
export function dropIndexOf(
  rows: readonly { top: number; height: number }[],
  from: number,
  top: number,
  bottom: number,
): number {
  return rows.filter((row, index) =>
    index < from
      ? top > row.top + row.height * (1 - SWAP_RATIO)
      : bottom > row.top + row.height * SWAP_RATIO,
  ).length;
}

interface UseDragReorderOptions {
  /** 놓거나 화살표 키를 누르면 id 줄을 같은 목록의 toIndex 자리로 옮기라고 알린다. */
  onReorder: (id: string, toIndex: number) => void;
}

/**
 * 손잡이를 끌어 목록 안에서 순서를 바꾸는 Hook. 줄은 위아래로만 움직이고 손잡이가 든 목록(ol) 안에만 놓인다.
 * 손잡이에 포커스를 두고 위·아래 화살표 키로도 한 칸씩 옮긴다.
 * 줄 사이에 간격(space-y 등)이 있어도 된다. 줄(li)에는 data-drag-id를, 손잡이 버튼에는 gripProps를, 줄 style에는 itemStyle을 붙인다.
 * 순서를 실제로 바꾸는 일(저장 등)은 onReorder를 받은 화면이 한다.
 */
export function useDragReorder({ onReorder }: UseDragReorderOptions) {
  const [drag, setDrag] = useState<DragState | null>(null);

  const startDrag = (event: PointerEvent<HTMLElement>, id: string, index: number) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const list = event.currentTarget.closest('ol');
    const row = event.currentTarget.closest('li');
    if (!list || !row) return;
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const rows = [...list.querySelectorAll<HTMLElement>(':scope > li[data-drag-id]')];
    const [first, second] = rows.map((other) => other.getBoundingClientRect());
    const start: DragStart = {
      y: event.clientY,
      from: index,
      top: rowRect.top,
      height: rowRect.height,
      gap: first && second ? second.top - first.bottom : 0,
      minDy: listRect.top - rowRect.top,
      maxDy: listRect.bottom - rowRect.bottom,
      rest: rows
        .filter((other) => other.dataset.dragId !== id)
        .map((other) => {
          const rect = other.getBoundingClientRect();
          return { id: other.dataset.dragId ?? '', top: rect.top, height: rect.height };
        }),
    };
    setDrag({ id, dy: 0, toIndex: index, start });
  };

  const endDrag = (apply: boolean) => {
    if (drag && apply && drag.toIndex !== drag.start.from) {
      onReorder(drag.id, drag.toIndex);
    }
    setDrag(null);
  };

  const moveDrag = (event: PointerEvent<HTMLElement>) => {
    if (!drag) return;
    // 버튼을 뗀 뒤인데 pointerup을 놓쳤으면(창 밖에서 뗌 등) 여기서 끝낸다.
    if (event.buttons === 0) {
      endDrag(true);
      return;
    }
    const s = drag.start;
    const dy = Math.min(Math.max(event.clientY - s.y, s.minDy), s.maxDy);
    const top = s.top + dy;
    const toIndex = dropIndexOf(s.rest, s.from, top, top + s.height);
    // 이전 렌더의 drag를 펼치면 이미 끝난 끌기를 되살릴 수 있어, 지금 값이 있을 때만 고친다.
    setDrag((current) => current && { ...current, dy, toIndex });
  };

  /** 손잡이 버튼에 붙일 속성. count는 그 목록의 줄 수다. */
  const gripProps = (id: string, index: number, count: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => startDrag(event, id, index),
    onPointerMove: moveDrag,
    onPointerUp: () => endDrag(true),
    onPointerCancel: () => endDrag(false),
    onLostPointerCapture: () => setDrag(null),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const toIndex = index + (event.key === 'ArrowUp' ? -1 : 1);
      if (toIndex < 0 || toIndex >= count) return;
      onReorder(id, toIndex);
    },
  });

  /** 줄 style. 끄는 줄은 손을 따라 움직이고, 끄는 줄이 지나간 줄들은 그 높이만큼 반대로 밀린다. */
  const itemStyle = (id: string): CSSProperties | undefined => {
    if (!drag) return undefined;
    const s = drag.start;
    if (id === drag.id) return { transform: `translateY(${drag.dy}px)` };
    const at = s.rest.findIndex((row) => row.id === id);
    if (at < 0) return undefined;
    let shift = 0;
    if (drag.toIndex > s.from && at >= s.from && at < drag.toIndex) shift = -(s.height + s.gap);
    if (drag.toIndex < s.from && at >= drag.toIndex && at < s.from) shift = s.height + s.gap;
    return { transform: `translateY(${shift}px)` };
  };

  return { draggingId: drag?.id ?? null, gripProps, itemStyle };
}
