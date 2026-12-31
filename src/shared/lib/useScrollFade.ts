import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

/** 가려진 쪽 끝을 흐리게 지우는 너비(FadeOverflowText와 같은 2.5rem). */
const FADE = '2.5rem';

/** 가려진 쪽(왼쪽, 오른쪽)에 따라 가로 스크롤 줄의 끝을 흐리게 하는 mask-image. 가려진 쪽이 없으면 없음. */
function scrollFadeMask(isLeftCut: boolean, isRightCut: boolean): string | undefined {
  if (!isLeftCut && !isRightCut) return undefined;
  const left = isLeftCut ? `transparent, black ${FADE}` : 'black, black';
  const right = isRightCut ? `black calc(100% - ${FADE}), transparent` : 'black, black';
  return `linear-gradient(to right, ${left}, ${right})`;
}

export interface ScrollFade<T extends HTMLElement> {
  /** 가로로 넘기는 상자(overflow-x-auto)에 붙인다. */
  ref: RefObject<T | null>;
  /** 어느 쪽이든 가려진 내용이 있는지. */
  isCut: boolean;
  isLeftCut: boolean;
  isRightCut: boolean;
  /** 그 상자의 style.maskImage에 준다. */
  maskImage: string | undefined;
}

/**
 * 가로로 넘기는 한 줄의 가려진 쪽 끝을 흐리게 지운다. 내용이 툭 잘리지 않고 더 있다는 것을 보인다.
 * 폭이 바뀌거나 줄을 밀 때마다 양쪽에 가려진 내용이 있는지 다시 잰다.
 * @param pad 이만큼(px)만 가려진 것은 가려지지 않은 것으로 본다(스크롤 상자 양옆 여백).
 * @param contentKey 내용이 바뀌어 다시 재야 할 때 달라지는 값(항목 수 등).
 */
export function useScrollFade<T extends HTMLElement>(pad = 1, contentKey?: unknown): ScrollFade<T> {
  const ref = useRef<T>(null);
  const [cut, setCut] = useState({ left: false, right: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const left = el.scrollLeft > pad;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - pad;
      setCut((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, [pad, contentKey]);

  return {
    ref,
    isCut: cut.left || cut.right,
    isLeftCut: cut.left,
    isRightCut: cut.right,
    maskImage: scrollFadeMask(cut.left, cut.right),
  };
}
