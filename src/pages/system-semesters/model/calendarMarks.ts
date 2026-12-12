import type { SemesterActivity } from '@/entities/cohort/model/dto';
import { isoOfLocalDate, localDateOfIso } from '@/shared/lib/calendar';
import type { BaseWeekday } from '@/entities/cohort/model/season';
import type { DayOfWeekValue } from '@/entities/cohort/model/seasonDto';
import type { Track } from '@/entities/track/model/track';

import {
  ACTIVITIES,
  commonWeeksOfForm,
  type ScheduleForm,
  weekDatesByActivity,
} from './scheduleForm';

/** 넓은 달력에서 골라 보는 것: 활동 하나, 또는 휴강(공통 주차를 골라 휴강을 정하는 상태). */
export type CalendarFocus = SemesterActivity | 'VOID';

/** 달력 한 칸에 찍을 활동 표시 하나. */
export interface CalendarMark {
  activity: SemesterActivity;
  weekNum: number;
  /** 세션 날짜가 휴강 공통 주차 안이다. */
  isInvalid: boolean;
  /** BASE·ADV의 트랙 세션이다. 스터디는 없다. */
  track?: Track;
}

/**
 * BASE·ADV 트랙 세션 요일의 기본값(0=일요일). 저장된 반기는 ATT-02 base_weekdays를 쓰고,
 * 아직 저장하지 않은 새 반기 미리보기만 이 값을 쓴다(확정 때 보내는 기본 요일과 같다).
 * ADV는 명세상 날짜 없이 주차 단위지만, 달력에서는 BASE와 같은 요일에 둔다.
 */
export const TRACK_SESSION_DAYS: readonly { track: Track; weekday: number }[] = [
  { track: 'VISUALIZATION', weekday: 1 },
  { track: 'ENGINEERING', weekday: 3 },
  { track: 'ANALYSIS', weekday: 4 },
];
/** 스터디는 주차마다 월요일 하루만 찍는다. */
const STUDY_SESSION_DAYS: readonly { track?: Track; weekday: number }[] = [{ weekday: 1 }];
const TRACK_ACTIVITIES: ReadonlySet<SemesterActivity> = new Set(['BASE', 'ADV']);
const DAYS_PER_WEEK = 7;
const WEEKDAY_NUMBER: Record<DayOfWeekValue, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

/** ATT-02 base_weekdays를 달력 세션 요일로 바꾼다. 비었으면 기본 요일. */
export const trackSessionDaysOf = (
  baseWeekdays: readonly BaseWeekday[] | undefined,
): readonly { track: Track; weekday: number }[] =>
  baseWeekdays?.length
    ? baseWeekdays.map(({ track, dayOfWeek }) => ({ track, weekday: WEEKDAY_NUMBER[dayOfWeek] }))
    : TRACK_SESSION_DAYS;

/** 주차 월요일부터 일요일까지에서 세션 요일에 해당하는 날짜(트랙 세션이면 트랙도). 같은 요일 트랙이 여럿이면 모두 넣는다. */
const sessionsOfWeek = (
  weekStart: string,
  sessionDays: readonly { track?: Track; weekday: number }[],
): { date: string; track?: Track }[] => {
  const start = localDateOfIso(weekStart);
  return Array.from({ length: DAYS_PER_WEEK }, (_, offset) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    return sessionDays
      .filter(({ weekday }) => weekday === day.getDay())
      .map((session) => ({
        date: isoOfLocalDate(day),
        ...(session.track && { track: session.track }),
      }));
  }).flat();
};

/**
 * 활동별 주차(weekDatesByActivity)를 날짜별로 모은다: 'YYYY-MM-DD' → 표시 목록.
 * 그 주(월~일) 안에서 BASE·ADV는 트랙 세션 요일마다, 스터디는 월요일 하루에 찍는다.
 * 시작일을 정하지 않은 활동은 빠진다. 같은 날 여러 활동이면 ACTIVITIES 순서(BASE → ADV → 스터디)로 둔다.
 * 휴강 주는 BASE·ADV 주차 번호가 없어(ATT-08) 찍지 않는다. 스터디는 휴강이 없어 그 주에도 찍는다.
 */
export function calendarMarksOf(
  form: ScheduleForm,
  baseWeekdays?: readonly BaseWeekday[],
): Record<string, CalendarMark[]> {
  const trackDays = trackSessionDaysOf(baseWeekdays);
  const datesOf = weekDatesByActivity(form);
  const voidWeeks = commonWeeksOfForm(form).filter((week) => week.isVoid);
  const isVoidDate = (date: string) =>
    voidWeeks.some((week) => week.startDate <= date && date <= week.endDate);
  const marks: Record<string, CalendarMark[]> = {};
  for (const { value: activity } of ACTIVITIES) {
    for (const [week, date] of Object.entries(datesOf[activity])) {
      const weekNum = Number(week);
      const sessions = sessionsOfWeek(
        date,
        TRACK_ACTIVITIES.has(activity) ? trackDays : STUDY_SESSION_DAYS,
      );
      for (const { date: sessionDate, ...track } of sessions) {
        const mark = {
          activity,
          weekNum,
          isInvalid: TRACK_ACTIVITIES.has(activity) && isVoidDate(sessionDate),
          ...track,
        };
        marks[sessionDate] = [...(marks[sessionDate] ?? []), mark];
      }
    }
  }
  return marks;
}

/** 달력을 처음 열 달('YYYY-MM'). 오늘이 활동 날짜 범위 안이면 이번 달, 아니면 첫 활동 날짜의 달이다. 활동이 없으면 null. */
export function initialCalendarMonth(
  marks: Readonly<Record<string, CalendarMark[]>>,
  today: string,
): string | null {
  const dates = Object.keys(marks).sort();
  if (dates.length === 0) return null;
  const isTodayInRange = today >= dates[0] && today <= dates[dates.length - 1];
  return (isTodayInRange ? today : dates[0]).slice(0, 7);
}

/** 요약 표 한 행: 활동의 주차 범위와 첫·마지막 세션 날짜(달력에 찍히는 날짜와 같다). */
export interface ActivityRow {
  activity: SemesterActivity;
  firstWeek: number;
  lastWeek: number;
  first: string;
  last: string;
}

/**
 * 시작일을 정한 활동마다 한 행. 순서는 ACTIVITIES와 같고, 시작일이 없는 활동은 빠진다.
 * range를 주면 그 기간(방학·학기) 안의 세션만 보고, 그 기간에 세션이 없는 활동은 빠진다.
 */
export function activityRowsOf(
  marks: Readonly<Record<string, CalendarMark[]>>,
  range?: { startDate: string; endDate: string },
): ActivityRow[] {
  const dates = Object.keys(marks)
    .filter((date) => !range || (range.startDate <= date && date <= range.endDate))
    .sort();
  return ACTIVITIES.flatMap(({ value: activity }) => {
    const sessions = dates.flatMap((date) =>
      marks[date]
        .filter((mark) => mark.activity === activity && !mark.isInvalid)
        .map(({ weekNum }) => ({ date, weekNum })),
    );
    if (sessions.length === 0) return [];
    const weeks = sessions.map(({ weekNum }) => weekNum);
    return [
      {
        activity,
        firstWeek: Math.min(...weeks),
        lastWeek: Math.max(...weeks),
        first: sessions[0].date,
        last: sessions[sessions.length - 1].date,
      },
    ];
  });
}
