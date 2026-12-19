import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';

import { dragThumb, metricsOf, thumbOffset } from './scrollbarGeometry';
import type { ScrollAxis } from './scrollbarGeometry';
import { SCROLLBAR_EDGE_PX, SCROLLBAR_THUMB_CLASS, SCROLLBAR_THUMB_PX } from './scrollbarStyles';
import { showScrollbarWhileScrolling, stopShowingScrollbar } from './scrollingState';

/** 막대 층. 팝업·드롭다운(z-[9999])의 스크롤 막대도 그 위에 보이게 한다. */
const LAYER_Z = 10000;

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 상자 자리. 문서 전체(html)가 스크롤되면 화면 자체가 상자다. */
const boxRectOf = (box: HTMLElement): Rect =>
  box === document.documentElement
    ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
    : box.getBoundingClientRect();

/** 상자에서 화면에 실제로 보이는 부분. 내용을 자르는 바깥 상자(overflow가 visible이 아닌 조상)와 겹치는 부분만 남긴다. */
function visibleRectOf(box: HTMLElement): Rect {
  const { left, top, right, bottom } = boxRectOf(box);
  const rect = { left, top, right, bottom };
  for (let el = box.parentElement; el && el !== document.body; el = el.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(el);
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const clip = el.getBoundingClientRect();
    rect.left = Math.max(rect.left, clip.left);
    rect.top = Math.max(rect.top, clip.top);
    rect.right = Math.min(rect.right, clip.right);
    rect.bottom = Math.min(rect.bottom, clip.bottom);
  }
  return rect;
}

/**
 * 앱 전체에 하나만 두는 스크롤 막대(app/main.tsx). 브라우저 막대는 모든 상자에서 숨겨져 있어(app/styles/tailwind.css),
 * 어느 상자를 스크롤하든 그 상자의 안쪽 가장자리에 막대를 겹쳐 그린다. 그래서 막대가 표·패널의 자리를 차지하지 않는다.
 * 스크롤하는 동안만 가로·세로 막대가 함께 보였다가 함께 사라지고, 보이는 동안 끌어서 옮길 수 있다.
 * 막대는 상자에서 화면에 보이는 부분 안에만 그린다(바깥 상자에 가려진 부분 위로 넘치지 않는다).
 * 세로 막대 시작 위치는 scrollbarTopInsetProps와 표 머리 줄로 정한다(scrollbarGeometry.ts).
 */
interface FloatingScrollbarsProps {
  /** 막대 층의 z. 앱 층보다 위에 뜨는 도구(개발용 패널)가 자기 막대를 자기 위에 그릴 때만 바꾼다. */
  zIndex?: number;
  /** 주면 이 선택자 안의 상자만 그린다. 앱 전체용(기본)은 모든 상자를 그린다. */
  within?: string;
}

export function FloatingScrollbars({ zIndex = LAYER_Z, within }: FloatingScrollbarsProps = {}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const yRef = useRef<HTMLDivElement>(null);
  const xRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const clip = clipRef.current;
    if (!layer || !clip) return;
    const place = (box: HTMLElement) => {
      // 보이는 부분 크기의 자르는 상자를 두고, 막대는 그 안에서 상자 안쪽 기준 자리로 옮긴다.
      const visible = visibleRectOf(box);
      Object.assign(clip.style, {
        left: `${visible.left}px`,
        top: `${visible.top}px`,
        width: `${Math.max(0, visible.right - visible.left)}px`,
        height: `${Math.max(0, visible.bottom - visible.top)}px`,
      });
      const rect = boxRectOf(box);
      const left = rect.left + box.clientLeft - visible.left;
      const top = rect.top + box.clientTop - visible.top;
      const axes: [ScrollAxis, HTMLDivElement | null][] = [
        ['y', yRef.current],
        ['x', xRef.current],
      ];
      for (const [axis, el] of axes) {
        if (!el) continue;
        const metrics = metricsOf(box, axis);
        const offset = thumbOffset(metrics);
        el.hidden = offset === null;
        if (offset === null) continue;
        const across =
          (axis === 'y' ? box.clientWidth : box.clientHeight) -
          SCROLLBAR_EDGE_PX -
          SCROLLBAR_THUMB_PX;
        el.style.transform =
          axis === 'y'
            ? `translate(${left + across}px, ${top + offset}px)`
            : `translate(${left + offset}px, ${top + across}px)`;
        el.style[axis === 'y' ? 'height' : 'width'] = `${metrics.thumb}px`;
      }
    };
    // 스크롤 이벤트는 위로 퍼지지 않아 capture로 받는다.
    const handleScroll = (event: Event) => {
      const target = event.target === document ? document.documentElement : event.target;
      if (!(target instanceof HTMLElement)) return;
      if (within && !target.closest(within)) return;
      if (target.hasAttribute('data-hide-floating-scrollbar')) {
        boxRef.current = null;
        stopShowingScrollbar(layer);
        return;
      }
      boxRef.current = target;
      place(target);
      showScrollbarWhileScrolling(layer);
    };
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      stopShowingScrollbar(layer);
    };
  }, [within]);

  const startDrag = (axis: ScrollAxis) => (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = boxRef.current;
    if (box?.isConnected) dragThumb(box, axis, event);
  };

  return createPortal(
    // 층과 자르는 상자는 마우스를 받지 않고, 보이는 막대만 받는다(SCROLLBAR_THUMB_CLASS).
    <div
      ref={layerRef}
      aria-hidden="true"
      className="group/scrollbar pointer-events-none fixed inset-0"
      style={{ zIndex }}
    >
      <div ref={clipRef} className="absolute overflow-hidden">
        <div
          ref={yRef}
          hidden
          className={SCROLLBAR_THUMB_CLASS}
          style={{ width: SCROLLBAR_THUMB_PX }}
          onPointerDown={startDrag('y')}
        />
        <div
          ref={xRef}
          hidden
          className={SCROLLBAR_THUMB_CLASS}
          style={{ height: SCROLLBAR_THUMB_PX }}
          onPointerDown={startDrag('x')}
        />
      </div>
    </div>,
    document.body,
  );
}
