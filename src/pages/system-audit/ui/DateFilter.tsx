import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

import { isoDateOf } from '@/shared/lib/date';
import { BRAND_SELECTED } from '@/shared/ui/modalStyles';

import { calendarGridOf, dateOfIso } from '../model/calendar';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const NAV_BTN =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900';
const FOOTER_BTN =
  'h-7 cursor-pointer rounded-sm px-2 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900';

interface DateFilterProps {
  /** 'YYYY-MM-DD' 또는 빈 문자열(날짜로 거르지 않음). */
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
}

/**
 * 표 위 도구 줄의 날짜 필터. 권한 필터(FilterDropdown)와 같은 버튼을 누르면 달력이 열리고, 하루를 고르면 닫힌다.
 * 브라우저 기본 달력은 모양을 바꿀 수 없어 직접 그린다. 바깥으로 포커스가 나가거나 Escape를 누르면 닫힌다.
 * 화면을 막지 않는 펼침 달력이라 aria-modal과 포커스 가두기는 두지 않는다(팝업 규칙 R12-11·12는 모달 창 대상).
 */
export function DateFilter({ value, onChange, ariaLabel }: DateFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isAlignedLeft, setIsAlignedLeft] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const today = isoDateOf(new Date());
  const [shown, setShown] = useState(() => dateOfIso(value || today));
  const year = shown.getFullYear();
  const month = shown.getMonth();

  // 달력은 버튼 오른쪽 끝에 맞춰 열고, 좁은 화면에서 도구 줄 왼쪽 밖으로 나가면 버튼 왼쪽 끝에 맞춘다.
  useLayoutEffect(() => {
    const row = rootRef.current?.parentElement;
    const calendar = calendarRef.current;
    setIsAlignedLeft(
      Boolean(
        row && calendar && calendar.getBoundingClientRect().left < row.getBoundingClientRect().left,
      ),
    );
  }, [isOpen]);

  // 연 채로 줄 너비가 바뀌면 맞춘 쪽이 틀어지므로, 바깥(너비 조절 손잡이 등)을 누르거나 창 크기를 바꾸면 닫는다.
  useEffect(() => {
    if (!isOpen) return;
    const close = () => setIsOpen(false);
    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', close);
    };
  }, [isOpen]);

  const handleOpen = () => {
    setShown(dateOfIso(value || today));
    setIsOpen(true);
  };
  // 닫을 때 달력 안 버튼이 사라지므로 포커스를 여는 버튼으로 돌려, 키보드 사용자가 자리를 잃지 않게 한다.
  const closeToTrigger = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };
  const handlePick = (iso: string) => {
    onChange(iso);
    closeToTrigger();
  };

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) closeToTrigger();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => (isOpen ? setIsOpen(false) : handleOpen())}
        className={`h-[40px] min-w-28 cursor-pointer rounded-sm border border-slate-200 bg-white pl-[16px] pr-[40px] text-left text-sm font-normal outline-none transition-colors hover:border-slate-300 ${
          value ? 'tabular-nums text-slate-800' : 'text-slate-500'
        }`}
      >
        {value || '날짜'}
      </button>
      <Calendar
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
      />
      {isOpen && (
        <div
          ref={calendarRef}
          role="dialog"
          aria-label={ariaLabel}
          // 클릭으로 버튼에 포커스를 주지 않는 브라우저(Safari 등)에서도 달력 안 클릭을 바깥 이동으로 보지 않게 한다.
          tabIndex={-1}
          className={`absolute ${isAlignedLeft ? 'left-0' : 'right-0'} top-full z-30 mt-2 w-64 rounded-md border border-slate-200 bg-white p-3 shadow-[0_12px_32px_-14px_rgba(15,23,42,0.28)] animate-in fade-in slide-in-from-top-1 duration-150`}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="pl-1 text-sm font-bold tabular-nums text-slate-900">
              {year}년 {month + 1}월
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShown(new Date(year, month - 1, 1))}
                aria-label="이전 달"
                className={NAV_BTN}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setShown(new Date(year, month + 1, 1))}
                aria-label="다음 달"
                className={NAV_BTN}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((weekday) => (
              <span key={weekday} className="py-1 text-xs font-semibold text-slate-500">
                {weekday}
              </span>
            ))}
            {calendarGridOf(year, month).map((date) => {
              const iso = isoDateOf(date);
              const isSelected = iso === value;
              const isToday = iso === today;
              const isOtherMonth = date.getMonth() !== month;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => handlePick(iso)}
                  aria-label={iso}
                  aria-current={isToday ? 'date' : undefined}
                  aria-pressed={isSelected}
                  className={`h-8 cursor-pointer rounded-sm text-xs tabular-nums transition-colors ${
                    isSelected
                      ? `${BRAND_SELECTED} font-bold`
                      : `hover:bg-slate-100 ${
                          isOtherMonth ? 'text-slate-500' : 'text-slate-800'
                        } ${isToday ? 'font-bold' : ''}`
                  }`}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
            <button type="button" onClick={() => handlePick('')} className={FOOTER_BTN}>
              날짜 지우기
            </button>
            <button type="button" onClick={() => handlePick(today)} className={FOOTER_BTN}>
              오늘 선택
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
