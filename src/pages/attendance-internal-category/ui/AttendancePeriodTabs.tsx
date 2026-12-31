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
  const scroll = useScrollFade<HTMLDivElement>(4, entries.length);

  return (
    <ArrowScrollRow scroll={scroll} unit={unit}>
      <button
        type="button"
        onClick={() => {
          onSelect(0);
          if (isRound) scroll.ref.current?.scrollTo({ left: 0 });
        }}
        className={`w-[74px] ${periodTabClass({ unit, isActive: selectedWeek === 0 })}`}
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
            className={`${PERIOD_TAB_WIDTH} ${periodTabClass({ unit, isActive, isUpcoming: upcoming, isBlocked: Boolean(disabledReason) })}`}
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
