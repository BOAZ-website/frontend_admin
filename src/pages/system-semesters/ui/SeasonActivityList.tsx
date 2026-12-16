import { useEffect, useRef } from 'react';

import type { SemesterActivity } from '@/entities/cohort/model/dto';
import { MAX_VOID_WEEKS } from '@/entities/cohort/model/schedule';
import type { SeasonWeek } from '@/entities/cohort/model/season';

import { Tooltip } from '@/shared/ui/Tooltip';

import type { ActivityRow, CalendarFocus } from '../model/calendarMarks';
import { VoidWeekGrid } from './VoidWeekGrid';

const NAME: Record<SemesterActivity, string> = {
  BASE: 'BASE',
  ADV: 'ADV',
  STUDY_VACATION: '방학 스터디',
  STUDY_TERM: '학기 스터디',
};
/** 활동 색 점. 달력의 칩·스터디 칸(SemesterCalendar)과 같은 색 계열이다. */
const ACTIVITY_SWATCH: Record<SemesterActivity, string> = {
  BASE: 'bg-amber-200',
  ADV: 'bg-violet-200',
  STUDY_VACATION: 'bg-sky-200',
  STUDY_TERM: 'bg-pink-200',
};

/** '2027-01-04' → '1/4'. */
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const longMd = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;

interface SeasonActivityListProps {
  rows: readonly ActivityRow[];
  terms: Partial<Record<SemesterActivity, number>>;
  /** 저장된 공통 주차(ATT-08). 휴강 주는 휴강 항목에 날짜로 보이고, 학기 주는 휴강 후보로 보인다. */
  weeks: readonly SeasonWeek[];
  selected: CalendarFocus | null;
  onSelect: (focus: CalendarFocus | null) => void;
  /** 휴강으로 고른 주(월요일 날짜). 저장하지 않은 선택이 있으면 그 선택이다. */
  voidDates: readonly string[];
  /** 주면 학기 주를 눌러 휴강을 고르거나 푼다. 저장은 탭 줄의 저장 버튼이 한다(ATT-09). 종료 반기는 주지 않는다. */
  onChangeVoid?: (voidDates: readonly string[], week: SeasonWeek) => void;
  /** 저장 중이면 휴강 칸을 누르지 못하게 한다. */
  isVoidBusy: boolean;
}

/**
 * 달력 옆 활동 목록: 활동마다 이름·기수와 기간(첫 세션 ~ 마지막 세션)·주 수. 색 점이 달력 범례를 대신한다.
 * 누르면 달력이 그 활동만 진하게 보이고 주차 열이 그 활동의 주차로 바뀐다. 다시 누르면 공통 주차로 돌아온다.
 */
export function SeasonActivityList({
  rows,
  terms,
  weeks,
  selected,
  onSelect,
  voidDates,
  onChangeVoid,
  isVoidBusy,
}: SeasonActivityListProps) {
  const isVoidSelected = selected === 'VOID';
  // 활동을 고른 동안 목록 밖(달력·배경·기간 상자의 닫기 포함)을 누르면 고르기를 푼다. 휴강은 아래 휴강 상자가 따로 닫는다.
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (selected === null || selected === 'VOID') return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      // 고정한 기간 상자(document.body에 뜸) 안을 누른 것은 목록 밖으로 보지 않는다. 닫기 버튼은 고르기도 푼다.
      const isInCard = target.closest('[role="dialog"]') && !target.closest('button');
      if (!listRef.current?.contains(target) && !isInCard) onSelect(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [selected, onSelect]);
  // 휴강 상자 밖을 누르면 휴강 고르기를 닫는다. 고른 휴강은 저장 버튼을 누를 때까지 초안으로 남는다.
  const voidBoxRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!isVoidSelected) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!voidBoxRef.current?.contains(event.target as Node)) onSelect(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isVoidSelected, onSelect]);
  // 휴강은 늘 반기 주 칸으로 보인다. 종료 반기처럼 고칠 수 없으면 칸을 누를 수 없다.
  const isEditable = onChangeVoid !== undefined;
  return (
    <ul ref={listRef} aria-label="활동" className="flex w-full flex-col gap-1">
      {rows.map(({ activity, first, last, firstWeek, lastWeek }) => {
        const isSelected = selected === activity;
        const term = terms[activity];
        return (
          <li key={activity}>
            {/* 기간·주 수는 달력 공휴일처럼 마우스를 올리면 흰 상자로 보인다. 아래 줄을 가리지 않게 줄 왼쪽(달력 쪽)에 띄운다. 활동하는 주 수는 휴강 주를 번호 없이 건너뛰므로(ATT-08) 마지막 주차 번호와 같다. */}
            <Tooltip
              label={`${md(first)} ~ ${md(last)}`}
              className="flex w-full"
              side="left"
              // 눌러 활동을 고르면 상자도 고정한다(달력 주차 요약과 같다). 다시 누르면 고르기와 함께 닫힌다.
              isPinnable
              card={
                <>
                  <span className="mb-1 block font-semibold tabular-nums">
                    {longMd(first)} ~ {longMd(last)}
                  </span>
                  <span className="flex items-center gap-1.5 tabular-nums">
                    <span
                      aria-hidden="true"
                      className={`inline-block size-2 shrink-0 rounded-full ${ACTIVITY_SWATCH[activity]}`}
                    />
                    {NAME[activity]}
                    {term !== undefined && ` ${term}기`}
                    <span className="mx-0.5">|</span>
                    {lastWeek - firstWeek + 1}주
                  </span>
                </>
              }
            >
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect(isSelected ? null : activity)}
                className={`w-full cursor-pointer rounded-md px-3 py-2 text-left transition-colors ${
                  isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-medium text-slate-900">
                  <span
                    aria-hidden="true"
                    className={`size-2.5 shrink-0 rounded-full ${ACTIVITY_SWATCH[activity]}`}
                  />
                  {NAME[activity]}
                  {term !== undefined && ` ${term}기`}
                </span>
                <span className="sr-only">
                  {md(first)} ~ {md(last)}, {lastWeek - firstWeek + 1}주
                </span>
              </button>
            </Tooltip>
          </li>
        );
      })}
      {/* 휴강: 누르면 펼쳐져 학기 주를 눌러 휴강을 정한다. 휴강은 BASE·ADV 세션에만 해당한다. */}
      <li
        ref={voidBoxRef}
        className={`relative rounded-md ${isVoidSelected ? 'bg-slate-100' : ''}`}
      >
        <button
          type="button"
          aria-pressed={isVoidSelected}
          onClick={() => onSelect(isVoidSelected ? null : 'VOID')}
          // 아래 주 칸이 위로 붙어(-mt-1.5) 포커스 테두리 아랫변을 덮으므로, 포커스일 때만 단추를 칸 위로 올린다.
          className={`relative w-full cursor-pointer rounded-md px-3 py-2 text-left transition-colors focus-visible:z-10 ${
            isVoidSelected ? '' : 'hover:bg-slate-50'
          }`}
        >
          <span className="flex items-center justify-between gap-2 text-sm font-medium text-slate-900">
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-slate-300" />
              휴강
            </span>
            <span className="text-xs font-normal tabular-nums text-slate-600">
              {isEditable ? `${voidDates.length}/${MAX_VOID_WEEKS}주` : `${voidDates.length}주`}
            </span>
          </span>
        </button>
        {weeks.length > 0 && (
          // 반기 주를 공통 주차 번호 칸으로 촘촘히 둔다. 고를 수 있는 학기 주는 분홍, 나머지는 회색이다.
          // 누를 때마다 달력에 바뀐 모습이 미리 보인다.
          // 다른 활동의 날짜 줄과 같이 제목 글자(점 뒤) 아래에 붙여 둔다.
          <div className="-mt-1.5 pb-2.5 pl-[30px] pr-3">
            <VoidWeekGrid
              weeks={weeks}
              voidDates={voidDates}
              rows={rows}
              onChange={onChangeVoid}
              isBusy={isVoidBusy}
              listClassName="grid-cols-5 gap-0.5"
              chipClassName="h-5 text-[11px]"
            />
          </div>
        )}
      </li>
    </ul>
  );
}
