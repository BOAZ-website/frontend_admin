import { useEffect, useRef, useState } from 'react';

import type { CommonWeek } from '@/entities/cohort/model/dto';
import { MAX_VOID_WEEKS } from '@/entities/cohort/model/schedule';

import type { ActivityRow } from '../model/calendarMarks';

/** 휴강 한도를 넘겨 누르면 칸 아래 안내를 보이는 시간. */
const LIMIT_FLASH_MS = 1200;

/** '2027-01-04' → '1/4'. */
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

interface VoidWeekGridProps<W extends CommonWeek> {
  weeks: readonly W[];
  /** 휴강으로 고른 주(월요일 날짜). */
  voidDates: readonly string[];
  /** 활동 기간. BASE·ADV가 하는 기간(첫 세션 ~ 마지막 세션) 안의 학기 주만 새로 고를 수 있다. */
  rows: readonly ActivityRow[];
  /** 주를 누르면 바뀐 휴강 목록과 누른 주를 넘긴다. 없으면 칸을 누를 수 없다(종료 반기). */
  onChange?: (voidDates: readonly string[], week: W) => void;
  /** 저장 중이면 누른 칸의 키보드 포커스를 지키려 disabled 대신 aria-disabled로 막는다. */
  isBusy: boolean;
  /** 칸 목록의 열 배치(grid-cols-*, gap-*). */
  listClassName: string;
  /** 칸 하나의 높이와 글자 크기. */
  chipClassName: string;
}

/**
 * 휴강 주 고르기: 반기 주를 공통 주차 번호 칸으로 촘촘히 둔다. 고를 수 있는 학기 주는 분홍, 나머지는 회색이다.
 * 누르면 고르거나 풀고, 저장은 탭 줄의 저장 버튼이 한다. 설정 탭과 일정 탭이 같은 선택을 함께 쓴다.
 */
export function VoidWeekGrid<W extends CommonWeek>({
  weeks,
  voidDates,
  rows,
  onChange,
  isBusy,
  listClassName,
  chipClassName,
}: VoidWeekGridProps<W>) {
  // 한도가 찬 채 새 주를 누르면 칸을 막지 않고, 칸 아래에 한도를 잠깐 보였다가 지운다.
  const [isLimitShown, setIsLimitShown] = useState(false);
  const limitTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(limitTimer.current), []);
  const trackRows = rows.filter(({ activity }) => activity === 'BASE' || activity === 'ADV');
  const trackFirst = trackRows.map((row) => row.first).sort()[0];
  const trackLast = trackRows
    .map((row) => row.last)
    .sort()
    .at(-1);
  // 이미 휴강인 주는 어디에 있든(방학 주, 첫 주 앞 등) 풀 수 있다.
  const isVoidable = (week: W) =>
    voidDates.includes(week.startDate) ||
    (week.periodType === 'SEMESTER' &&
      trackFirst !== undefined &&
      trackLast !== undefined &&
      week.endDate >= trackFirst &&
      week.startDate <= trackLast);
  const toggle = (week: W) => {
    if (!onChange || isBusy) return;
    if (voidDates.includes(week.startDate)) {
      setIsLimitShown(false);
      onChange(
        voidDates.filter((date) => date !== week.startDate),
        week,
      );
      return;
    }
    if (voidDates.length >= MAX_VOID_WEEKS) {
      window.clearTimeout(limitTimer.current);
      setIsLimitShown(true);
      limitTimer.current = window.setTimeout(() => setIsLimitShown(false), LIMIT_FLASH_MS);
      return;
    }
    onChange([...voidDates, week.startDate], week);
  };

  return (
    <>
      <ul aria-label="휴강으로 정할 학기 주" className={`grid ${listClassName}`}>
        {weeks.map((week) => {
          const isVoid = voidDates.includes(week.startDate);
          return (
            <li key={week.startDate}>
              <button
                type="button"
                title={`${md(week.startDate)} ~ ${md(week.endDate)}`}
                disabled={!onChange || !isVoidable(week)}
                aria-disabled={isBusy || undefined}
                aria-pressed={isVoid}
                aria-label={`${week.weekNo}주 ${md(week.startDate)} ~ ${md(week.endDate)} 휴강`}
                onClick={() => toggle(week)}
                className={`w-full cursor-pointer rounded-sm tabular-nums transition-colors disabled:cursor-not-allowed ${chipClassName} ${
                  // 고를 수 있는 학기 주는 분홍, 고를 수 없는 주(방학 주 포함)는 회색 바탕이다. 고른 주는 같은 분홍을 진하게 채운다.
                  isVoid
                    ? 'bg-pink-500 font-semibold text-white enabled:hover:bg-pink-600'
                    : isVoidable(week)
                      ? 'bg-pink-50 text-slate-700 enabled:hover:bg-pink-100 enabled:hover:text-slate-900'
                      : 'bg-slate-50 text-slate-300'
                }`}
              >
                {week.weekNo}
              </button>
            </li>
          );
        })}
      </ul>
      {/* 폭을 0으로 두어 안내 문장이 목록 폭을 넓히지 않게 한다. 넓히면 목록 전체가 옆으로 밀린다. */}
      <p
        role="status"
        className="mt-2 h-4 w-0 min-w-full whitespace-nowrap text-xs leading-4 text-slate-600"
      >
        {isLimitShown ? `최대 ${MAX_VOID_WEEKS}주까지 고를 수 있습니다.` : ''}
      </p>
    </>
  );
}
