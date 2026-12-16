import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import type { SemesterActivity } from '@/entities/cohort/model/dto';
import type { BaseWeekday } from '@/entities/cohort/model/season';
import { calendarDaysOf, isoOfLocalDate } from '@/shared/lib/calendar';
import { kstDateTime } from '@/shared/lib/date';

import { calendarMarksOf, initialCalendarMonth } from '../model/calendarMarks';
import { ACTIVITIES, commonWeeksOfForm, type ScheduleForm } from '../model/scheduleForm';

/** 월요일부터 시작한다(일정 탭 달력과 같음). */
const FIRST_WEEKDAY = 1;
const HEADER_WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;
const WEEKEND_COLUMN_START = 5;

/** 활동 점 색. 일정 탭과 같은 색 계열이되, 작은 점이 흰 바탕에서 보이도록 일정 탭 범례(200)보다 진한 400을 쓴다. */
const DOT_BG: Record<SemesterActivity, string> = {
  BASE: 'bg-amber-400',
  ADV: 'bg-violet-400',
  STUDY_VACATION: 'bg-sky-400',
  STUDY_TERM: 'bg-pink-400',
};

/** 휴강 주의 띠와 범례 점. 일정 탭 휴강 항목의 점(slate-300)과 같은 색 계열이다. */
const VOID_BG = 'bg-slate-100';
/** 고치고 있는 날짜 칸은 그 칸 띠보다 한 단계 진한 바탕으로 칠한다. */
const VOID_FOCUS_BG = 'bg-slate-200';
/** 고치고 있는 기간 안의 휴강 주. 기간 띠 위에 회색 빗금을 겹쳐 기간이면서 휴강임을 보인다. */
const VOID_STRIPES =
  'bg-[repeating-linear-gradient(135deg,var(--color-slate-300)_0_2px,transparent_2px_6px)]';
const VOID_DOT = 'bg-slate-300';

/** 고치고 있는 기간의 띠 색. 방학은 하늘, 학기는 분홍(방학·학기 스터디 점과 같은 색 계열). */
const RANGE_BG = { vacation: 'bg-sky-100', term: 'bg-pink-100' } as const;
const RANGE_FOCUS_BG = { vacation: 'bg-sky-200', term: 'bg-pink-200' } as const;

const NAV_BTN =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-slate-800 transition-colors hover:bg-slate-100 hover:text-slate-900';

const shiftMonth = (month: string, delta: number): string => {
  const [year, monthIndex] = month.split('-').map(Number);
  return isoOfLocalDate(new Date(year, monthIndex - 1 + delta, 1)).slice(0, 7);
};

interface SchedulePreviewCalendarProps {
  form: ScheduleForm;
  baseWeekdays?: readonly BaseWeekday[];
  /** 지금 고치고 있는 날짜. 그 달로 넘기고 칸에 테두리를 그린다. */
  focusDate?: string;
  /** 지금 고치고 있는 기간(방학·학기). 시작일부터 종료일까지 배경 띠로 칠한다. */
  focusRange?: { period: keyof typeof RANGE_BG; startDate: string; endDate: string };
  /** 마지막으로 누른 휴강 주의 월요일. 고치는 날짜가 없으면 그 달로 넘긴다. */
  voidJumpDate?: string;
}

/**
 * 설정 탭의 보기 전용 작은 달력. 날짜마다 그날 열리는 활동을 색 점으로 보이고, 휴강 주는 회색 띠로 칠한다.
 * 주차 번호·날짜별 일정 상자는 일정 탭 달력(SemesterCalendar)이 보인다.
 */
export function SchedulePreviewCalendar({
  form,
  baseWeekdays,
  focusDate,
  focusRange,
  voidJumpDate,
}: SchedulePreviewCalendarProps) {
  const marks = calendarMarksOf(form, baseWeekdays);
  const voidWeeks = commonWeeksOfForm(form).filter((week) => week.isVoid);
  const today = kstDateTime().slice(0, 10);
  const [month, setMonth] = useState<string | null>(null);
  // 다른 날짜를 고치기 시작하거나 다른 휴강 주를 누르면 그 날짜의 달로 넘긴다.
  const jumpDate = focusDate ?? voidJumpDate;
  const [shownJump, setShownJump] = useState(jumpDate);
  if (jumpDate !== shownJump) {
    setShownJump(jumpDate);
    if (jumpDate) setMonth(jumpDate.slice(0, 7));
  }
  const shownMonth =
    month ??
    jumpDate?.slice(0, 7) ??
    initialCalendarMonth(marks, today) ??
    (form.vacation.startDate || today).slice(0, 7);
  const [year, monthNumber] = shownMonth.split('-').map(Number);
  const days = calendarDaysOf(year, monthNumber - 1, FIRST_WEEKDAY);
  // 고치고 있는 기간. 앞뒤 달 날짜도 기간 안이면 칠해 띠가 끊기지 않게 한다.
  const periodOf = (date: string | undefined): keyof typeof RANGE_BG | null =>
    date && focusRange && focusRange.startDate <= date && date <= focusRange.endDate
      ? focusRange.period
      : null;
  const isVoidDate = (date: string | undefined): boolean =>
    !!date && voidWeeks.some((week) => week.startDate <= date && date <= week.endDate);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-1 flex items-center justify-between">
        <button
          type="button"
          className={NAV_BTN}
          aria-label="이전 달"
          onClick={() => setMonth(shiftMonth(shownMonth, -1))}
        >
          <ChevronLeft size={18} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <span className="text-sm font-semibold tabular-nums text-slate-900" aria-live="polite">
          {year}년 {monthNumber}월
        </span>
        <button
          type="button"
          className={NAV_BTN}
          aria-label="다음 달"
          onClick={() => setMonth(shiftMonth(shownMonth, 1))}
        >
          <ChevronRight size={18} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
      {/* 6주 줄이 남는 높이를 나눠 갖는다. 줄 높이는 최소 2.25rem. */}
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-[auto_repeat(6,minmax(2.25rem,1fr))] gap-y-1 text-center text-xs">
        {HEADER_WEEKDAYS.map((day) => (
          <span key={day} className="py-1 text-slate-500">
            {day}
          </span>
        ))}
        {days.map((date, index) => {
          const isOtherMonth = date.slice(0, 7) !== shownMonth;
          // 같은 날 같은 활동(부문 여러 개)은 점 하나로 모은다. 휴강인 날은 찍지 않는다.
          const activities = isOtherMonth
            ? []
            : ACTIVITIES.map(({ value }) => value).filter((activity) =>
                (marks[date] ?? []).some((m) => m.activity === activity && !m.isInvalid),
              );
          const isWeekend = index % HEADER_WEEKDAYS.length >= WEEKEND_COLUMN_START;
          // 띠는 주 줄마다 끊어(줄 사이 gap-y-1) 줄 안에서 같은 띠가 시작하고 끝나는 칸만 둥글린다.
          // 기간 안의 휴강 주는 기간 띠 위에 회색 빗금을 겹쳐 둘 다 보이게 한다.
          const period = periodOf(date);
          const isVoid = isVoidDate(date);
          const column = index % HEADER_WEEKDAYS.length;
          const prev = column > 0 ? days[index - 1] : undefined;
          const next = column < HEADER_WEEKDAYS.length - 1 ? days[index + 1] : undefined;
          const roundEnds = (isLeftSame: boolean, isRightSame: boolean) =>
            `${isLeftSame ? '' : 'rounded-l-lg'} ${isRightSame ? '' : 'rounded-r-lg'}`;
          const outerClass = period
            ? `${RANGE_BG[period]} ${roundEnds(periodOf(prev) === period, periodOf(next) === period)}`
            : isVoid
              ? `${VOID_BG} ${roundEnds(isVoidDate(prev), isVoidDate(next))}`
              : '';
          const isVoidInPeriod = !!period && isVoid;
          const isVoidLeftSame = isVoidDate(prev) && periodOf(prev) === period;
          const isVoidRightSame = isVoidDate(next) && periodOf(next) === period;
          const focusClass = period
            ? RANGE_FOCUS_BG[period]
            : isVoid
              ? VOID_FOCUS_BG
              : 'bg-slate-100';
          return (
            <span
              key={date}
              className={`relative flex flex-col items-center justify-center gap-1 tabular-nums ${outerClass} ${
                isOtherMonth ? 'text-slate-300' : isWeekend ? 'text-slate-500' : 'text-slate-900'
              }`}
            >
              {/* 고치고 있는 날짜는 테두리 없이 그 칸의 띠보다 한 단계 진한 바탕으로 칠한다. */}
              {date === focusDate && !isOtherMonth && (
                <span className={`absolute inset-0 rounded-lg ${focusClass}`} aria-hidden="true" />
              )}
              {isVoidInPeriod && (
                <span
                  className={`absolute inset-0 ${VOID_STRIPES} ${roundEnds(isVoidLeftSame, isVoidRightSame)}`}
                  aria-hidden="true"
                />
              )}
              <span className="relative">{Number(date.slice(8))}</span>
              <span className="relative flex h-2 gap-1" aria-hidden="true">
                {activities.map((activity) => (
                  <span key={activity} className={`size-2 rounded-full ${DOT_BG[activity]}`} />
                ))}
              </span>
              {(activities.length > 0 || (isVoid && !isOtherMonth)) && (
                <span className="sr-only">
                  {[
                    ...(isVoid ? ['휴강'] : []),
                    ...ACTIVITIES.filter(({ value }) => activities.includes(value)).map(
                      ({ label }) => label,
                    ),
                  ].join(', ')}
                </span>
              )}
            </span>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {ACTIVITIES.map(({ value, label }) => (
          <li key={value} className="flex items-center gap-1">
            <span className={`size-2 rounded-full ${DOT_BG[value]}`} aria-hidden="true" />
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1">
          <span className={`size-2 rounded-full ${VOID_DOT}`} aria-hidden="true" />
          휴강
        </li>
      </ul>
    </div>
  );
}
