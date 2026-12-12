import type { PointerEvent as ReactPointerEvent } from 'react';

import { SCROLLBAR_EDGE_PX, SCROLLBAR_MIN_THUMB_PX, SCROLLBAR_THUMB_PX } from './scrollbarStyles';

/*
 * 막대 길이·위치 계산과 막대 끌기. 화면 요소에 의존하지 않아 시험으로 확인한다(tests/scrollbarGeometry.test.ts).
 */

export type ScrollAxis = 'y' | 'x';

const TOP_INSET_ATTR = 'data-scrollbar-top-inset';

/**
 * 세로 막대를 상자 위에서 이만큼(px) 내려 시작하게 한다. 위에 붙어 있는 머리 줄(요일 줄 등) 아래에서 막대가 시작해야 할 때
 * 스크롤 상자에 펼쳐 넣는다: `<div {...scrollbarTopInsetProps(28)} className="overflow-y-auto">`.
 * 상자 바로 아래 표(table > thead)는 따로 적지 않아도 머리 줄 높이를 잰다.
 */
export const scrollbarTopInsetProps = (px: number) => ({ [TOP_INSET_ATTR]: px });

/** 세로 막대를 시작할 위쪽 여백(px). 상자에 적은 값, 없으면 상자 바로 아래 표의 머리 줄 높이, 그것도 없으면 0이다. */
function topInsetOf(box: HTMLElement): number {
  const written = Number(box.getAttribute(TOP_INSET_ATTR));
  if (written > 0) return written;
  return box.querySelector<HTMLElement>(':scope > table > thead')?.offsetHeight ?? 0;
}

export interface ThumbMetrics {
  /** 보이는 길이(px). */
  view: number;
  /** 내용 전체 길이(px). */
  total: number;
  /** 스크롤 위치(px). */
  pos: number;
  /** 막대가 움직이는 길의 시작(px, 상자 안쪽 기준). */
  start: number;
  /** 막대가 움직이는 길의 길이(px). */
  track: number;
  /** 막대 길이(px). */
  thumb: number;
}

/** 크기 값만으로 막대 길이·길을 계산한다. 두 막대가 모서리에서 겹치지 않게 다른 막대 두께만큼 길을 줄인다. */
export function thumbMetrics(
  view: number,
  total: number,
  pos: number,
  start: number,
): ThumbMetrics {
  const track = view - start - 2 * SCROLLBAR_EDGE_PX - SCROLLBAR_THUMB_PX;
  const thumb = Math.max(SCROLLBAR_MIN_THUMB_PX, (track * view) / total);
  return { view, total, pos, start, track, thumb };
}

/** 막대가 길 위에서 놓일 자리(px, 상자 안쪽 기준). 넘칠 내용이 없으면 null(막대를 숨김). */
export function thumbOffset({
  view,
  total,
  pos,
  start,
  track,
  thumb,
}: ThumbMetrics): number | null {
  if (total <= view) return null;
  return start + SCROLLBAR_EDGE_PX + (pos / (total - view)) * (track - thumb);
}

export function metricsOf(box: HTMLElement, axis: ScrollAxis): ThumbMetrics {
  return axis === 'y'
    ? thumbMetrics(box.clientHeight, box.scrollHeight, box.scrollTop, topInsetOf(box))
    : thumbMetrics(box.clientWidth, box.scrollWidth, box.scrollLeft, 0);
}

/** 막대를 끌어 상자를 스크롤한다. 막대가 움직인 만큼 내용 길이 비율로 넘긴다. */
export function dragThumb(
  box: HTMLElement,
  axis: ScrollAxis,
  event: ReactPointerEvent<HTMLElement>,
): void {
  event.preventDefault();
  const thumbEl = event.currentTarget;
  thumbEl.setPointerCapture(event.pointerId);
  const from = axis === 'y' ? event.clientY : event.clientX;
  const { view, total, pos, track, thumb } = metricsOf(box, axis);
  const ratio = (total - view) / (track - thumb);
  const move = (e: PointerEvent) => {
    const next = pos + ((axis === 'y' ? e.clientY : e.clientX) - from) * ratio;
    if (axis === 'y') box.scrollTop = next;
    else box.scrollLeft = next;
  };
  const stop = () => {
    thumbEl.removeEventListener('pointermove', move);
    thumbEl.removeEventListener('pointerup', stop);
    thumbEl.removeEventListener('pointercancel', stop);
  };
  thumbEl.addEventListener('pointermove', move);
  thumbEl.addEventListener('pointerup', stop);
  thumbEl.addEventListener('pointercancel', stop);
}
