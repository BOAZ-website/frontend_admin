import { useEffect, useId, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

import { calendarDaysOf, isWithinRange, localDateOfIso } from '@/shared/lib/calendar';
import { todayKst } from '@/shared/lib/clock';
import { dateTextError, formatDateInput, isValidIsoDate } from '@/shared/lib/date';

import { FieldError } from './field/FieldError';
import { FIELD_INPUT } from './systemStyles';

const ISO_DATE_LENGTH = 'YYYY-MM-DD'.length;
/** 달력과 칸 사이 간격, 달력과 화면 끝 사이 최소 여백(px). */
const CALENDAR_GAP = 8;
/** 6주짜리 달의 달력 높이(px). 칸 아래에 이만큼 공간이 없으면 위로 연다. */
const CALENDAR_HEIGHT = 306;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const NAV_BTN =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900';
const FOOTER_BTN =
  'h-7 cursor-pointer rounded-sm px-2 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40';

interface DatePickerFieldProps {
  /** 'YYYY-MM-DD' 또는 빈 문자열. 입력 중인 미완성 날짜는 빈 문자열로 알린다. */
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  /** 고를 수 있는 첫날('YYYY-MM-DD'). 달력에서 이 날짜 앞은 막는다. */
  min?: string;
  /** 고를 수 있는 마지막 날. */
  max?: string;
  /** 바깥에서 붙인 입력 오류 문장의 id. 있으면 입력칸을 오류로 표시하고 그 문장과 잇는다. */
  errorId?: string;
  /** 오류가 아닌 안내 문장의 id. 입력칸 설명으로 잇는다. */
  noticeId?: string;
  /** 입력 칸 id. 검사에 실패한 첫 칸으로 포커스를 옮길 때 쓴다. */
  id?: string;
  /** 달력을 입력칸 오른쪽 끝에 맞춰 연다. 칸이 창 오른쪽 끝에 붙어 있을 때 쓴다. */
  alignRight?: boolean;
  /**
   * 입력과 달력 열기를 막는다. 저장하는 동안 쓴다. 칸 모양은 그대로 둬 짧은 저장에 깜빡이지 않게 한다
   * (입력칸이 글자를 따로 들고 있어, 막지 않으면 저장 중 친 날짜가 화면에만 남는다).
   */
  disabled?: boolean;
  /**
   * 입력칸 글자가 날짜로 맞는지(비었거나 올바른 날짜면 true). 글자가 틀리면 onChange는 ''를 받으므로,
   * 비운 것과 잘못 친 것을 나눠야 하는 화면(저장을 막을 화면)이 쓴다.
   * 두 번째 인자는 틀린 이유 문구(미완성이면 "끝까지 입력", 없는 날짜면 "존재하지 않는 날짜", 맞으면 null)로,
   * 저장을 막는 화면이 비어 있을 때의 필수 문구 대신 쓴다.
   * 사용자가 칸에 치거나 달력에서 고를 때만 알린다. 부모가 value를 바꿔 글자가 바뀔 때는 알리지 않으므로,
   * 부모가 값을 넣는 화면이면 그때 직접 유효로 기록한다.
   */
  onValidityChange?: (isValid: boolean, error: string | null) => void;
}

/**
 * 날짜 입력칸과 화면 안에 그린 달력. 숫자만 쳐도 yyyy-mm-dd로 맞춰지고, 달력 버튼을 누르면 아래에 달력이 열린다.
 * 브라우저 기본 달력은 브라우저마다 모양이 달라 직접 그린다. 바깥을 누르거나 Escape를 누르면 닫힌다.
 * 날짜를 골라도 달력은 열어 둔다. 고른 날짜를 다시 누르면 값을 지운다.
 * 열고 닫기·바깥 클릭·Escape·자리 잡기는 Radix Popover가 맡는다. 달력은 화면 기준 위치(position: fixed)로 띄워
 * 팝업 창처럼 내용을 자르는 상자 안에서도 잘리지 않는다. 칸 아래에 열고, 화면 아래 공간이 모자라면 위로 연다.
 * Portal로 문서 끝에 옮기지 않고 입력칸 바로 뒤에 그린다. 옮기면 팝업 창의 Tab 순환(useDialogKeyboard)이
 * 달력 버튼을 창 밖으로 보고 포커스를 창 첫 칸으로 보낸다.
 */
export function DatePickerField({
  value,
  onChange,
  ariaLabel,
  min,
  max,
  errorId,
  noticeId,
  id,
  alignRight = false,
  disabled = false,
  onValidityChange,
}: DatePickerFieldProps) {
  const dateErrorId = `${useId()}-date-error`;
  const [text, setText] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<'bottom' | 'top'>('bottom');
  const today = todayKst();
  const [shown, setShown] = useState(() => localDateOfIso(value || min || today));
  const year = shown.getFullYear();
  const month = shown.getMonth();

  // 부모가 값을 바꾸면 입력칸 글자도 맞춘다(입력 중인 미완성 글자는 지우지 않는다).
  useEffect(() => {
    setText((current) =>
      current === value || (!value && !isValidIsoDate(current)) ? current : value,
    );
  }, [value]);

  const isInvalid = text.length === ISO_DATE_LENGTH && !isValidIsoDate(text);

  const handleTextChange = (raw: string) => {
    const next = formatDateInput(raw, text);
    setText(next);
    onChange(isValidIsoDate(next) ? next : '');
    onValidityChange?.(next === '' || isValidIsoDate(next), dateTextError(next));
  };
  const handleOpenChange = (next: boolean) => {
    const rect = fieldRef.current?.getBoundingClientRect();
    if (next && rect) {
      setShown(localDateOfIso(value || min || today));
      const spaceBelow = window.innerHeight - rect.bottom - CALENDAR_GAP * 2;
      setSide(spaceBelow >= CALENDAR_HEIGHT ? 'bottom' : 'top');
    }
    setIsOpen(next);
  };
  // 달력은 닫지 않는다. 다른 달의 날짜를 고르면 그 달로 넘긴다.
  const handlePick = (iso: string) => {
    setText(iso);
    onChange(iso);
    onValidityChange?.(true, null);
    if (iso) setShown(localDateOfIso(iso));
  };

  return (
    <div className="flex w-full flex-col">
      <Popover.Root open={isOpen} onOpenChange={handleOpenChange}>
        <Popover.Anchor asChild>
          <div ref={fieldRef} className="relative w-full">
            <input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={text}
              onChange={(event) => handleTextChange(event.target.value)}
              disabled={disabled}
              placeholder="yyyy-mm-dd"
              maxLength={ISO_DATE_LENGTH}
              aria-label={ariaLabel}
              aria-invalid={isInvalid || errorId !== undefined}
              aria-describedby={
                [errorId, noticeId, isInvalid && !errorId && dateErrorId]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              className={`${FIELD_INPUT} pr-10 tabular-nums ${isInvalid || errorId ? 'border-red-600!' : ''}`}
            />
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label={`${ariaLabel} 달력 열기`}
                disabled={disabled}
                className="absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <Calendar size={16} aria-hidden="true" />
              </button>
            </Popover.Trigger>
          </div>
        </Popover.Anchor>

        <Popover.Content
          aria-label={`${ariaLabel} 달력`}
          side={side}
          align={alignRight ? 'end' : 'start'}
          sideOffset={CALENDAR_GAP}
          collisionPadding={CALENDAR_GAP}
          // 열 때 포커스를 달력 버튼에 둔다(전과 같이 입력칸·버튼에서 Escape로 닫는다).
          onOpenAutoFocus={(event) => event.preventDefault()}
          // 입력칸을 눌러 글자로 고칠 때는 달력을 닫지 않는다.
          onInteractOutside={(event) => {
            if (event.target instanceof Node && fieldRef.current?.contains(event.target)) {
              event.preventDefault();
            }
          }}
          // 팝업 창(z-90) 위에 뜨게 선택 드롭다운 목록과 같은 층에 둔다.
          className="z-[9999] w-64 rounded-md border border-slate-200 bg-white p-3 shadow-[0_12px_32px_-14px_rgba(15,23,42,0.28)]"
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
            {calendarDaysOf(year, month).map((iso) => {
              const isSelected = iso === value;
              const isToday = iso === today;
              const isOtherMonth = localDateOfIso(iso).getMonth() !== month;
              const isEnabled = isWithinRange(iso, min, max);
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => handlePick(isSelected ? '' : iso)}
                  disabled={!isEnabled}
                  aria-label={iso}
                  aria-pressed={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  className={`h-8 cursor-pointer rounded-sm text-xs tabular-nums transition-colors disabled:cursor-not-allowed disabled:text-slate-300 ${
                    isSelected
                      ? 'bg-slate-200 font-bold text-slate-900'
                      : `hover:bg-slate-100 ${isOtherMonth ? 'text-slate-500' : 'text-slate-800'} ${isToday ? 'font-bold' : ''}`
                  }`}
                >
                  {localDateOfIso(iso).getDate()}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
            <button type="button" onClick={() => handlePick('')} className={FOOTER_BTN}>
              날짜 지우기
            </button>
            <button
              type="button"
              onClick={() => handlePick(today)}
              disabled={!isWithinRange(today, min, max)}
              className={FOOTER_BTN}
            >
              오늘 선택
            </button>
          </div>
        </Popover.Content>
      </Popover.Root>
      {/* 바깥이 오류 문장을 보이면(errorId) 그 문장 하나만 남겨 두 문구가 겹치지 않게 한다. */}
      {isInvalid && !errorId && <FieldError id={dateErrorId} error="존재하지 않는 날짜입니다." />}
    </div>
  );
}
