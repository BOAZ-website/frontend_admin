import {
  PERIOD_TAB_WIDTH,
  periodTabClass,
  type PeriodTabUnit,
} from '@/entities/attendance/ui/periodTabClass';
import { useScrollFade } from '@/shared/lib/useScrollFade';
import { ArrowScrollRow } from '@/shared/ui/ArrowScrollRow';
import { Tooltip } from '@/shared/ui/Tooltip';

interface AttendancePeriodTabsProps {
  unit: PeriodTabUnit;
  entries: readonly {
    id: string;
    weekNum: number;
    label: string;
    upcoming: boolean;
    isPending?: boolean;
    isVoid?: boolean;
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
        aria-pressed={selectedWeek === 0}
        className={`w-[74px] ${periodTabClass({ unit, isActive: selectedWeek === 0 })}`}
      >
        <span>{`전체 ${unit}`}</span>
      </button>
      {entries.map(({ id, weekNum, label, upcoming, isPending, isVoid }) => {
        const isActive = selectedWeek === weekNum;
        const status = isVoid ? '휴강 주차' : isPending ? '검토 대기' : undefined;
        const tab = (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(weekNum)}
            aria-pressed={isActive}
            // 색만으로 구분하지 않게 접근 이름에도 상태를 넣는다.
            aria-label={status && `${label}, ${status}`}
            className={`${PERIOD_TAB_WIDTH} ${periodTabClass({ unit, isActive, isUpcoming: upcoming, isVoid, isPending })}`}
          >
            <span>{label}</span>
          </button>
        );
        return status ? (
          <Tooltip key={id} label={status} className="shrink-0">
            {tab}
          </Tooltip>
        ) : (
          tab
        );
      })}
    </ArrowScrollRow>
  );
}
