import { useLayoutEffect, useRef, useState } from 'react';

import { Tooltip } from './Tooltip';

/** 잘린 글자 끝을 흐리게 지우는 너비. 좁은 상자(달력 이름표 등)에서는 글자가 다 지워지지 않게 40%까지만 흐린다. */
const FADE_CLASS =
  '[mask-image:linear-gradient(to_right,black_calc(100%-min(2.5rem,40%)),transparent)]';

// 명단처럼 글자가 수십 개인 표에서 관찰자를 하나만 두고 글자 상자마다 재는 함수를 붙인다.
const measures = new WeakMap<Element, () => void>();
let sharedObserver: ResizeObserver | null = null;

function observeSize(el: Element, measure: () => void): () => void {
  sharedObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) measures.get(entry.target)?.();
  });
  measures.set(el, measure);
  sharedObserver.observe(el);
  return () => {
    sharedObserver?.unobserve(el);
    measures.delete(el);
  };
}

interface FadeOverflowTextProps {
  text: string;
  /** 글자 상자의 최대 너비 등. 이 너비를 넘는 글자가 잘린다. */
  className?: string;
  /**
   * true면 말풍선이 글자 왼쪽 끝에 맞춰 뜨고, 마우스를 받지 않아 글자에서 벗어나면 바로 닫힌다.
   * 말풍선이 이웃 줄·카드를 가리는 촘촘한 목록에서 쓴다(Tooltip의 closesOnLeave).
   */
  closesOnLeave?: boolean;
}

/**
 * 한 줄 글자. 상자보다 길면 말줄임표(…) 대신 끝을 그라데이션으로 흐리게 지우고,
 * 마우스를 올리면 앱 말풍선(Tooltip)으로 전체 글자를 보인다. 잘리지 않은 글자는 그대로 둔다.
 */
export function FadeOverflowText({
  text,
  className = '',
  closesOnLeave = false,
}: FadeOverflowTextProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [isCut, setIsCut] = useState(false);

  // 열 너비가 바뀌면(창 크기, 다른 줄의 글자) 잘렸는지 다시 잰다.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setIsCut(el.scrollWidth > el.clientWidth);
    measure();
    return observeSize(el, measure);
  }, [text]);

  // 잘렸는지와 상관없이 같은 구조로 그리고 말풍선만 켜고 끈다(감싸기가 바뀌면 글자 상자가 새로 만들어진다).
  // 말풍선 상자는 inline-flex라, 바깥을 block으로 감싸 글자 하나가 한 줄을 차지하게 한다(여러 이름은 줄마다 하나).
  return (
    <span className="block">
      <Tooltip
        label={text}
        className="max-w-full"
        isDisabled={!isCut}
        closesOnLeave={closesOnLeave}
        align={closesOnLeave ? 'start' : 'center'}
      >
        <span
          ref={ref}
          className={`block overflow-hidden whitespace-nowrap ${isCut ? FADE_CLASS : ''} ${className}`}
        >
          {text}
        </span>
      </Tooltip>
    </span>
  );
}
