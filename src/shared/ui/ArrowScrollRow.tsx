import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

import type { ScrollFade } from '@/shared/lib/useScrollFade';

/** 화살표를 한 번 누를 때 넘기는 거리(px). */
const SCROLL_STEP_PX = 240;

const ARROW_SLOT = 'pointer-events-none absolute z-20 flex h-full items-center';
const ARROW_BUTTON =
  'pointer-events-auto flex size-6 cursor-pointer items-center justify-center rounded-sm text-slate-700 transition-colors hover:bg-slate-200/60 hover:text-slate-950 focus-visible:bg-slate-200/60';

interface ArrowScrollRowProps {
  /** 부르는 쪽의 useScrollFade 결과. 부르는 쪽도 ref로 줄을 맨 앞으로 되돌린다. */
  scroll: ScrollFade<HTMLDivElement>;
  /** 화살표 버튼 이름에 쓰는 단위. 예: '주차', '회차'. */
  unit: string;
  children: ReactNode;
}

/**
 * 가로로 넘기는 회차·주차 탭 줄. 넘칠 때만 가려진 쪽에 테두리 없는 화살표를 보이고 그쪽 끝을 흐리게 지운다.
 * 왼쪽 화살표는 줄 바깥(부모의 왼쪽 여백), 오른쪽 화살표는 줄 오른쪽에 비워 둔 자리에 놓아 탭을 가리지 않는다.
 */
export function ArrowScrollRow({ scroll, unit, children }: ArrowScrollRowProps) {
  const { ref, isLeftCut, isRightCut, maskImage } = scroll;
  const scrollBy = (left: number) => ref.current?.scrollBy({ left, behavior: 'smooth' });

  return (
    <div className="relative flex w-full shrink-0 items-center pt-0.5 pr-[84px] pb-2.5">
      {isLeftCut && (
        <div className={`${ARROW_SLOT} -left-6`}>
          <button
            type="button"
            onClick={() => scrollBy(-SCROLL_STEP_PX)}
            className={ARROW_BUTTON}
            title={`이전 ${unit} 보기`}
            aria-label={`이전 ${unit} 보기`}
          >
            <ChevronLeft size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        ref={ref}
        data-hide-floating-scrollbar
        style={{ maskImage }}
        className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto py-1 pr-1"
      >
        {children}
      </div>

      {isRightCut && (
        <div className={`${ARROW_SLOT} right-14`}>
          <button
            type="button"
            onClick={() => scrollBy(SCROLL_STEP_PX)}
            className={ARROW_BUTTON}
            title={`다음 ${unit} 보기`}
            aria-label={`다음 ${unit} 보기`}
          >
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
