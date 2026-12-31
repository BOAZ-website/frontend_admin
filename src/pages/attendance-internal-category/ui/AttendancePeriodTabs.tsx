import {
  PERIOD_TAB_WIDTH,
  periodTabClass,
  type PeriodTabUnit,
} from '@/entities/attendance/ui/periodTabClass';
import { useScrollFade } from '@/shared/lib/useScrollFade';
import { ArrowScrollRow } from '@/shared/ui/ArrowScrollRow';

interface AttendancePeriodTabsProps {
  unit: PeriodTabUnit;
  entries: readonly {
    id: string;
    weekNum: number;
    label: string;
    upcoming: boolean;
    /** 버튼 아래 줄에 적는 짧은 상태. 예: 검토 대기. */
    note?: string;
    isVoid?: boolean;
  }[];
  selectedWeek: number;
  onSelect: (weekNum: number) => void;
  /** 휴강 탭을 눌렀을 때. 주차는 바뀌지 않는다. */
  onVoidSelect?: () => void;
}

export function AttendancePeriodTabs({
  unit,
  entries,
  selectedWeek,
  onSelect,
  onVoidSelect,
}: AttendancePeriodTabsProps) {
  const isRound = unit === '회차';
  const scroll = useScrollFade<HTMLDivElement>(4, entries.length);

  return (
    <ArrowScrollRow scroll={scroll} unit={unit}>
      <button
        type="button"
        onClick={() => {
          onSelect(0);
          if (isRound) scroll.ref.current?.scrollTo({ left: 0 });
        }}
        aria-pressed={selectedWeek === 0}
        className={`w-[74px] ${periodTabClass({ unit, isActive: selectedWeek === 0 })}`}
      >
        <span>{`전체 ${unit}`}</span>
      </button>
      {entries.map(({ id, weekNum, label, upcoming, note, isVoid }) => {
        const isActive = !isVoid && selectedWeek === weekNum;
        return (
          <button
            key={id}
            type="button"
            onClick={() => (isVoid ? onVoidSelect?.() : onSelect(weekNum))}
            aria-pressed={isActive}
            aria-disabled={isVoid || undefined}
            className={`${PERIOD_TAB_WIDTH} ${periodTabClass({ unit, isActive, isUpcoming: upcoming, isVoid })}`}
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
    </ArrowScrollRow>
  );
}
