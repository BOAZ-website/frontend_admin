import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { scrollFadeMask } from '@/shared/lib/useScrollFade';
import { BRAND_SELECTED } from '@/shared/ui/modalStyles';

interface AttendancePeriodTabsProps {
  unit: '주차' | '회차';
  entries: readonly {
    id: string;
    weekNum: number;
    label: string;
    upcoming: boolean;
    /** 버튼 아래 줄에 적는 짧은 상태. 예: 검토 대기. */
    note?: string;
    disabledReason?: string;
  }[];
  selectedWeek: number;
  onSelect: (weekNum: number) => void;
}

export function AttendancePeriodTabs({
  unit,
  entries,
  selectedWeek,
  onSelect,
}: AttendancePeriodTabsProps) {
  const isRound = unit === '회차';
  const weekScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkWeekScroll = () => {
    if (weekScrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = weekScrollRef.current;
      setCanScrollLeft(scrollLeft > 4);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 4);
    }
  };

  // 화살표와 끝 흐림이 첫 그림부터 맞게 보이도록 그리기 전에 잰다.
  useLayoutEffect(() => {
    checkWeekScroll();
    const handleResize = () => checkWeekScroll();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isRound, entries.length]);

  const handleScrollWeeks = (direction: 'left' | 'right') => {
    if (weekScrollRef.current) {
      const offset = direction === 'left' ? -240 : 240;
      weekScrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  const weekArrowClass = `pointer-events-auto flex size-6 cursor-pointer items-center justify-center text-slate-700 transition-colors hover:text-slate-950 ${
    isRound
      ? 'rounded-sm hover:bg-slate-200/60 focus-visible:bg-slate-200/60'
      : 'rounded-full border border-slate-200 bg-white shadow-md hover:bg-slate-50'
  }`;
  return (
    <div
      className={`relative flex items-center shrink-0 w-full pt-0.5 pb-2.5 ${isRound ? 'pr-[84px]' : ''}`}
    >
      {/* Left Scroll Arrow Button */}
      {canScrollLeft && (
        <div
          className={`absolute z-20 flex items-center h-full pointer-events-none ${isRound ? '-left-6' : 'left-0 pr-4 bg-gradient-to-r from-slate-50 via-slate-50/90 to-transparent'}`}
        >
          <button
            type="button"
            onClick={() => handleScrollWeeks('left')}
            className={weekArrowClass}
            title={`이전 ${unit} 보기`}
          >
            <ChevronLeft size={13} />
          </button>
        </div>
      )}

      {/* Scrollable Buttons Container: 버튼 너비 및 테두리 완전 고정 */}
      <div
        ref={weekScrollRef}
        data-hide-floating-scrollbar={isRound ? '' : undefined}
        onScroll={checkWeekScroll}
        // 회차 줄은 가려진 쪽 끝을 흐리게 지워 회차가 더 있다는 것을 보인다(주차 줄은 화살표 뒤 그라데이션이 같은 일을 한다).
        style={{ maskImage: isRound ? scrollFadeMask(canScrollLeft, canScrollRight) : undefined }}
        className={`flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto py-1 ${isRound ? 'pr-1' : 'px-1'}`}
      >
        <button
          type="button"
          onClick={() => {
            onSelect(0);
            if (isRound) weekScrollRef.current?.scrollTo({ left: 0 });
          }}
          className={`w-[74px] h-11 rounded-sm text-xs font-bold transition-colors cursor-pointer flex items-center justify-center shrink-0 select-none ${
            !isRound && selectedWeek !== 0 ? 'shadow-2xs' : ''
          } ${
            selectedWeek === 0
              ? BRAND_SELECTED
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 bg-white border border-slate-200/90'
          }`}
        >
          <span>{`전체 ${unit}`}</span>
        </button>
        {entries.map(({ id, weekNum, label, upcoming, note, disabledReason }) => {
          const isActive = selectedWeek === weekNum;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(weekNum)}
              disabled={Boolean(disabledReason)}
              title={disabledReason}
              className={`w-[58px] h-11 rounded-sm text-xs font-bold transition-colors flex flex-col items-center justify-center shrink-0 select-none ${
                !isRound && !isActive && !upcoming && !disabledReason ? 'shadow-2xs' : ''
              } ${
                disabledReason
                  ? 'cursor-not-allowed border border-slate-200/60 bg-slate-100/60 text-slate-300'
                  : isActive
                    ? BRAND_SELECTED
                    : upcoming
                      ? 'cursor-pointer text-slate-500 hover:text-slate-700 bg-slate-50/70 border border-slate-200/70'
                      : 'cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 bg-white border border-slate-200/90'
              }`}
            >
              <span>{label}</span>
              {note && (
                <span
                  className={`mt-0.5 text-[10px] font-semibold ${isActive ? 'text-white/80' : 'text-amber-700'}`}
                >
                  {note}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Right Scroll Arrow Button */}
      {canScrollRight && (
        <div
          className={`absolute z-20 flex items-center h-full pointer-events-none ${isRound ? 'right-14' : 'right-0 pl-4 bg-gradient-to-l from-slate-50 via-slate-50/90 to-transparent'}`}
        >
          <button
            type="button"
            onClick={() => handleScrollWeeks('right')}
            className={weekArrowClass}
            title={`다음 ${unit} 보기`}
          >
            <ChevronRight size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
