import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';

import type { SemesterActivity } from '@/entities/cohort/model/dto';
import { MAX_VOID_WEEKS } from '@/entities/cohort/model/schedule';
import type { SeasonWeek } from '@/entities/cohort/model/season';

import { Tooltip } from '@/shared/ui/Tooltip';

import type { ActivityRow, CalendarFocus } from '../model/calendarMarks';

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
  /** 주면 휴강 항목을 펼쳐 학기 주를 눌러 휴강을 지정·해제한다(ATT-09). 종료 반기는 주지 않는다. */
  onSaveVoid?: (weekId: number, isVoid: boolean) => Promise<boolean>;
  /** 고르는 중인 휴강 주(weekId)와 마지막으로 누른 주. 달력이 저장 전 모습을 미리 보인다. 끝나면 null. */
  onDraftVoid?: (draft: { voidIds: readonly number[]; lastWeek: SeasonWeek } | null) => void;
  /** 주면 주차 칸 끝에 「+」를 두어 학기 끝에 주차를 하나 더한다(진행 예정 반기만, ATT-04). 더한 주는 휴강으로 정할 수 있다. */
  onAddWeek?: () => Promise<boolean>;
}

/**
 * 달력 옆 활동 목록: 활동마다 이름·기수와 기간(첫 세션 ~ 마지막 세션)·주 수. 색 점이 달력 범례를 대신한다.
 * 누르면 달력이 그 활동만 진하게 보이고 주차 열이 그 활동의 주차로 바뀐다. 다시 누르면 공통 주차로 돌아온다.
 */
/** 휴강 한도를 넘겨 누르면 칸 아래 안내를 보이는 시간. */
const LIMIT_FLASH_MS = 1200;

export function SeasonActivityList({
  rows,
  terms,
  weeks,
  selected,
  onSelect,
  onSaveVoid,
  onDraftVoid,
  onAddWeek,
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
  // 휴강 상자 밖을 누르면 휴강 고르기를 닫는다. 저장하지 않은 선택은 버린다.
  const voidBoxRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!isVoidSelected) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (voidBoxRef.current?.contains(event.target as Node)) return;
      setDraftIds(null);
      onDraftVoid?.(null);
      onSelect(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isVoidSelected, onDraftVoid, onSelect]);
  const voidWeeks = weeks.filter((week) => week.isVoid);
  // 고르는 중인 휴강 주. 칸을 눌러 모아 두고 「저장」을 누를 때 한꺼번에 저장한다. null이면 저장된 그대로다.
  const [draftIds, setDraftIds] = useState<readonly number[] | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const shownIds = draftIds ?? voidWeeks.map((week) => week.weekId);
  const canPickNew = shownIds.length < MAX_VOID_WEEKS;
  // 한도가 찬 채 새 주를 누르면 칸을 막지 않고, 칸 아래에 한도를 잠깐 보였다가 지운다.
  const [isLimitShown, setIsLimitShown] = useState(false);
  const limitTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(limitTimer.current), []);
  const flashLimit = () => {
    window.clearTimeout(limitTimer.current);
    setIsLimitShown(true);
    limitTimer.current = window.setTimeout(() => setIsLimitShown(false), LIMIT_FLASH_MS);
  };
  // 휴강은 BASE·ADV가 하는 기간(첫 세션 ~ 마지막 세션) 안의 학기 주만 새로 고를 수 있다.
  const trackRows = rows.filter(({ activity }) => activity === 'BASE' || activity === 'ADV');
  const trackFirst = trackRows.map((row) => row.first).sort()[0];
  const trackLast = trackRows
    .map((row) => row.last)
    .sort()
    .at(-1);
  // 이미 휴강인 주는 어디에 있든(방학 주, 첫 주 앞 등) 풀 수 있다.
  const isVoidable = (week: SeasonWeek) =>
    shownIds.includes(week.weekId) ||
    (week.periodType === 'SEMESTER' &&
      trackFirst !== undefined &&
      trackLast !== undefined &&
      week.endDate >= trackFirst &&
      week.startDate <= trackLast);
  const resetDraft = () => {
    setIsLimitShown(false);
    setDraftIds(null);
    onDraftVoid?.(null);
  };
  // 누를 때마다 그 주 하나를 바로 저장한다(ATT-09는 주마다 보낸다). 저장이 끝날 때까지 바뀐 모습을 먼저 보이고, 실패하면 되돌린다.
  // 영향 건수를 묻는 확인 창은 두지 않는다. 고른 주 수(n/4주)가 바로 보이고, 다시 누르면 풀린다.
  const toggleWeek = async (week: SeasonWeek) => {
    if (!onSaveVoid || isSaving) return;
    const isVoid = shownIds.includes(week.weekId);
    if (!isVoid && !canPickNew) {
      flashLimit();
      return;
    }
    const next = isVoid ? shownIds.filter((id) => id !== week.weekId) : [...shownIds, week.weekId];
    setDraftIds(next);
    onDraftVoid?.({ voidIds: next, lastWeek: week });
    setIsSaving(true);
    const isSaved = await onSaveVoid(week.weekId, !isVoid);
    setIsSaving(false);
    // 실패하면 저장된 상태로 되돌린다. 그사이 목록을 닫았어도 미리보기를 다시 띄우지 않는다.
    if (!isSaved) resetDraft();
  };
  const addWeek = async () => {
    if (!onAddWeek || isSaving) return;
    setIsSaving(true);
    await onAddWeek();
    setIsSaving(false);
  };
  // 휴강은 늘 반기 주 칸으로 보인다. 종료 반기처럼 저장할 수 없으면 칸을 누를 수 없다.
  const isEditable = onSaveVoid !== undefined;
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
          onClick={() => {
            resetDraft();
            onSelect(isVoidSelected ? null : 'VOID');
          }}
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
              {isEditable ? `${shownIds.length}/${MAX_VOID_WEEKS}주` : `${voidWeeks.length}주`}
            </span>
          </span>
        </button>
        {weeks.length > 0 && (
          // 반기 주를 공통 주차 번호 칸으로 촘촘히 둔다. 고를 수 있는 학기 주는 분홍, 나머지는 회색이다.
          // 누를 때마다 달력에 바뀐 모습이 미리 보인다.
          // 다른 활동의 날짜 줄과 같이 제목 글자(점 뒤) 아래에 붙여 둔다.
          <div className="-mt-1.5 pb-2.5 pl-[30px] pr-3">
            <ul aria-label="휴강으로 정할 학기 주" className="grid grid-cols-5 gap-0.5">
              {weeks.map((week) => {
                const isVoid = shownIds.includes(week.weekId);
                return (
                  <li key={week.weekId}>
                    <button
                      type="button"
                      title={`${md(week.startDate)} ~ ${md(week.endDate)}`}
                      // 저장 중에는 disabled 대신 aria-disabled로 막아 누른 칸의 키보드 포커스를 지킨다.
                      disabled={!isEditable || !isVoidable(week)}
                      aria-disabled={isSaving || undefined}
                      aria-pressed={isVoid}
                      aria-label={`${week.weekNo}주 ${md(week.startDate)} ~ ${md(week.endDate)} 휴강`}
                      onClick={() => void toggleWeek(week)}
                      className={`h-5 w-full cursor-pointer rounded-sm text-[11px] tabular-nums transition-colors disabled:cursor-not-allowed ${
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
              {onAddWeek && (
                <li>
                  <button
                    type="button"
                    aria-label="학기 끝에 주차 하나 더하기"
                    title="학기 끝에 주차 하나 더하기"
                    aria-disabled={isSaving || undefined}
                    onClick={() => void addWeek()}
                    className="flex h-5 w-full cursor-pointer items-center justify-center rounded-sm border border-dashed border-slate-300 text-slate-500 transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-700"
                  >
                    <Plus aria-hidden="true" className="size-3" />
                  </button>
                </li>
              )}
            </ul>
            {/* 폭을 0으로 두어 안내 문장이 목록 폭을 넓히지 않게 한다. 넓히면 목록 전체가 옆으로 밀린다. */}
            <p
              role="status"
              className="mt-2 h-4 w-0 min-w-full whitespace-nowrap text-xs leading-4 text-slate-600"
            >
              {isLimitShown ? `최대 ${MAX_VOID_WEEKS}주까지 고를 수 있습니다.` : ''}
            </p>
          </div>
        )}
      </li>
    </ul>
  );
}
