import { Fragment, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getHolidayPreset } from '@hyunbinseo/holidays-kr';

import type { SemesterActivity } from '@/entities/cohort/model/dto';
import type { BaseWeekday, SeasonWeek } from '@/entities/cohort/model/season';
import { trackImageOf } from '@/entities/user/model/trackImage';
import { calendarDaysOf, isoOfLocalDate, localDateOfIso } from '@/shared/lib/calendar';
import { kstDateTime } from '@/shared/lib/date';
import { HOVER_CARD_OPEN_DELAY_MS, isPointIn, trackPointerOutside } from '@/shared/lib/hoverCard';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { Tooltip } from '@/shared/ui/Tooltip';
import { getTrackFilterLabel, getTrackLabel, type Track } from '@/entities/track/model/track';

import {
  type CalendarFocus,
  type CalendarMark,
  calendarMarksOf,
  initialCalendarMonth,
} from '../model/calendarMarks';
import { commonWeeksOfForm, type ScheduleForm } from '../model/scheduleForm';
import { scrollbarTopInsetProps } from '@/shared/ui/scrollbar/scrollbarGeometry';

/** 요일 이름(Date.getDay() 순서, 0=일요일). */
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
/** 달력은 구글 달력처럼 월요일부터 시작한다. */
const FIRST_WEEKDAY = 1;
const HEADER_WEEKDAYS = [...WEEKDAYS.slice(FIRST_WEEKDAY), ...WEEKDAYS.slice(0, FIRST_WEEKDAY)];
/** 날짜 칸 열 번호 중 토·일요일 열(월요일 시작이라 마지막 두 열). 주말은 칸을 칠하지 않고 숫자만 회색으로 보인다. */
const WEEKEND_COLUMN_START = HEADER_WEEKDAYS.length - 2;

const ACTIVITY_LABEL: Record<SemesterActivity, string> = {
  BASE: 'BASE',
  ADV: 'ADV',
  STUDY_VACATION: '방학 스터디',
  STUDY_TERM: '학기 스터디',
};

/* 트랙 세션은 트랙 캐릭터(TRACK_IMAGE)로 보인다. BASE와 ADV는 같은 캐릭터이고 뒤의 둥근 네모 바탕색으로 가른다. */
/** 스터디는 아이콘 없이 월요일 칸 바탕색으로 보인다. 방학은 하늘, 학기는 분홍. */
const STUDY_CELL_BG: Partial<Record<SemesterActivity, string>> = {
  STUDY_VACATION: 'bg-sky-100',
  STUDY_TERM: 'bg-pink-100',
};
/** 앞뒤 달 날짜 칸의 스터디 바탕: 이번 달 칸보다 옅게. */
const STUDY_CELL_BG_FAINT: Partial<Record<SemesterActivity, string>> = {
  STUDY_VACATION: 'bg-sky-50',
  STUDY_TERM: 'bg-pink-50',
};
/** 그날 활동이 모두 휴강이면 칸 바탕을 회색으로 칠한다. 범례·휴강 주차 칸과 같은 색이다. */
const BREAK_CELL_BG = 'bg-slate-100';
/** 트랙 캐릭터 뒤 둥근 네모: BASE는 흰 바탕(흰 칸에서도 보이게 테두리), ADV는 검은 바탕. */
const SESSION_CHIP_BG: Partial<Record<SemesterActivity, string>> = {
  BASE: 'bg-amber-100 text-amber-900',
  ADV: 'bg-violet-100 text-violet-900',
};

/** 넓은 달력 한 줄의 가장 작은 높이: 날짜·스터디 띠·칩 2개(약 93px) 아래에 약 12px 여백을 남긴다. 화면이 낮으면 달력 안에서 스크롤된다. */
/** 날짜에서 n주 뒤(음수면 앞) 날짜. 달 경계 줄도 날짜로 비교해 '반기 전'·'반기 종료'가 빠지지 않게 한다. */
const weekAfter = (date: string, n: number): string => {
  const day = localDateOfIso(date);
  return isoOfLocalDate(new Date(day.getFullYear(), day.getMonth(), day.getDate() + n * 7));
};
const FLUID_ROW_MIN = '7.5rem';

// 달력 막대 길은 요일 머리 줄(32px) 아래에서 시작한다.
/** 요일 줄 높이(px, 2rem). 세로 막대를 그 아래에서 시작한다. */
const WEEKDAY_ROW_PX = 28;

const NAV_BTN =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-800 transition-colors hover:bg-slate-100 hover:text-slate-900';

/** 'YYYY-MM'에 달 수를 더한다. */
const shiftMonth = (month: string, delta: number): string => {
  const [year, monthIndex] = month.split('-').map(Number);
  return isoOfLocalDate(new Date(year, monthIndex - 1 + delta, 1)).slice(0, 7);
};

/** 스터디는 회차 단위로 운영해(ATT-09) 주차 번호를 보이지 않는다. BASE·ADV만 'N주차'를 붙인다. */
const weekTextOf = (m: CalendarMark) =>
  m.activity === 'STUDY_VACATION' || m.activity === 'STUDY_TERM' ? '' : ` ${m.weekNum}주차`;

// 한 반기에 여러 기수(BASE 새 기수, ADV 이전 기수)가 섞여 기수와 상관없는 부문 이름(getTrackFilterLabel)을 쓴다.
const describe = (date: string, marks: readonly CalendarMark[]) =>
  `${date} ${marks
    .map((m) =>
      m.isInvalid
        ? `${ACTIVITY_LABEL[m.activity]}${m.track ? ` ${getTrackFilterLabel(m.track)}` : ''} 휴강`
        : `${ACTIVITY_LABEL[m.activity]}${weekTextOf(m)}${m.track ? ` ${getTrackFilterLabel(m.track)}` : ''}`,
    )
    .join(', ')}`;

/** 트랙 세션 표시 하나: 넓은 달력은 '엔지 BASE' 같은 글자, 작은 달력은 바탕색 네모 안의 트랙 캐릭터. */
// 모서리 4px: 이 프로젝트의 rounded-sm(8px)은 20px 네모에 너무 둥글고 rounded-xs(2px)는 너무 각져서 값을 직접 준다.
function SessionIcon({
  activity,
  track,
  isInvalid,
  isDimmed = false,
  label,
}: {
  activity: SemesterActivity;
  track: Track;
  isInvalid: boolean;
  /** 다른 활동을 골라 볼 때 흐리게 둔다. */
  isDimmed?: boolean;
  /** 칩 글자. 있으면 활동마다 한 줄 글자, 없으면 캐릭터 네모만 보인다. */
  label?: string;
}) {
  // 글자가 있으면(넓은 달력) 캐릭터 없이 글자만 가운데에 둔다. 달력 폭이 줄어도 글자가 덜 잘린다.
  return (
    <span
      className={`inline-flex items-center justify-center rounded-[4px] ${
        label
          ? 'w-full overflow-hidden whitespace-nowrap px-1 py-0.5 text-xs font-medium'
          : 'size-4'
      } ${SESSION_CHIP_BG[activity] ?? ''} ${
        isDimmed ? 'opacity-20' : isInvalid ? 'opacity-40' : ''
      }`}
    >
      {label ? (
        // 휴강으로 열리지 않는 세션은 글자에 취소선을 긋는다.
        <span className="min-w-0">
          <FadeOverflowText text={label} className={isInvalid && !isDimmed ? 'line-through' : ''} />
        </span>
      ) : (
        <img
          src={trackImageOf(track) ?? undefined}
          alt=""
          width={12}
          height={12}
          className="size-3 object-contain"
        />
      )}
    </span>
  );
}

/** 누른 날짜의 일정 목록. 활동마다 한 줄: 색 표시, "엔지 BASE"처럼 부문·활동, 주차(휴강이면 휴강). */
function DayDetail({
  date,
  marks,
  isVoid,
  terms,
  align,
  onClose,
}: {
  date: string;
  marks: readonly CalendarMark[];
  isVoid: boolean;
  terms?: Partial<Record<SemesterActivity, number>>;
  /** 달력 양 끝 열에서 상자가 달력 밖으로 나가지 않게 붙일 쪽. */
  align: 'left' | 'center' | 'right';
  onClose: () => void;
}) {
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00`).getDay()];
  const position = {
    left: 'left-0',
    center: 'left-1/2 -translate-x-1/2',
    right: 'right-0',
  }[align];
  return (
    // 누른 날짜 칸 바로 아래에 뜨는 작은 상자.
    <section
      aria-label={`${date} 일정`}
      className={`absolute top-full z-20 mt-1 w-48 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-left text-xs shadow-md ${position}`}
    >
      <div className="mb-1 flex items-center justify-between">
        <h5 className="font-semibold tabular-nums text-slate-900">
          {Number(date.slice(5, 7))}/{Number(date.slice(8))}({weekday})
          {isVoid && <span className="ml-1.5 font-normal text-slate-500">휴강 주</span>}
        </h5>
        <button
          type="button"
          className="inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-slate-400 hover:bg-slate-100 hover:text-slate-800"
          aria-label="일정 닫기"
          onClick={onClose}
        >
          <X size={12} aria-hidden="true" />
        </button>
      </div>
      {marks.length === 0 ? (
        <p className="text-slate-500">일정 없음</p>
      ) : (
        <ul className="space-y-0.5">
          {marks.map((m) => (
            <li key={`${m.activity}-${m.track ?? ''}`} className="flex items-center gap-1.5">
              <span
                className={`inline-block size-2 shrink-0 rounded-full ${
                  (m.track ? SESSION_CHIP_BG : STUDY_CELL_BG)[m.activity] ?? ''
                }`}
                aria-hidden="true"
              />
              <span className="min-w-0 text-slate-900">
                <FadeOverflowText
                  text={`${m.track ? `${getTrackLabel(m.track, terms?.[m.activity]).replace('엔지니어링', '엔지')} ` : ''}${ACTIVITY_LABEL[m.activity]}`}
                />
              </span>
              <span className="ml-auto tabular-nums text-slate-500">
                {m.isInvalid ? '휴강' : weekTextOf(m).trim()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface SemesterCalendarProps {
  form: ScheduleForm;
  /** 처음 보일 달(`YYYY-MM`). 휴강 주차를 고르면 그 달을 보이게 한다. 바뀔 때 다시 보이려면 key도 바꾼다. */
  focusMonth?: string;
  /** 날짜를 눌러 보는 일정에 쓰는 BASE·ADV 기수. 28기부터 분석 부문을 "AI"로 쓴다. */
  terms?: Partial<Record<SemesterActivity, number>>;
  /** 고정 폭 대신 놓인 칸의 폭을 다 쓰고, 칸마다 활동을 한 줄씩(아이콘 + BASE·ADV 글자) 보인다. */
  isFluid?: boolean;
  /** 저장된 공통 주차(ATT-08). 주면 줄 왼쪽에 공통 주차 번호를 둔다. */
  weeks?: readonly SeasonWeek[] | null;
  /**
   * 골라 보는 것. 활동이면 그 활동 칸만 진하게 두고 주차 열은 그 활동의 주차를 보인다.
   * 휴강('VOID')이면 공통 주차를 보인다. 휴강은 달력 옆 활동 목록에서 정한다.
   */
  focusActivity?: CalendarFocus | null;
  /** false면 아래 범례를 그리지 않는다(활동 목록이 범례를 대신할 때). */
  hasLegend?: boolean;
  /** 마지막으로 휴강을 바꿔 본 주. 그 달로 옮긴다(form에는 바뀐 휴강을 넣어 준다). */
  previewWeek?: { startDate: string; endDate: string } | null;
  /** 저장된 반기의 BASE 부문별 요일(ATT-02). 없으면 기본 요일로 찍는다. */
  baseWeekdays?: readonly BaseWeekday[];
}

/**
 * 활동별 1주차 시작일에서 7일씩 더한 주차를 달력에 찍는다. 날짜는 화면에서 계산하고 서버 값은 시작일·휴강만 쓴다.
 * BASE·ADV는 트랙 세션 요일마다 트랙 캐릭터를 찍고, 스터디는 월요일 칸 바탕색으로 보인다. 휴강 주차는 흐리게, 날짜는 취소선으로 보인다.
 */
export function SemesterCalendar({
  form,
  focusMonth,
  terms,
  isFluid = false,
  weeks,
  focusActivity = null,
  hasLegend = true,
  previewWeek = null,
  baseWeekdays,
}: SemesterCalendarProps) {
  const hasWeekColumn = isFluid && !!weeks;
  // 글자를 보이는 달력은 활동 3줄(BASE·ADV·스터디)이 들어가는 높이로 모든 칸을 맞춘다.
  // 넓은 달력은 칸 높이를 정하지 않고, 남은 높이를 줄 수대로 나눠 스크롤 없이 한 달이 다 보이게 한다.
  // 넓은 달력은 칸을 세로로만 자른다(overflow-y: clip). 가로는 열어 두어 띠 가운데 글자('12주차 학기 스터디')가 옆 칸 위로 넘쳐 보이게 한다.
  const cellHeight = isFluid ? 'h-full min-h-0 overflow-x-visible overflow-y-clip' : 'h-14';
  const marks = calendarMarksOf(form, baseWeekdays);
  const voidWeeks = commonWeeksOfForm(form).filter((week) => week.isVoid);
  // 오늘은 한국 날짜로 본다. 서버(반기 상태·팀장 입력 열림)와 같은 날을 기준으로 해야 해외 기기에서도 하루 어긋나지 않는다.
  const today = kstDateTime().slice(0, 10);
  const firstMonth = initialCalendarMonth(marks, today);
  const [month, setMonth] = useState<string | null>(null);
  // 누른 날짜. 그날 일정을 달력 아래에 보인다. 같은 날짜를 다시 누르면 닫는다.
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // 누른 주차(공통 주차 id). 그 주에 알아야 할 일을 작은 상자로 보인다. 날짜 상자와 한 번에 하나만 연다.
  const [selectedWeekId, setSelectedWeekId] = useState<number | null>(null);
  // 활동(또는 휴강)을 새로 고르면 그 활동이 시작하는 달로 옮긴다. 고른 것을 풀면 보던 달에 그대로 둔다.
  const [shownFocus, setShownFocus] = useState(focusActivity);
  if (focusActivity !== shownFocus) {
    setShownFocus(focusActivity);
    const start =
      focusActivity === 'VOID'
        ? voidWeeks[0]?.startDate
        : focusActivity &&
          Object.keys(marks)
            .sort()
            .find((date) => marks[date].some((m) => m.activity === focusActivity));
    if (start) setMonth(start.slice(0, 7));
  }
  const [shownPreview, setShownPreview] = useState(previewWeek);
  if (previewWeek !== shownPreview) {
    setShownPreview(previewWeek);
    if (previewWeek) setMonth(previewWeek.startDate.slice(0, 7));
  }
  const shownMonth = month ?? focusMonth ?? firstMonth;
  // 넓은 달력은 키보드 ←·→로 이전·다음 달로 옮긴다. 글을 쓰는 칸이나 다른 단추 조합에서는 가로채지 않는다.
  useEffect(() => {
    if (!isFluid || !shownMonth) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]'))
        return;
      // 포커스가 달력 밖의 다른 요소(목록 단추 등)에 있으면 그 요소의 화살표 키를 가로채지 않는다.
      if (target && target !== document.body && !boxRef.current?.contains(target)) return;
      event.preventDefault();
      setMonth(shiftMonth(shownMonth, event.key === 'ArrowLeft' ? -1 : 1));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFluid, shownMonth]);
  // 휴강 칸을 누르면 그 주가 든 달로 옮기고, 그 주 줄이 화면 밖이면 보이는 곳까지 스크롤한다.
  const boxRef = useRef<HTMLDivElement>(null);
  const previewStart = previewWeek?.startDate;
  // 같은 주로는 한 번만 옮긴다. 다른 달을 보다 돌아와도 다시 스크롤하지 않는다.
  const scrolledPreview = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!previewStart || scrolledPreview.current === previewStart) return;
    const row = boxRef.current?.querySelector(`[data-date="${previewStart}"]`);
    if (!row) return;
    scrolledPreview.current = previewStart;
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block: 'nearest', behavior: isReduced ? 'auto' : 'smooth' });
  }, [previewStart, shownMonth]);
  // 보이는 해의 공휴일: 'YYYY-MM-DD' → 이름 목록. 라이브러리에 그해 자료가 없으면(RangeError) 공휴일 없이 보인다.
  const shownYear = shownMonth?.slice(0, 4);
  const [holidays, setHolidays] = useState<{
    year: string;
    names: Readonly<Record<string, readonly string[]>>;
  } | null>(null);
  useEffect(() => {
    if (!shownYear) return;
    let isStale = false;
    getHolidayPreset(shownYear)
      .catch(() => ({}))
      .then((names) => {
        if (!isStale) setHolidays({ year: shownYear, names });
      });
    return () => {
      isStale = true;
    };
  }, [shownYear]);
  const holidayNamesOf = (date: string): readonly string[] | undefined =>
    holidays?.year === date.slice(0, 4) ? holidays.names[date] : undefined;
  if (!shownMonth) return null;

  const [year, monthNumber] = shownMonth.split('-').map(Number);
  const days = calendarDaysOf(year, monthNumber - 1, FIRST_WEEKDAY);
  // 넓은 달력에서 그리는 줄 수: 전부 다른 달인 줄은 그리지 않는다(5~6줄). 줄 높이는 모두 같다.
  const shownRowCount = Array.from({ length: days.length / HEADER_WEEKDAYS.length }, (_, row) =>
    days.slice(row * HEADER_WEEKDAYS.length, (row + 1) * HEADER_WEEKDAYS.length),
  ).filter((week) => week.some((day) => day.slice(0, 7) === shownMonth)).length;

  return (
    <div
      ref={boxRef}
      data-calendar-box
      className={
        isFluid
          ? 'relative flex min-h-0 w-full min-w-0 flex-1 flex-col pb-4'
          : 'w-full @min-[42rem]:w-[18rem] @min-[51rem]:w-[22rem]'
      }
    >
      {/* 작은 달력은 Apple 캘린더처럼 달 제목은 왼쪽, 이동 버튼은 오른쪽에 모은다.
          넓은 달력은 이전·다음 버튼을 양 끝에, 달 제목을 가운데에 둔다(순서만 바꿔 키보드 이동 순서는 같다). */}
      <div className={`mb-2 flex items-center justify-between gap-2 ${isFluid ? '' : 'pl-1'}`}>
        <span
          className={`text-base font-semibold tabular-nums text-slate-900 ${isFluid ? 'order-2' : ''}`}
          aria-live="polite"
        >
          {year}년 {monthNumber}월
        </span>
        <div className={isFluid ? 'contents' : 'flex items-center gap-0.5'}>
          <button
            type="button"
            className={`${NAV_BTN} ${isFluid ? 'order-1' : ''}`}
            aria-label="이전 달"
            onClick={() => setMonth(shiftMonth(shownMonth, -1))}
          >
            <ChevronLeft size={20} strokeWidth={2.25} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${NAV_BTN} ${isFluid ? 'order-3' : ''}`}
            aria-label="다음 달"
            onClick={() => setMonth(shiftMonth(shownMonth, 1))}
          >
            <ChevronRight size={20} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 가로 칸 사이를 띄우지 않아 휴강 주(월~일)가 한 줄의 회색 띠로 이어진다. */}
      {/* 스크롤 막대(FloatingScrollbars)는 요일 줄 아래에서 시작한다. */}
      <div
        {...scrollbarTopInsetProps(WEEKDAY_ROW_PX)}
        className={`grid ${hasWeekColumn ? 'grid-cols-[4rem_repeat(7,minmax(0,1fr))]' : 'grid-cols-[repeat(7,minmax(0,1fr))]'} gap-y-1 text-center text-sm ${
          // 넓은 달력은 페이지가 아니라 달력 안에서만 스크롤한다. 달이 바뀌거나 주로 옮겨 가도 옆 목록·페이지는 움직이지 않는다.
          isFluid ? `min-h-0 flex-1 overflow-y-auto` : ''
        }`}
        style={
          isFluid
            ? { gridTemplateRows: `auto repeat(${shownRowCount}, minmax(${FLUID_ROW_MIN}, 1fr))` }
            : undefined
        }
      >
        {hasWeekColumn && (
          <span
            className={`mr-2 self-center text-xs text-slate-500 ${isFluid ? `sticky top-0 z-20 self-stretch bg-white py-1` : ''}`}
          >
            주차
          </span>
        )}
        {HEADER_WEEKDAYS.map((day) => (
          <span
            key={day}
            className={`py-1 text-slate-500 ${isFluid ? `sticky top-0 z-20 bg-white` : ''}`}
          >
            {day}
          </span>
        ))}
        {days.map((date, index) => {
          const isOtherMonth = date.slice(0, 7) !== shownMonth;
          // 한 줄 전체가 다른 달이면 날짜를 보이지 않는다. 줄은 그대로 두어 달력 높이(6줄)가 달마다 바뀌지 않게 한다.
          const rowStart = index - (index % HEADER_WEEKDAYS.length);
          const isOtherMonthRow = days
            .slice(rowStart, rowStart + HEADER_WEEKDAYS.length)
            .every((day) => day.slice(0, 7) !== shownMonth);
          // 칸이 높은 달력은 빈 줄이 범례를 멀리 밀어내므로 그리지 않는다(달마다 5~6줄).
          if (isFluid && isOtherMonthRow) return null;
          // 휴강은 공통 주차(월~일) 단위라 그 주 전체를 회색 띠로 보인다. 다른 달 날짜 칸도 칠해 띠가 끊기지 않게 하고, 양 끝만 둥글게 한다.
          const isVoidDay = voidWeeks.some(
            (week) => week.startDate <= date && date <= week.endDate,
          );
          // 작은 달력은 휴강(휴동) 주 칸 전체를 회색으로 칠한다. 넓은 달력은 칸을 칠하지 않고 스터디 띠 아래에 '휴강' 띠 한 줄만 둔다.
          const paintsVoid = isVoidDay && !isFluid;
          const weekday = index % HEADER_WEEKDAYS.length;
          // 앞뒤 달 날짜도 그 줄이 보이면 세션을 흐리게 찍는다. 줄 전체가 다른 달이면 찍지 않는다.
          const dayMarks = isOtherMonthRow ? [] : (marks[date] ?? []);
          const isAllInvalid =
            !isFluid && dayMarks.length > 0 && dayMarks.every((m) => m.isInvalid);
          const study = dayMarks.find((m) => !m.track);
          // 글자를 보이는 달력은 스터디를 그 주(월~일) 한 줄 전체에 이어진 띠로 보인다. 날짜 칸마다 띠 한 토막씩 그린다.
          const rowStudies = isOtherMonthRow
            ? []
            : days.slice(rowStart, rowStart + HEADER_WEEKDAYS.length).flatMap((day) =>
                (marks[day] ?? [])
                  .filter((m) => !m.track)
                  // 스터디 날이 앞뒤 달이면 그 주 띠 전체를 연하게 칠한다(칩과 같이 그 달 일정이 아님).
                  .map((m) => ({ ...m, isOtherMonth: day.slice(0, 7) !== shownMonth })),
              );
          // 글자를 보이는 달력은 스터디도 칸 바탕 대신 한 줄로 보인다.
          const isLabeled = isFluid;
          const studyBg =
            !isLabeled &&
            study &&
            (isOtherMonth ? STUDY_CELL_BG_FAINT : STUDY_CELL_BG)[study.activity];
          // 휴강 주 안의 스터디 칸: 회색 띠 안에 스터디 색 상자를 둔다.
          const hasStudyBox = !isLabeled && paintsVoid && study !== undefined;
          const isWeekend = weekday >= WEEKEND_COLUMN_START;
          // 이번 달 날짜만 공휴일을 빨갛게 보인다. 앞뒤 달 날짜는 흐린 회색 그대로다.
          const holidayNames = isOtherMonth ? undefined : holidayNamesOf(date);
          const dayNumberText = (
            <span
              className={`inline-flex w-10 justify-center tabular-nums ${
                isOtherMonthRow
                  ? 'text-transparent'
                  : isOtherMonth
                    ? 'text-slate-300'
                    : holidayNames
                      ? 'text-red-600'
                      : isWeekend || isAllInvalid || (paintsVoid && !hasStudyBox)
                        ? 'text-slate-500'
                        : 'text-slate-900'
              }`}
            >
              {/* 오늘 동그라미(28px)는 글자 뒤에 겹쳐 그려(absolute) 글자 줄(20px) 높이를 바꾸지 않는다. 바꾸면 그 칸의 스터디 띠만 아래로 밀린다. */}
              {date === today && !isOtherMonth ? (
                <span className="relative inline-flex justify-center font-semibold text-white">
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500"
                  />
                  <span className="relative">{Number(date.slice(8))}</span>
                  <span className="sr-only">(오늘)</span>
                </span>
              ) : holidayNames ? (
                // 공휴일 상자가 뜬 동안 숫자에 옅은 빨간 바탕을 깐다. 바탕은 숫자 폭에 맞춰 주차 번호 칸과 같은 여백(px-1.5 py-0.5)으로 두고, 위아래 여백만큼 당겨 줄 높이는 그대로 둔다.
                <span className="-my-0.5 rounded-sm px-1.5 py-0.5 in-data-open:bg-red-50">
                  {Number(date.slice(8))}
                </span>
              ) : (
                Number(date.slice(8))
              )}
              {holidayNames && <span className="sr-only">({holidayNames.join(', ')})</span>}
            </span>
          );
          // 공휴일은 마우스를 올리면 이름을 보인다.
          const dayNumber = holidayNames ? (
            <Tooltip
              label={holidayNames.join(', ')}
              // 글자를 보이는 달력은 날짜 칸을 눌러도 일정 상자가 없으니, 공휴일 상자를 눌러 고정한다(주차 요약과 같다).
              isPinnable={isFluid}
              className={isFluid ? 'cursor-pointer' : ''}
              card={
                <>
                  <span className="mb-1 block font-semibold tabular-nums">
                    {Number(date.slice(5, 7))}월 {Number(date.slice(8))}일 공휴일
                  </span>
                  <span className="block space-y-0.5">
                    {holidayNames.map((name) => (
                      <span key={name} className="flex items-center gap-1.5">
                        <span
                          className="inline-block size-2 shrink-0 rounded-full bg-red-500"
                          aria-hidden="true"
                        />
                        {name}
                      </span>
                    ))}
                  </span>
                </>
              }
            >
              {dayNumberText}
            </Tooltip>
          ) : (
            dayNumberText
          );
          return (
            <Fragment key={date}>
              {hasWeekColumn && weekday === 0 && (
                <WeekNoCell
                  week={weeks?.find((week) => week.startDate === date)}
                  weeks={weeks ?? []}
                  // 공통 주차가 없는 줄: 방학과 학기 사이 빈 주(ATT-03)는 '쉬는 주'.
                  // 반기 앞뒤는 반기와 맞닿은 한 줄에만 '반기 전'·'반기 종료'를 적고 그 밖은 비운다.
                  noWeekLabel={
                    !weeks?.length || weeks.some((week) => week.startDate === date)
                      ? null
                      : date < weeks[0].startDate
                        ? weekAfter(date, 1) === weeks[0].startDate
                          ? '반기 전'
                          : null
                        : date > weeks[weeks.length - 1].startDate
                          ? weekAfter(date, -1) === weeks[weeks.length - 1].startDate
                            ? '반기 종료'
                            : null
                          : '쉬는 주'
                  }
                  focusActivity={focusActivity === 'VOID' ? null : focusActivity}
                  selectedWeekId={selectedWeekId}
                  onSelect={(weekId) => {
                    setSelectedDate(null);
                    setSelectedWeekId((prev) => (prev === weekId ? null : weekId));
                  }}
                />
              )}
              {/* 휴강 주는 칸 전체를 회색 띠로 칠한다. 휴강 주는 모든 활동이 번호 없이 건너뛰어(ATT-08) 그 주에는 일정이 없다. */}
              <div
                data-date={date}
                className={`relative ${cellHeight} w-full ${
                  paintsVoid
                    ? `${BREAK_CELL_BG} ${weekday === 0 ? 'rounded-l-md' : ''} ${
                        weekday === HEADER_WEEKDAYS.length - 1 ? 'rounded-r-md' : ''
                      } ${hasStudyBox ? 'p-1' : ''}`
                    : ''
                }`}
              >
                {/* 넓은 달력은 칸에 활동 이름이 다 보여 날짜를 눌러 볼 것이 없다. 칸을 단추로 두지 않아 누르거나 올려도 칸이 칠해지지 않는다.
                    작은 달력(아이콘만)은 칸을 눌러 그날 일정을 본다. */}
                {isFluid ? (
                  <div className="flex h-full w-full flex-col items-center justify-start gap-1 pb-1 pt-1">
                    {/* 스터디는 날짜 숫자 줄에 말풍선을 붙인다. 아이콘 말풍선과 겹치지 않게 아이콘 줄과 나눈다. */}
                    {study && !isLabeled ? (
                      <Tooltip label={ACTIVITY_LABEL[study.activity]} side="top">
                        {dayNumber}
                      </Tooltip>
                    ) : (
                      dayNumber
                    )}
                    {isFluid &&
                      rowStudies.map((rowStudy) => (
                        <span
                          key={rowStudy.activity}
                          aria-hidden="true"
                          className={`flex h-6 shrink-0 items-center self-stretch text-xs font-medium tracking-tight ${
                            rowStudy.isOtherMonth ? 'text-slate-400' : 'text-slate-700'
                          } ${
                            (rowStudy.isOtherMonth ? STUDY_CELL_BG_FAINT : STUDY_CELL_BG)[
                              rowStudy.activity
                            ] ?? ''
                          } ${weekday === 0 ? 'ml-1 rounded-l-[4px]' : ''} ${weekday === 3 ? 'justify-center' : ''} ${
                            weekday === HEADER_WEEKDAYS.length - 1 ? 'mr-1 rounded-r-[4px]' : ''
                          } ${
                            focusActivity !== null && focusActivity !== rowStudy.activity
                              ? 'opacity-20'
                              : rowStudy.isInvalid
                                ? 'opacity-40'
                                : ''
                          }`}
                        >
                          {/* 글자는 가운데(목요일) 토막에만 쓰고 양옆 토막 위로 넘치게 둔다. 띠 양 끝 여백이 같아 띠 전체의 가운데가 된다. */}
                          {weekday === 3 && (
                            <span className="relative z-10 whitespace-nowrap">
                              {rowStudy.activity === 'STUDY_VACATION'
                                ? '방학 스터디'
                                : '학기 스터디'}
                            </span>
                          )}
                        </span>
                      ))}
                    {isFluid && isVoidDay && !isOtherMonthRow && (
                      <span
                        aria-hidden="true"
                        className={`flex h-6 shrink-0 items-center self-stretch text-xs font-medium tracking-tight text-slate-500 ${BREAK_CELL_BG} ${
                          weekday === 0 ? 'ml-1 rounded-l-[4px]' : ''
                        } ${weekday === 3 ? 'justify-center' : ''} ${
                          weekday === HEADER_WEEKDAYS.length - 1 ? 'mr-1 rounded-r-[4px]' : ''
                        } ${
                          focusActivity !== null &&
                          focusActivity !== 'VOID' &&
                          focusActivity !== 'BASE' &&
                          focusActivity !== 'ADV'
                            ? 'opacity-20'
                            : ''
                        }`}
                      >
                        {weekday === 3 && (
                          <span className="relative z-10 whitespace-nowrap">휴강</span>
                        )}
                      </span>
                    )}
                    <span
                      className={`flex ${isFluid ? 'w-full flex-col gap-0.5 px-1' : 'gap-0.5'} ${isOtherMonth ? 'opacity-40' : ''}`}
                      aria-hidden="true"
                    >
                      {/* 아이콘마다 공용 말풍선을 붙여 '활동 트랙'(예: 'BASE 엔지니어링')을 보인다. 주차는 칸의 숨긴 글자(sr-only)에 남긴다. */}
                      {dayMarks.map(
                        ({ activity, track, isInvalid }) =>
                          track &&
                          // 글자를 보이는 달력은 말풍선을 붙이지 않는다.
                          (isLabeled ? (
                            <SessionIcon
                              key={activity}
                              activity={activity}
                              track={track}
                              isInvalid={isInvalid}
                              isDimmed={
                                focusActivity !== null &&
                                focusActivity !== 'VOID' &&
                                focusActivity !== activity
                              }
                              // 칸이 넓으니 부문까지 쓴다(예: '엔지 ADV'). 날짜 상세와 같은 줄임말.
                              label={`${getTrackLabel(track, terms?.[activity]).replace('엔지니어링', '엔지')} ${ACTIVITY_LABEL[activity]}`}
                            />
                          ) : (
                            <Tooltip
                              key={activity}
                              label={`${ACTIVITY_LABEL[activity]} ${getTrackFilterLabel(track)}`}
                              side="top"
                            >
                              <SessionIcon
                                activity={activity}
                                track={track}
                                isInvalid={isInvalid}
                              />
                            </Tooltip>
                          )),
                      )}
                    </span>
                    {/* 아이콘·말풍선은 화면 낭독기에 닿지 않으므로 활동·주차·트랙을 숨긴 글자로 읽힌다. */}
                    {dayMarks.length > 0 && (
                      <span className="sr-only">{describe(date, dayMarks)}</span>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isOtherMonthRow}
                    // 날짜 칸 42개를 Tab이 하나씩 거치지 않게 한다.
                    tabIndex={-1}
                    aria-pressed={selectedDate === date}
                    onClick={() => {
                      setSelectedWeekId(null);
                      setSelectedDate((prev) => (prev === date ? null : date));
                    }}
                    className={`flex h-full w-full cursor-pointer flex-col items-center justify-start gap-1 rounded-md transition-colors disabled:cursor-default ${
                      selectedDate === date ? 'bg-slate-100' : 'hover:bg-slate-100/70'
                    } ${isFluid ? 'pb-1' : ''} ${hasStudyBox ? '' : 'pt-1'} ${
                      hasStudyBox
                        ? (studyBg ?? '')
                        : paintsVoid
                          ? ''
                          : isAllInvalid
                            ? BREAK_CELL_BG
                            : study && !study.isInvalid
                              ? (studyBg ?? '')
                              : ''
                    }`}
                  >
                    {/* 스터디는 날짜 숫자 줄에 말풍선을 붙인다. 아이콘 말풍선과 겹치지 않게 아이콘 줄과 나눈다. */}
                    {study && !isLabeled ? (
                      <Tooltip label={ACTIVITY_LABEL[study.activity]} side="top">
                        {dayNumber}
                      </Tooltip>
                    ) : (
                      dayNumber
                    )}
                    {isFluid &&
                      rowStudies.map((rowStudy) => (
                        <span
                          key={rowStudy.activity}
                          aria-hidden="true"
                          className={`flex h-6 shrink-0 items-center self-stretch text-xs font-medium tracking-tight ${
                            rowStudy.isOtherMonth ? 'text-slate-400' : 'text-slate-700'
                          } ${
                            (rowStudy.isOtherMonth ? STUDY_CELL_BG_FAINT : STUDY_CELL_BG)[
                              rowStudy.activity
                            ] ?? ''
                          } ${weekday === 0 ? 'ml-1 rounded-l-[4px]' : ''} ${weekday === 3 ? 'justify-center' : ''} ${
                            weekday === HEADER_WEEKDAYS.length - 1 ? 'mr-1 rounded-r-[4px]' : ''
                          } ${
                            focusActivity !== null && focusActivity !== rowStudy.activity
                              ? 'opacity-20'
                              : rowStudy.isInvalid
                                ? 'opacity-40'
                                : ''
                          }`}
                        >
                          {/* 글자는 가운데(목요일) 토막에만 쓰고 양옆 토막 위로 넘치게 둔다. 띠 양 끝 여백이 같아 띠 전체의 가운데가 된다. */}
                          {weekday === 3 && (
                            <span className="relative z-10 whitespace-nowrap">
                              {rowStudy.activity === 'STUDY_VACATION'
                                ? '방학 스터디'
                                : '학기 스터디'}
                            </span>
                          )}
                        </span>
                      ))}
                    {isFluid && isVoidDay && !isOtherMonthRow && (
                      <span
                        aria-hidden="true"
                        className={`flex h-6 shrink-0 items-center self-stretch text-xs font-medium tracking-tight text-slate-500 ${BREAK_CELL_BG} ${
                          weekday === 0 ? 'ml-1 rounded-l-[4px]' : ''
                        } ${weekday === 3 ? 'justify-center' : ''} ${
                          weekday === HEADER_WEEKDAYS.length - 1 ? 'mr-1 rounded-r-[4px]' : ''
                        } ${
                          focusActivity !== null &&
                          focusActivity !== 'VOID' &&
                          focusActivity !== 'BASE' &&
                          focusActivity !== 'ADV'
                            ? 'opacity-20'
                            : ''
                        }`}
                      >
                        {weekday === 3 && (
                          <span className="relative z-10 whitespace-nowrap">휴강</span>
                        )}
                      </span>
                    )}
                    <span
                      className={`flex ${isFluid ? 'w-full flex-col gap-0.5 px-1' : 'gap-0.5'} ${isOtherMonth ? 'opacity-40' : ''}`}
                      aria-hidden="true"
                    >
                      {/* 아이콘마다 공용 말풍선을 붙여 '활동 트랙'(예: 'BASE 엔지니어링')을 보인다. 주차는 칸의 숨긴 글자(sr-only)에 남긴다. */}
                      {dayMarks.map(
                        ({ activity, track, isInvalid }) =>
                          track &&
                          // 글자를 보이는 달력은 말풍선을 붙이지 않는다.
                          (isLabeled ? (
                            <SessionIcon
                              key={activity}
                              activity={activity}
                              track={track}
                              isInvalid={isInvalid}
                              isDimmed={
                                focusActivity !== null &&
                                focusActivity !== 'VOID' &&
                                focusActivity !== activity
                              }
                              // 칸이 넓으니 부문까지 쓴다(예: '엔지 ADV'). 날짜 상세와 같은 줄임말.
                              label={`${getTrackLabel(track, terms?.[activity]).replace('엔지니어링', '엔지')} ${ACTIVITY_LABEL[activity]}`}
                            />
                          ) : (
                            <Tooltip
                              key={activity}
                              label={`${ACTIVITY_LABEL[activity]} ${getTrackFilterLabel(track)}`}
                              side="top"
                            >
                              <SessionIcon
                                activity={activity}
                                track={track}
                                isInvalid={isInvalid}
                              />
                            </Tooltip>
                          )),
                      )}
                    </span>
                    {/* 아이콘·말풍선은 화면 낭독기에 닿지 않으므로 활동·주차·트랙을 숨긴 글자로 읽힌다. */}
                    {dayMarks.length > 0 && (
                      <span className="sr-only">{describe(date, dayMarks)}</span>
                    )}
                  </button>
                )}
                {selectedDate === date && (
                  <DayDetail
                    date={date}
                    marks={dayMarks}
                    isVoid={isVoidDay}
                    terms={terms}
                    align={
                      weekday === 0
                        ? 'left'
                        : weekday === HEADER_WEEKDAYS.length - 1
                          ? 'right'
                          : 'center'
                    }
                    onClose={() => setSelectedDate(null)}
                  />
                )}
              </div>
            </Fragment>
          );
        })}
      </div>

      {/* 범례는 활동 색과 휴강만 둔다. 트랙·요일은 칸에 마우스를 올리면 말풍선으로 보인다. */}
      {hasLegend && (
        <ul
          className={`${isFluid ? 'mt-5 justify-end pr-1' : 'mt-2'} flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600`}
        >
          {(['BASE', 'ADV'] as const).map((activity) => (
            <li key={activity} className="flex items-center gap-1">
              <span className={`inline-block size-3 rounded-sm ${SESSION_CHIP_BG[activity]}`} />
              {activity}
            </li>
          ))}
          {(['STUDY_VACATION', 'STUDY_TERM'] as const).map((activity) => (
            <li key={activity} className="flex items-center gap-1">
              <span className={`inline-block size-3 rounded-sm ${STUDY_CELL_BG[activity]}`} />
              {ACTIVITY_LABEL[activity]}
            </li>
          ))}
          <li className="flex items-center gap-1">
            <span className={`inline-block size-3 rounded-sm ${BREAK_CELL_BG}`} />
            휴강
          </li>
        </ul>
      )}
    </div>
  );
}

interface WeekNoCellProps {
  /** 그 줄(월요일 시작)의 공통 주차. 반기 밖 줄이면 없다. */
  week: SeasonWeek | undefined;
  /** 반기 전체 공통 주차. 시작·마지막 주를 가리는 데 쓴다. */
  weeks: readonly SeasonWeek[];
  /** 공통 주차가 없는 줄에 적을 말('반기 전', '쉬는 주', '반기 종료'). 주차가 있으면 null. */
  noWeekLabel: string | null;
  /** 고른 활동. 있으면 공통 주차 대신 그 활동의 주차를 보인다(휴강 주는 건너뛰어 센다). */
  focusActivity: SemesterActivity | null;
  selectedWeekId: number | null;
  onSelect: (weekId: number) => void;
}

/** 달력 줄 왼쪽의 주차 번호. 휴강 주는 '휴강'으로 보인다. 누르면 그 주에 알아야 할 일을 작은 상자로 보인다. */
function WeekNoCell({
  week,
  weeks,
  noWeekLabel,
  focusActivity,
  selectedWeekId,
  onSelect,
}: WeekNoCellProps) {
  // 열 오른쪽 선은 줄 사이 간격(gap-y-1)까지 늘려 위아래로 끊기지 않게 한다.
  const column = 'relative -mb-1 mr-2 flex justify-center border-r border-slate-200';
  const isOpen = week !== undefined && selectedWeekId === week.weekId;
  // 요약 상자가 열린 동안 이 칸(번호·상자) 밖을 누르면 닫는다.
  const cellRef = useRef<HTMLDivElement>(null);
  // 번호에 마우스를 올려도 요약을 보인다(번호에서 빼면 바로 닫는다). 칸 전체가 아니라 번호에만 반응한다.
  // 올려서 뜬 상자는 마우스를 받지 않아, 아래 줄 번호를 가려도 그 번호에 올리면 그 주 요약이 뜬다.
  const [isHovered, setIsHovered] = useState(false);
  // 키보드 포커스로 연 요약은 마우스가 지나가도 닫지 않고 포커스가 떠날 때(또는 Esc) 닫는다.
  const [isKeyFocused, setIsKeyFocused] = useState(false);
  const hoverTimer = useRef<number | undefined>(undefined);
  // 상자를 보이려고 달력이 스크롤되면 번호가 마우스 밑에서 빠진다. 그때 마우스가 상자 위에 있으면,
  // 상자와 번호 밖으로 나갈 때까지 열어 둔다(상자는 마우스를 받지 않아 좌표로 본다).
  const stopTrackingRef = useRef<(() => void) | undefined>(undefined);
  const stopTracking = () => {
    stopTrackingRef.current?.();
    stopTrackingRef.current = undefined;
  };
  useEffect(
    () => () => {
      window.clearTimeout(hoverTimer.current);
      stopTracking();
    },
    [],
  );
  const hoverHandlers = {
    onMouseEnter: () => {
      window.clearTimeout(hoverTimer.current);
      stopTracking();
      hoverTimer.current = window.setTimeout(() => setIsHovered(true), HOVER_CARD_OPEN_DELAY_MS);
    },
    onMouseLeave: (event: React.MouseEvent<HTMLButtonElement>) => {
      window.clearTimeout(hoverTimer.current);
      const box = cellRef.current?.querySelector('section');
      if (!isPointIn(box, event.clientX, event.clientY)) {
        setIsHovered(false);
        return;
      }
      const button = event.currentTarget;
      stopTracking();
      stopTrackingRef.current = trackPointerOutside(
        () => [box, button],
        () => setIsHovered(false),
      );
    },
    // 키보드로 온 포커스는 마우스를 올린 것처럼 바로 띄운다(Tooltip과 같다). 마우스로 누른 포커스는 고정(onClick)에 맡긴다.
    onFocus: (event: React.FocusEvent<HTMLButtonElement>) => {
      if (!event.currentTarget.matches(':focus-visible')) return;
      setIsKeyFocused(true);
    },
    onBlur: () => {
      window.clearTimeout(hoverTimer.current);
      setIsKeyFocused(false);
      setIsHovered(false);
    },
  };
  useEffect(() => {
    if (!isOpen || !week) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!cellRef.current?.contains(event.target as Node)) onSelect(week.weekId);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen, week, onSelect]);
  // 열린 요약(눌러서 연 것·올려서 뜬 것 모두)은 Esc로 닫는다.
  const isShown = isOpen || isHovered || isKeyFocused;
  useEffect(() => {
    if (!isShown || !week) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      window.clearTimeout(hoverTimer.current);
      setIsHovered(false);
      setIsKeyFocused(false);
      if (isOpen) onSelect(week.weekId);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isShown, isOpen, week, onSelect]);
  if (!week)
    return noWeekLabel ? (
      <div className={column}>
        <span className="mt-1.5 h-fit whitespace-nowrap py-0.5 text-[11px] leading-4 text-slate-400">
          {noWeekLabel}
        </span>
      </div>
    ) : (
      <span aria-hidden="true" className={column} />
    );
  // 스터디를 고르면 공통 주차 번호를 그대로 보인다. 휴강은 BASE·ADV 세션에만 해당한다.
  const isStudy = focusActivity === 'STUDY_VACATION' || focusActivity === 'STUDY_TERM';
  const shownNo = focusActivity && !isStudy ? week.activityWeekNos[focusActivity] : week.weekNo;
  const isVoidShown = week.isVoid && !isStudy;
  const label = isVoidShown ? '휴강' : (shownNo?.toString() ?? '');
  // 날짜 숫자보다 한 단계 작은 글자로 두고, 세로 가운데를 날짜 숫자 줄에 맞춘다. 오른쪽 선이 달력과 주차 열을 나눈다.
  const tag = `mt-1.5 h-fit cursor-pointer whitespace-nowrap rounded-sm px-1.5 py-0.5 tabular-nums hover:bg-slate-100 ${
    isVoidShown ? 'text-[11px] leading-4 text-slate-400' : 'text-xs text-slate-500'
  } ${selectedWeekId === week.weekId ? 'bg-slate-100 text-slate-900' : ''}`;
  return (
    <div ref={cellRef} className={column}>
      <button
        type="button"
        className={tag}
        aria-expanded={selectedWeekId === week.weekId}
        // 보이는 글자(활동 주차 번호·휴강)로 시작해야 음성 입력으로 부를 수 있다(WCAG 2.5.3).
        aria-label={`${label || '쉬는 주'} 공통 ${week.weekNo}주차 요약`}
        onClick={() => onSelect(week.weekId)}
        {...hoverHandlers}
      >
        {label}
      </button>
      {isShown && (
        <WeekDetail
          week={week}
          weeks={weeks}
          isPinned={isOpen}
          onClose={() => {
            setIsHovered(false);
            if (isOpen) onSelect(week.weekId);
          }}
        />
      )}
    </div>
  );
}

/** 공통 주차 하나에서 챙길 일만 한 줄씩: 기간의 시작·끝, 활동의 시작·마지막, 휴강, ADV 출결 제출 시작. 평소 주차 번호는 달력에 있으니 다시 쓰지 않는다. */
function WeekDetail({
  week,
  weeks,
  isPinned,
  onClose,
}: {
  week: SeasonWeek;
  weeks: readonly SeasonWeek[];
  /** 눌러서 연 상자. 아니면(마우스만 올림) 마우스를 받지 않는다. */
  isPinned: boolean;
  onClose: () => void;
}) {
  // 상자가 달력 아래로 잘리면 보이는 만큼만 부드럽게 스크롤한다. 열릴 때 한 번만 한다.
  const boxRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    boxRef.current?.scrollIntoView({ block: 'nearest', behavior: isReduced ? 'auto' : 'smooth' });
  }, []);
  const periodName = week.periodType === 'VACATION' ? '방학' : '학기';
  const samePeriod = weeks.filter((w) => w.periodType === week.periodType);
  const PLAIN_DOT = 'bg-slate-300';
  const items: { text: string; dot: string }[] = [];
  if (samePeriod[0]?.weekId === week.weekId)
    items.push({ text: `${periodName} 시작`, dot: PLAIN_DOT });
  if (samePeriod.at(-1)?.weekId === week.weekId)
    items.push({ text: `${periodName} 마지막 주`, dot: PLAIN_DOT });
  if (week.isVoid) items.push({ text: '휴강 (BASE, ADV 쉼)', dot: 'bg-slate-400' });
  for (const activity of Object.keys(ACTIVITY_LABEL) as SemesterActivity[]) {
    const no = week.activityWeekNos[activity];
    if (no === null) continue;
    const isTrack = activity === 'BASE' || activity === 'ADV';
    const last = Math.max(...weeks.map((w) => w.activityWeekNos[activity] ?? 0));
    const dot = (isTrack ? SESSION_CHIP_BG : STUDY_CELL_BG)[activity] ?? PLAIN_DOT;
    const name = ACTIVITY_LABEL[activity];
    if (no === 1) items.push({ text: `${name} 시작`, dot });
    else if (no === last) items.push({ text: `${name} 마지막 주`, dot });
  }
  if (week.isAdvLeaderEntryStart)
    items.push({ text: 'ADV 출결 제출 시작', dot: SESSION_CHIP_BG.ADV ?? PLAIN_DOT });
  return (
    <section
      ref={boxRef}
      aria-label={`공통 ${week.weekNo}주차 요약`}
      className={`absolute left-0 top-8 z-20 w-48 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-left text-xs shadow-md ${
        isPinned ? '' : 'pointer-events-none'
      }`}
    >
      <div className="mb-1 flex items-center justify-between">
        <h5 className="font-semibold tabular-nums text-slate-900">
          {periodName} {week.periodWeekNo}주차
        </h5>
        {isPinned && (
          <button
            type="button"
            className="inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-slate-400 hover:bg-slate-100 hover:text-slate-800"
            aria-label="주차 요약 닫기"
            onClick={onClose}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-slate-500">챙길 일정 없음</p>
      ) : (
        <ul className="space-y-0.5">
          {items.map(({ text, dot }) => (
            <li key={text} className="flex items-center gap-1.5 text-slate-900">
              <span
                className={`inline-block size-2 shrink-0 rounded-full ${dot}`}
                aria-hidden="true"
              />
              {text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
