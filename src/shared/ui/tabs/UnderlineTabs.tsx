import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { TAB_HIT_AREA } from './tabHitArea';

/** 스크롤 영역 양옆에 둔 포커스 상자 여백(px-[10px]). */
const FOCUS_PAD = 10;
/** 가려진 탭 쪽 끝을 흐리게 지우는 너비(FadeOverflowText와 같은 2.5rem). */
const FADE = '2.5rem';
/** 가려진 쪽(왼쪽, 오른쪽)에 따라 탭 줄 끝을 흐리게 하는 mask. 가려진 쪽이 없으면 없음. */
function fadeMaskOf(isLeftCut: boolean, isRightCut: boolean): string | undefined {
  if (!isLeftCut && !isRightCut) return undefined;
  const left = isLeftCut ? `transparent, black ${FADE}` : 'black, black';
  const right = isRightCut ? `black calc(100% - ${FADE}), transparent` : 'black, black';
  return `linear-gradient(to right, ${left}, ${right})`;
}

export interface UnderlineTabItem<T extends string> {
  id: T;
  label: string;
}

interface UnderlineTabsProps<T extends string> {
  items: readonly UnderlineTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** 탭 묶음의 이름. 화면 읽기 프로그램이 읽는다. */
  label: string;
  /** 탭 줄 오른쪽 끝에 함께 두는 것(내려받기 버튼 등). 탭 줄 아래 선은 이것까지 이어진다. */
  trailing?: ReactNode;
  /** 주면 고른 탭 막대에 이 view-transition-name을 붙여, 부른 쪽이 화면 전환(startViewTransition)으로 탭을 바꿀 때 막대가 미끄러져 옮겨 간다. */
  indicatorTransitionName?: string;
}

/**
 * 보는 내용을 바꾸는 밑줄 탭. 서류 평가 앱 `SegmentedTabs`와 같은 모양·동작이다(`docs/05-design-system.md` 6절 "탭").
 * 글자 14px semibold, 탭 사이 32px, 고른 탭은 `slate-900` 글자와 `slate-500` 막대, 나머지는 `slate-500` 글자.
 * 고른 탭은 aria-pressed로 표시하고, 탭 사이는 Tab 키로 옮긴다.
 * Tab으로 왔을 때는 서류 평가 앱 지원자 상세 탭처럼 글자 둘레에 위아래 6px, 양옆 10px를 띄워 선을 그린다(전역 안쪽 선은 index.css에서 뺌).
 * 고대비 모드에서도 같은 상자의 테두리가 시스템 글자색으로 보이고, 막대도 시스템 글자색으로 그린다.
 * 좁은 폭에서는 탭 줄만 가로로 스크롤된다. 포커스 상자가 잘리지 않게 스크롤 영역 안쪽에 위 6px, 양옆 10px 여백을 둔다.
 * 스크롤 막대는 숨긴다. 겹쳐 뜨는 스크롤 막대(macOS)가 탭 아래쪽을 덮어 클릭을 가로채기 때문이다.
 * 탭이 가려지면 가려진 쪽 끝을 흐리게 지워, 글자가 툭 잘리지 않고 더 있다는 것을 보인다.
 */
export function UnderlineTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  trailing,
  indicatorTransitionName,
}: UnderlineTabsProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState({ left: false, right: false });

  // 패널 폭이 바뀌거나 탭 줄을 밀 때마다 양쪽에 가려진 탭이 있는지 다시 잰다.
  // 스크롤 영역 양옆 10px는 포커스 상자 여백이라, 그만큼만 가려지면 글자는 다 보여 흐리게 하지 않는다.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const measure = () => {
      const left = el.scrollLeft > FOCUS_PAD;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - FOCUS_PAD;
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
  }, [items.length]);

  return (
    <div className="flex items-end justify-between gap-6 border-b border-slate-200 px-1">
      <div
        ref={scrollRef}
        role="group"
        aria-label={label}
        style={{ maskImage: fadeMaskOf(cut.left, cut.right) }}
        className="-mx-[10px] -mt-[6px] flex min-w-0 items-center gap-8 overflow-x-auto scroll-px-[10px] px-[10px] pt-[6px]"
      >
        {items.map(({ id, label: itemLabel }) => {
          const isActive = value === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(id)}
              // 반쯤 가려진 탭은 브라우저가 포커스만으로 스크롤해 주지 않아, Tab으로 오면 포커스 상자까지 보이게 민다.
              onFocus={(e) =>
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }
              className={`${TAB_HIT_AREA} underline-tab relative isolate shrink-0 cursor-pointer pb-3 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:before:pointer-events-none focus-visible:before:absolute focus-visible:before:-inset-x-[10px] focus-visible:before:-top-[6px] focus-visible:before:bottom-[calc(--spacing(3)-6px)] focus-visible:before:-z-1 focus-visible:before:rounded-[6px] focus-visible:before:border focus-visible:before:border-slate-400 focus-visible:before:bg-slate-100/70 ${
                isActive ? 'text-slate-900' : 'text-slate-500'
              }`}
            >
              {itemLabel}
              {isActive && (
                <span
                  className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-slate-500 forced-colors:bg-[CanvasText] forced-colors:forced-color-adjust-none"
                  style={{ viewTransitionName: indicatorTransitionName }}
                />
              )}
            </button>
          );
        })}
      </div>
      {trailing != null && <div className="mb-1 shrink-0">{trailing}</div>}
    </div>
  );
}
