import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Flag, Plus } from 'lucide-react';

import { previewWeekVoid } from '@/entities/cohort/api/seasonApi';
import type { SemesterActivity } from '@/entities/cohort/model/dto';
import type { SeasonInfo, SeasonWeek, WeekVoidImpact } from '@/entities/cohort/model/season';
import type { PeriodTypeValue } from '@/entities/cohort/model/seasonDto';
import { alertApiError } from '@/shared/lib/alertApiError';
import { MODAL_CANCEL_BTN, MODAL_CONFIRM_BTN } from '@/shared/ui/systemStyles';

interface TimelineRow {
  activity: SemesterActivity;
  label: string;
  chip: string;
}

/** 기간마다 보일 줄. 방학에는 방학 스터디, 학기에는 학기 스터디만 둔다. 색은 달력(SemesterCalendar)과 같다. */
const BASE_ROW: TimelineRow = {
  activity: 'BASE',
  label: 'BASE',
  chip: 'bg-amber-100 text-amber-900',
};
const ADV_ROW: TimelineRow = {
  activity: 'ADV',
  label: 'ADV',
  chip: 'bg-violet-100 text-violet-900',
};
const PERIOD_ROWS: Record<PeriodTypeValue, readonly TimelineRow[]> = {
  VACATION: [
    BASE_ROW,
    ADV_ROW,
    { activity: 'STUDY_VACATION', label: '스터디', chip: 'bg-sky-100 text-sky-900' },
  ],
  SEMESTER: [
    BASE_ROW,
    ADV_ROW,
    { activity: 'STUDY_TERM', label: '스터디', chip: 'bg-pink-100 text-pink-900' },
  ],
};
const PERIOD_LABEL = { VACATION: '방학', SEMESTER: '학기' } as const;
/** 휴강 칸: 회색 빗금. */
const VOID_BG =
  'bg-[repeating-linear-gradient(135deg,var(--color-slate-200)_0_4px,transparent_4px_8px)]';
/** 휴강으로 고를 때 미리 보이는 빗금: 칸 위에 반투명으로 겹친다. */
const VOID_PREVIEW_BG =
  'bg-[repeating-linear-gradient(135deg,rgb(100_116_139/0.28)_0_4px,transparent_4px_8px)]';
/** 방학·학기 표의 열 폭을 같게 둬 두 표의 주가 위아래로 같은 폭으로 보이게 한다. */
const LABEL_COLUMN = '6rem';
const WEEK_COLUMN = '3rem';
const ROW_HEIGHT = '2.5rem';

/** '2026-07-06' → '7/6'. */
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
/** '2026-07-06' → '7월 6일'. */
const monthDay = (iso: string) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;

/** 앞 주와 달이 다른 주(첫 주 포함). */
function isNewMonth(weeks: readonly SeasonWeek[], week: SeasonWeek): boolean {
  const prev = weeks[weeks.indexOf(week) - 1];
  return !prev || prev.startDate.slice(5, 7) !== week.startDate.slice(5, 7);
}

interface SeasonWeekTimelineProps {
  weeks: readonly SeasonWeek[];
  info: SeasonInfo;
  /** 반기 전체 휴강 한도(주). */
  voidLimit: number;
  /** 휴강을 정할 수 있다(진행 예정·진행 반기이고 요청 중이 아님). */
  canEditVoid: boolean;
  /** 휴강을 저장한다(ATT-09). 성공하면 true. */
  onSaveVoid: (weekId: number, isVoid: boolean) => Promise<boolean>;
}

/**
 * 반기 주차 표(ATT-08). 방학·학기를 따로 표로 두고, 열은 주, 줄은 활동, 칸에는 그 활동의 주차 번호가 있다.
 * 휴강(ATT-09)은 설명 글 없이 모양으로 이끈다:
 * - 학기 제목 옆에 휴강 자리(한도만큼의 칸)를 두고, 빈 자리는 점선 「+」라 채우고 싶게 보인다.
 * - 학기 주는 열 전체가 하나의 버튼이라, 마우스를 올리면 그 열에 빗금이 미리 깔린다.
 * - 빈 자리를 누르면 고를 수 있는 열이 점선으로 깜빡여 어디를 누를지 보인다.
 * 열을 누르면 영향 건수(dry_run)를 담은 작은 확인 창이 뜨고, 한 번 더 눌러 저장한다.
 */
export function SeasonWeekTimeline({
  weeks,
  info,
  voidLimit,
  canEditVoid,
  onSaveVoid,
}: SeasonWeekTimelineProps) {
  // 확인 창은 가로 스크롤 상자 밖에 띄운다(상자 안에 두면 아래가 잘린다). left·top은 바깥 상자 기준 위치다.
  const [open, setOpen] = useState<{ weekId: number; left: number; top: number } | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const openWeek = weeks.find((w) => w.weekId === open?.weekId);
  // 확인 창이 이 함수로 영향 건수 요청을 다시 보내지 않도록 같은 함수를 넘긴다.
  const handleClose = useCallback(() => setOpen(null), []);
  const voidWeeks = weeks.filter((w) => w.isVoid);
  const isFull = voidWeeks.length >= voidLimit;
  const terms: Partial<Record<SemesterActivity, number>> = {
    BASE: info.baseTerm,
    ADV: info.advTerm,
  };
  const openAt = (weekId: number, anchor: HTMLElement) => {
    if (!wrapperRef.current) return;
    const box = wrapperRef.current.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    setIsPicking(false);
    setOpen({ weekId, left: rect.left - box.left + rect.width / 2, top: rect.bottom - box.top });
  };
  const periods = (['VACATION', 'SEMESTER'] as const).flatMap((type) => {
    const inPeriod = weeks.filter((w) => w.periodType === type);
    // 그 기간에 주차 번호가 하나도 없는 활동(시작일 없음)은 줄을 그리지 않는다.
    const rows = PERIOD_ROWS[type].filter(({ activity }) =>
      inPeriod.some((w) => w.activityWeekNos[activity] !== null),
    );
    return inPeriod.length === 0 ? [] : [{ type, weeks: inPeriod, rows }];
  });

  return (
    <div
      ref={wrapperRef}
      className="relative space-y-10"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        setIsPicking(false);
        setOpen(null);
      }}
    >
      {periods.map((period) => {
        // 휴강은 학기 주만 고른다(방학에는 휴강이 없다).
        const isSelectable = canEditVoid && period.type === 'SEMESTER';
        return (
          <section key={period.type} aria-label={PERIOD_LABEL[period.type]}>
            <div className="mb-3 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
              <h4 className="text-base font-semibold text-slate-900">
                {PERIOD_LABEL[period.type]}
              </h4>
              <span className="text-sm text-slate-600 tabular-nums">
                {monthDay(period.weeks[0].startDate)} ~ {monthDay(period.weeks.at(-1)!.endDate)},{' '}
                {period.weeks.length}주
              </span>
              {period.type === 'SEMESTER' && (
                <VoidSlots
                  voidWeeks={voidWeeks}
                  limit={voidLimit}
                  canEdit={canEditVoid}
                  isPicking={isPicking}
                  onPick={() => {
                    setOpen(null);
                    setIsPicking((value) => !value);
                  }}
                  onOpen={openAt}
                />
              )}
            </div>
            <div className="overflow-x-auto pb-1" onScroll={() => setOpen(null)}>
              <div
                className="grid w-max gap-y-1.5 text-sm"
                style={{
                  gridTemplateColumns: `${LABEL_COLUMN} repeat(${period.weeks.length}, ${WEEK_COLUMN})`,
                  gridTemplateRows: `2rem repeat(${period.rows.length}, ${ROW_HEIGHT})`,
                }}
              >
                {period.weeks.map((week, index) => {
                  const column = index + 2;
                  const isOpen = open?.weekId === week.weekId;
                  // 한도를 다 쓰면 휴강이 아닌 주는 더 고를 수 없다(휴강 주는 풀 수 있다).
                  const canPick = isSelectable && (week.isVoid || !isFull);
                  return (
                    <Fragment key={week.weekId}>
                      {/* 주 머리(그 주 월요일). 달이 바뀌는 주만 '8/3'처럼 달을 붙인다. */}
                      <div
                        style={{ gridColumn: column, gridRow: 1 }}
                        className={`mx-0.5 flex items-center justify-center rounded-sm tabular-nums ${
                          week.isCurrent
                            ? 'bg-slate-900 font-semibold text-white'
                            : week.isClosed
                              ? 'text-slate-400'
                              : 'text-slate-700'
                        }`}
                      >
                        {isNewMonth(weeks, week)
                          ? md(week.startDate)
                          : Number(week.startDate.slice(8, 10))}
                      </div>
                      {period.rows.map(({ activity, chip }, rowIndex) => {
                        const no = week.activityWeekNos[activity];
                        const isEntry = activity === 'ADV' && week.isAdvLeaderEntryStart;
                        return (
                          <div
                            key={activity}
                            style={{ gridColumn: column, gridRow: rowIndex + 2 }}
                            className={`flex items-center justify-center ${week.isVoid ? VOID_BG : ''} ${
                              week.isClosed && !week.isCurrent ? 'opacity-50' : ''
                            }`}
                          >
                            {no !== null && (
                              <span
                                className={`relative inline-flex h-7 min-w-7 items-center justify-center rounded-sm px-1 font-semibold tabular-nums ${chip}`}
                              >
                                {no}
                                {isEntry && (
                                  <Flag
                                    role="img"
                                    aria-label="ADV 팀장 입력 시작"
                                    className="absolute -top-1.5 -right-1.5 size-3.5 fill-violet-600 text-violet-600"
                                  >
                                    <title>ADV 팀장 입력 시작</title>
                                  </Flag>
                                )}
                              </span>
                            )}
                          </div>
                        );
                      })}
                      {/* 학기 주는 열 전체를 덮는 버튼 하나다. 올리면 빗금이 미리 깔리고, 누르면 확인 창이 뜬다. */}
                      {canPick && (
                        <button
                          type="button"
                          aria-label={`${md(week.startDate)} 주 ${week.isVoid ? '휴강 해제' : '휴강으로 지정'}`}
                          aria-expanded={isOpen}
                          onClick={(event) =>
                            isOpen ? setOpen(null) : openAt(week.weekId, event.currentTarget)
                          }
                          style={{ gridColumn: column, gridRow: '1 / -1' }}
                          className={`group z-10 mx-0.5 cursor-pointer rounded-md transition-colors ${
                            isOpen
                              ? `ring-2 ring-slate-900 ring-inset ${week.isVoid ? 'bg-white/60' : VOID_PREVIEW_BG}`
                              : isPicking && !week.isVoid
                                ? 'animate-pulse outline-2 -outline-offset-2 outline-slate-400 outline-dashed hover:animate-none hover:outline-slate-900'
                                : ''
                          } ${
                            isOpen
                              ? ''
                              : week.isVoid
                                ? 'hover:bg-white/60 hover:ring-1 hover:ring-slate-300 hover:ring-inset'
                                : 'hover:bg-[repeating-linear-gradient(135deg,rgb(100_116_139/0.28)_0_4px,transparent_4px_8px)] hover:ring-1 hover:ring-slate-400 hover:ring-inset'
                          }`}
                        />
                      )}
                    </Fragment>
                  );
                })}

                {period.rows.map(({ activity, label }, rowIndex) => (
                  <div
                    key={activity}
                    style={{ gridColumn: 1, gridRow: rowIndex + 2 }}
                    className="flex items-center gap-1.5 pr-2"
                  >
                    <span className="font-semibold text-slate-900">{label}</span>
                    {terms[activity] ? (
                      <span className="text-slate-600">{terms[activity]}기</span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      })}

      {open && openWeek && (
        <VoidConfirm
          key={openWeek.weekId}
          week={openWeek}
          position={open}
          onSaveVoid={onSaveVoid}
          onClose={handleClose}
        />
      )}
    </div>
  );
}

interface VoidSlotsProps {
  voidWeeks: readonly SeasonWeek[];
  limit: number;
  canEdit: boolean;
  isPicking: boolean;
  /** 빈 자리를 눌렀다: 고르기를 켜거나 끈다. */
  onPick: () => void;
  /** 채운 자리를 눌렀다: 그 주 확인 창(해제)을 연다. */
  onOpen: (weekId: number, anchor: HTMLElement) => void;
}

/** 학기 제목 옆의 휴강 자리. 채운 자리는 그 주 날짜(빗금), 빈 자리는 점선 「+」다. 고칠 수 없으면 채운 자리만 보인다. */
function VoidSlots({ voidWeeks, limit, canEdit, isPicking, onPick, onOpen }: VoidSlotsProps) {
  const emptyCount = canEdit ? Math.max(0, limit - voidWeeks.length) : 0;
  if (voidWeeks.length === 0 && emptyCount === 0) return null;
  const slot = 'inline-flex h-8 min-w-12 items-center justify-center rounded-md px-2 text-sm';
  return (
    <div
      role="group"
      aria-label={`휴강 ${voidWeeks.length}/${limit}주`}
      className="ml-auto flex items-center gap-1.5"
    >
      <span className="mr-1 text-sm font-semibold text-slate-900">휴강</span>
      {voidWeeks.map((week) =>
        canEdit ? (
          <button
            key={week.weekId}
            type="button"
            aria-label={`${md(week.startDate)} 주 휴강 해제`}
            onClick={(event) => onOpen(week.weekId, event.currentTarget)}
            className={`${slot} cursor-pointer font-semibold text-slate-800 tabular-nums ring-1 ring-slate-300 ring-inset hover:ring-slate-500 ${VOID_BG}`}
          >
            {md(week.startDate)}
          </button>
        ) : (
          <span
            key={week.weekId}
            className={`${slot} font-semibold text-slate-800 tabular-nums ring-1 ring-slate-300 ring-inset ${VOID_BG}`}
          >
            {md(week.startDate)}
          </span>
        ),
      )}
      {Array.from({ length: emptyCount }, (_, index) => (
        <button
          key={`empty-${index}`}
          type="button"
          aria-label="휴강 주 고르기"
          aria-pressed={isPicking}
          onClick={onPick}
          // 고르는 중에는 채워질 첫 빈 자리만 진하게 보인다.
          className={`${slot} cursor-pointer border border-dashed transition-colors ${
            isPicking && index === 0
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-300 text-slate-400 hover:border-slate-500 hover:text-slate-700'
          }`}
        >
          <Plus className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  );
}

interface VoidConfirmProps {
  week: SeasonWeek;
  /** 바깥 상자 기준 누른 곳의 가운데 아래. */
  position: { left: number; top: number };
  onSaveVoid: (weekId: number, isVoid: boolean) => Promise<boolean>;
  onClose: () => void;
}

/** 휴강 지정·해제 확인 창. 열자마자 영향 건수(ATT-09 dry_run)를 받아 한 줄로 보인다. */
export function VoidConfirm({ week, position, onSaveVoid, onClose }: VoidConfirmProps) {
  const nextVoid = !week.isVoid;
  const [impact, setImpact] = useState<WeekVoidImpact | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let isCurrent = true;
    previewWeekVoid(week.weekId, nextVoid)
      .then((result) => isCurrent && setImpact(result))
      .catch((error: unknown) => {
        if (!isCurrent) return;
        alertApiError(error);
        onClose();
      });
    return () => {
      isCurrent = false;
    };
  }, [week.weekId, nextVoid, onClose]);
  useEffect(() => {
    if (impact) confirmRef.current?.focus();
  }, [impact]);

  const handleSave = async () => {
    setIsSaving(true);
    const isSaved = await onSaveVoid(week.weekId, nextVoid);
    setIsSaving(false);
    if (isSaved) onClose();
  };

  return (
    <div
      role="dialog"
      aria-label={`${md(week.startDate)} 주 ${nextVoid ? '휴강' : '휴강 해제'}`}
      // 가운데를 누른 곳에 맞추되, 바깥 상자 양 끝을 넘지 않게 한다(폭 15rem).
      style={{
        left: `clamp(0px, calc(${position.left}px - 7.5rem), calc(100% - 15rem))`,
        top: position.top,
      }}
      className="absolute z-20 mt-2 w-60 rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-lg"
    >
      <p className="font-semibold text-slate-900 tabular-nums">
        {md(week.startDate)} ~ {md(week.endDate)} {nextVoid ? '휴강' : '휴강 해제'}
      </p>
      <p className="mt-1 min-h-5 text-slate-700 tabular-nums">
        {impact
          ? impact.recordCount > 0
            ? `출결 기록 ${impact.recordCount}건이 점수에서 ${nextVoid ? '빠져요' : '다시 들어가요'}`
            : '입력된 출결 기록이 없어요'
          : '확인하는 중'}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={MODAL_CANCEL_BTN} onClick={onClose}>
          취소
        </button>
        <button
          ref={confirmRef}
          type="button"
          className={MODAL_CONFIRM_BTN}
          disabled={!impact || isSaving}
          onClick={() => void handleSave()}
        >
          {nextVoid ? '휴강' : '해제'}
        </button>
      </div>
    </div>
  );
}
