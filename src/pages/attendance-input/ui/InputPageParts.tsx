import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ChevronRight, Send } from 'lucide-react';

import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { ATTEND_STATUS_TEXT } from '@/entities/attendance/ui/attendStatusTextClass';
import {
  PERIOD_TAB_WIDTH,
  periodTabClass,
  type PeriodTabUnit,
} from '@/entities/attendance/ui/periodTabClass';
import { useScrollFade } from '@/shared/lib/useScrollFade';
import { useSplitRatio } from '@/shared/lib/useSplitRatio';
import { ArrowScrollRow } from '@/shared/ui/ArrowScrollRow';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import {
  ExpandButton,
  SPLIT_PANEL_ENTER,
  SPLIT_PANEL_EXPAND,
  SplitDivider,
} from '@/shared/ui/SplitView';
import { ColumnResizeHandle } from '@/shared/ui/table/ColumnResizeHandle';
import type { ColumnResize } from '@/shared/ui/table/useColumnResize';
import { Tooltip } from '@/shared/ui/Tooltip';
import { TEXT_BODY } from '@/shared/ui/table/tableStyles';
import { ATTEND_STATUS_STYLES } from '@/entities/attendance/ui/attendStatusButtonClass';

/** 출결 입력(ADV·스터디) 화면이 같이 쓰는 조각. 두 탭의 모양을 같게 둔다. */

type Period = '방학' | '학기';

const PERIODS: readonly Period[] = ['방학', '학기'];
const VOID_WEEK_LABEL = '휴강 주차';

interface InputPageHeaderProps {
  title: string;
  period: Period;
  onPeriodChange: (period: Period) => void;
}

/** 제목과 방학/학기 전환. */
export function InputPageHeader({ title, period, onPeriodChange }: InputPageHeaderProps) {
  return (
    <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 gap-3 shrink-0">
      <div className="flex min-w-0 items-center gap-3.5">
        <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text={title} />
        </h2>

        <div className="flex shrink-0 items-center p-0.5 rounded-md bg-slate-100/90 border border-slate-200/80 text-xs font-semibold select-none">
          {PERIODS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => item !== period && onPeriodChange(item)}
              className={`px-3 py-1 rounded-sm transition-all cursor-pointer font-bold ${
                period === item
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface NumberTabBarProps {
  /** 주차(ADV) 또는 회차(스터디) 버튼. */
  items: {
    id: number;
    label: string;
    title: string;
    isBlocked?: boolean;
    isFuture?: boolean;
    /** 휴강 주차. 분홍 탭과 말풍선으로 알린다. 고를 수 없는 주차는 isBlocked 모양이 먼저다. */
    isVoid?: boolean;
  }[];
  activeId: number;
  onSelect: (id: number) => void;
  /** 화살표 버튼 이름과 탭 모양에 쓰는 단위. */
  unit: PeriodTabUnit;
  /** 바뀌면 고른 번호가 보이게 다시 스크롤한다(방학/학기 전환, 다른 스터디 선택). */
  resetKey: string;
}

/** 가로로 넘기는 번호 버튼 줄. */
export function NumberTabBar({ items, activeId, onSelect, unit, resetKey }: NumberTabBarProps) {
  const scroll = useScrollFade<HTMLDivElement>(4, items.length);
  const { ref: scrollRef } = scroll;

  // 확장·축소하면 줄이 새로 그려지므로, 처음 그릴 때도 고른 번호를 가운데로 옮긴다. 고른 번호가 없으면 맨 앞이다.
  useLayoutEffect(() => {
    const row = scrollRef.current;
    if (!row) return;
    const active = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    // 휴강 탭은 말풍선 상자(relative) 안에 있어 offsetLeft로는 줄 안의 위치를 알 수 없다.
    const activeLeft = active
      ? row.scrollLeft + active.getBoundingClientRect().left - row.getBoundingClientRect().left
      : 0;
    row.scrollTo({
      left: active ? activeLeft - (row.clientWidth - active.offsetWidth) / 2 : 0,
    });
  }, [scrollRef, resetKey]);

  return (
    <ArrowScrollRow scroll={scroll} unit={unit}>
      {items.map((item) => {
        const isVoid = item.isVoid && !item.isBlocked;
        const isActive = item.id === activeId;
        const tab = (
          <button
            key={item.id}
            type="button"
            disabled={item.isBlocked}
            onClick={() => onSelect(item.id)}
            title={isVoid ? undefined : item.title}
            // 색만으로 구분하지 않게 접근 이름에도 상태를 넣는다.
            aria-label={isVoid ? `${item.label}, ${VOID_WEEK_LABEL}` : undefined}
            aria-pressed={isActive}
            className={`${PERIOD_TAB_WIDTH} ${periodTabClass({ unit, isActive, isUpcoming: item.isFuture, isBlocked: item.isBlocked, isVoid })}`}
          >
            <span>{item.label}</span>
          </button>
        );
        return isVoid ? (
          <Tooltip key={item.id} label={VOID_WEEK_LABEL} className="shrink-0">
            {tab}
          </Tooltip>
        ) : (
          tab
        );
      })}
    </ArrowScrollRow>
  );
}

interface InputSplitLayoutProps {
  isFullScreen: boolean;
  /** 왼쪽 팀(스터디) 목록. */
  list: ReactNode;
  /** 오른쪽을 흰 상자로 그린다. 고를 팀이 없어 빈 안내만 둘 때는 끈다. */
  isPanelBoxed: boolean;
  children: ReactNode;
}

/** 왼쪽 목록, 가운데 너비 손잡이, 오른쪽 입력 패널. 전체 화면이면 패널만 보인다. */
export function InputSplitLayout({
  isFullScreen,
  list,
  isPanelBoxed,
  children,
}: InputSplitLayoutProps) {
  const { containerRef, listStyle, divider } = useSplitRatio();
  const panelRef = useRef<HTMLDivElement>(null);
  // 확장·축소 때 들어오는 움직임을 다시 튼다. key로 다시 그리면 입력 중이던 값과 포커스가 사라진다.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.animation = 'none';
    void panel.offsetWidth; // 스타일을 바로 반영해야 움직임이 처음부터 다시 시작한다.
    panel.style.animation = '';
  }, [isFullScreen]);
  return (
    <div
      ref={containerRef}
      className={`relative w-full flex-1 min-h-0 transition-all ${
        isFullScreen ? 'block h-full' : 'flex flex-row gap-0 h-full min-w-0'
      }`}
    >
      {!isFullScreen && (
        <div style={listStyle} className="shrink-0 space-y-2.5 h-full overflow-y-auto pr-2">
          {list}
        </div>
      )}

      {!isFullScreen && <SplitDivider {...divider} />}

      <div
        ref={panelRef}
        className={`min-w-0 flex-1 h-full overflow-y-auto ${
          isPanelBoxed
            ? `rounded-md border border-slate-200/90 bg-white p-6 lg:p-7 space-y-5 ${isFullScreen ? SPLIT_PANEL_EXPAND : SPLIT_PANEL_ENTER}`
            : ''
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/** HOST 계정 목록 위의 담당 팀 머리말. */
export function HostListHeader() {
  return (
    <div className="flex items-center justify-between px-1 pb-1">
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
          내 담당 팀
        </span>
        <span className="px-1.5 py-0.2 rounded text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
          HOST 전용
        </span>
      </div>
    </div>
  );
}

interface TeamCardProps {
  title: string;
  /** 둘째 줄. 예: '팀장: 홍길동'. 없으면 이름만 보인다. */
  subtitle?: string;
  isSelected: boolean;
  onSelect: () => void;
  /** ADV 팀 카드처럼 위아래 여백을 조금 줄인다. */
  isCompact?: boolean;
}

/** 목록의 팀(스터디) 카드. */
export function TeamCard({ title, subtitle, isSelected, onSelect, isCompact }: TeamCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={isSelected}
      className={`relative block w-full text-left rounded-md border transition-all cursor-pointer group select-none ${
        isCompact ? 'p-3.5' : 'p-4'
      } ${
        isSelected
          ? 'bg-slate-100/80 border-slate-300 shadow-2xs'
          : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className={`${isCompact ? 'space-y-0.5' : 'space-y-1'} min-w-0 flex-1`}>
          <h4 className="text-sm font-semibold text-slate-900">
            <FadeOverflowText text={title} />
          </h4>
          {subtitle && <p className="text-xs text-slate-500 font-normal">{subtitle}</p>}
        </div>
        <ChevronRight
          size={16}
          className={`shrink-0 transition-transform ${
            isSelected
              ? 'text-slate-500 translate-x-0.5'
              : 'text-slate-300 group-hover:text-slate-500'
          }`}
        />
      </div>
    </button>
  );
}

interface PanelHeaderProps {
  title: string;
  isHost: boolean;
  isFullScreen: boolean;
  onToggleFullScreen: () => void;
  /** 제출 상태와 제출·취소 버튼. 전체 화면 버튼 왼쪽에 둔다. */
  children?: ReactNode;
}

/** 오른쪽 패널 머리: 팀 이름, 제출 상태, 전체 화면 버튼. */
export function PanelHeader({
  title,
  isHost,
  isFullScreen,
  onToggleFullScreen,
  children,
}: PanelHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100 flex-wrap">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-xl sm:text-2xl font-bold text-slate-950 tracking-tight leading-snug min-w-0">
            <FadeOverflowText text={title} />
          </h3>
          {isHost && (
            <span className="shrink-0 px-2.5 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs">
              HOST 담당 팀
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {children}

        <div className="flex items-center gap-1 shrink-0 ml-1 border-l border-slate-200 pl-2">
          <ExpandButton isExpanded={isFullScreen} onToggle={onToggleFullScreen} />
        </div>
      </div>
    </div>
  );
}

interface SubmissionLabelProps {
  /** 예: '제출 완료', '승인 대기'. */
  label: string;
  /** 제출 시각. 없으면 상태만 보인다. */
  time?: string | null;
}

/** 패널 머리의 제출 상태 글자. */
export function SubmissionLabel({ label, time }: SubmissionLabelProps) {
  return (
    <div className="flex items-center">
      <div className="inline-flex h-8 items-center gap-2 text-xs text-slate-700 select-none">
        <span className="font-semibold">{label}</span>
        {time && (
          <span className="border-l border-slate-200 pl-2 text-xs font-normal tabular-nums text-slate-500">
            {time}
          </span>
        )}
      </div>
    </div>
  );
}

/** 수정 모드를 끝내고 저장하지 않은 입력을 버리는 버튼. */
export function CancelEditButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        className="px-3 py-1.5 rounded-sm text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 shadow-2xs transition-all cursor-pointer"
      >
        취소
      </button>
    </div>
  );
}

interface SubmitIconButtonProps {
  /** 있으면 버튼을 막고, 마우스를 올리면 금지 표시와 이 이유가 뜬다. */
  blockedReason: string | null;
  onClick: () => void;
}

/** 제출: 종이비행기 아이콘 버튼(다른 아이콘 버튼처럼 배경 없음, 아이콘은 조금 더 진하게). */
export function SubmitIconButton({ blockedReason, onClick }: SubmitIconButtonProps) {
  const isBlocked = blockedReason !== null;
  return (
    <Tooltip label={blockedReason ?? '제출'} align="end" isBlocked={isBlocked}>
      <button
        type="button"
        onClick={onClick}
        disabled={isBlocked}
        aria-label={isBlocked ? `제출 (${blockedReason})` : '제출'}
        className={`inline-flex size-8 items-center justify-center rounded-sm transition-colors ${
          isBlocked
            ? 'pointer-events-none text-slate-300'
            : 'cursor-pointer text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Send size={14} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

interface MemberThProps {
  id: string;
  label: string;
  resize: ColumnResize;
  /** 끌기 전 너비(px). 없으면 남는 폭을 채운다. */
  width: number | undefined;
  minWidth?: number;
  /** 남는 폭을 채우는 칸(출결·누적 출석)처럼 좌우 여백을 조금 더 둔다. */
  isWide?: boolean;
  /** 글자 대신 보일 두 줄 머리글. label은 열 너비 조절 손잡이의 이름으로 계속 쓴다. */
  heading?: ReactNode;
  children?: ReactNode;
}

/** 팀원 표의 머리 칸(끌어서 너비를 바꾸는 손잡이 포함). */
export function MemberTh({
  id,
  label,
  resize,
  width,
  minWidth,
  isWide,
  heading,
  children,
}: MemberThProps) {
  return (
    <th
      data-column-id={id}
      style={{ width, minWidth }}
      className={`relative text-center ${isWide ? 'px-3' : 'px-2'} ${heading ? 'py-1' : 'py-4'} ${TEXT_BODY} font-semibold bg-slate-100`}
    >
      {heading ?? <div className="h-5 flex items-center justify-center">{label}</div>}
      {children}
      <ColumnResizeHandle {...resize.handleProps(id, label)} />
    </th>
  );
}

interface StatusButtonsProps<T extends string> {
  value: T | undefined;
  /** tone은 버튼 색을 고르는 출결 상태다. */
  options: readonly { value: T; label: string; tone: AttendanceStatus }[];
  /** 세션이 열리기 전처럼 버튼만 보이고 고를 수 없을 때. */
  disabled?: boolean;
  onSelect: (value: T) => void;
}

/** 표 칸 안의 출결 고르기 버튼 묶음. */
export function StatusButtons<T extends string>({
  value,
  options,
  disabled = false,
  onSelect,
}: StatusButtonsProps<T>) {
  return (
    <div className="flex items-center justify-center w-full px-1">
      <div
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        className={`grid w-full p-0.5 rounded-md bg-slate-100/90 border border-slate-200/60 font-sans select-none gap-0.5 shadow-2xs ${
          options.length > 2 ? 'max-w-[210px] min-w-[195px]' : 'max-w-[140px] min-w-[130px]'
        }`}
      >
        {options.map((option) => {
          const styleCfg = ATTEND_STATUS_STYLES[option.tone];
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onSelect(option.value)}
              disabled={disabled}
              aria-pressed={option.value === value}
              className={`py-1 text-xs font-semibold rounded transition-all text-center whitespace-nowrap px-0.5 ${
                disabled
                  ? 'cursor-not-allowed opacity-50 ' + styleCfg.inactive
                  : 'cursor-pointer ' +
                    (option.value === value ? styleCfg.active : styleCfg.inactive)
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: '출석',
  remote: '비대면',
  late: '지각',
  earlyLeave: '조퇴',
  absent: '결석',
  excusedAbsent: '인정결석',
  unexcusedLate: '무단지각',
  unexcusedAbsent: '무단결석',
  unmarked: '미정',
};

/** 고칠 수 없을 때 표 칸에 보이는 출결 글자. label을 주면 그 글자로 보인다. */
export function StatusText({
  status,
  label = STATUS_LABEL[status],
}: {
  status: AttendanceStatus;
  label?: string;
}) {
  return (
    <div className="flex items-center justify-center h-8 font-sans text-sm">
      <span className={ATTEND_STATUS_TEXT[status]}>{label}</span>
    </div>
  );
}
