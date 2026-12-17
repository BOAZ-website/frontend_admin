import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Maximize2, Minimize2, Pencil, Send } from 'lucide-react';

import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { useSplitRatio } from '@/shared/lib/useSplitRatio';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { BRAND_SELECTED } from '@/shared/ui/modalStyles';
import { SplitDivider } from '@/shared/ui/SplitView';
import { ColumnResizeHandle } from '@/shared/ui/table/ColumnResizeHandle';
import type { ColumnResize } from '@/shared/ui/table/useColumnResize';
import { Tooltip } from '@/shared/ui/Tooltip';

/** 출결 입력(ADV·스터디) 화면이 같이 쓰는 조각. 두 탭의 모양을 같게 둔다. */

type Period = '방학' | '학기';

const PERIODS: readonly Period[] = ['방학', '학기'];

const ATTEND_STATUS_STYLES: Record<AttendanceStatus, { active: string; inactive: string }> = {
  present: {
    active: 'bg-[#def2e6] text-[#0f5132] font-bold border border-[#b6e3c9] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#0f5132] hover:bg-white/60 border border-transparent font-normal',
  },
  late: {
    active: 'bg-[#fceed2] text-[#7c4a03] font-bold border border-[#f5d5a4] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#7c4a03] hover:bg-white/60 border border-transparent font-normal',
  },
  earlyLeave: {
    active: 'bg-[#fef3c7] text-[#7c4a03] font-bold border border-[#fde68a] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#7c4a03] hover:bg-white/60 border border-transparent font-normal',
  },
  absent: {
    active: 'bg-[#fce4e6] text-[#8a1c32] font-bold border border-[#f8b4bc] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#8a1c32] hover:bg-white/60 border border-transparent font-normal',
  },
  excusedAbsent: {
    active: 'bg-[#eff6ff] text-[#1e40af] font-bold border border-[#bfdbfe] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#1e40af] hover:bg-white/60 border border-transparent font-normal',
  },
  remote: {
    active: 'bg-[#eef2ff] text-[#4338ca] font-bold border border-[#c7d2fe] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#4338ca] hover:bg-white/60 border border-transparent font-normal',
  },
  unexcusedLate: {
    active: 'bg-[#fff7ed] text-[#c2410c] font-bold border border-[#fed7aa] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#c2410c] hover:bg-white/60 border border-transparent font-normal',
  },
  unexcusedAbsent: {
    active: 'bg-[#fee2e2] text-[#991b1b] font-bold border border-[#fca5a5] shadow-2xs',
    inactive:
      'text-slate-500 hover:text-[#991b1b] hover:bg-white/60 border border-transparent font-normal',
  },
  unmarked: {
    active: 'bg-[#e9eef4] text-slate-800 font-bold border border-slate-300 shadow-2xs',
    inactive:
      'text-slate-500 hover:text-slate-700 hover:bg-white/60 border border-transparent font-normal',
  },
};

/** 표 머리 오른쪽에 수정·저장 아이콘 버튼을 놓는 자리. 버튼은 이 안에서 공용 말풍선(Tooltip)으로 감싼다. */
const EDIT_ICON_SLOT_CLASS = 'absolute right-2 top-1/2 z-10 -translate-y-1/2';
const EDIT_ICON_BUTTON_CLASS =
  'inline-flex size-8 items-center justify-center rounded-sm border border-slate-200 bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-800 cursor-pointer';

interface InputPageHeaderProps {
  title: string;
  period: Period;
  onPeriodChange: (period: Period) => void;
}

/** 제목과 방학/학기 전환. */
export function InputPageHeader({ title, period, onPeriodChange }: InputPageHeaderProps) {
  return (
    <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 flex-wrap gap-3 shrink-0">
      <div className="flex items-center gap-3.5">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h2>

        <div className="flex items-center p-0.5 rounded-md bg-slate-100/90 border border-slate-200/80 text-xs font-semibold select-none">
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
  }[];
  activeId: number;
  onSelect: (id: number) => void;
  /** 화살표 버튼 이름에 쓰는 단위. 예: '주차', '회차'. */
  unit: string;
  /** 바뀌면 맨 앞으로 스크롤한다(방학/학기 전환, 다른 스터디 선택). */
  resetKey: string;
}

/** 가로로 넘기는 번호 버튼 줄. 넘칠 때만 양쪽 화살표를 보인다. */
export function NumberTabBar({ items, activeId, onSelect, unit, resetKey }: NumberTabBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      setCanScrollLeft(scrollLeft > 4);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 4);
    }
  };

  useEffect(() => {
    checkScroll();
    window.addEventListener('resize', checkScroll);
    return () => window.removeEventListener('resize', checkScroll);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
    checkScroll();
  }, [resetKey]);

  const handleScroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({ left: direction === 'left' ? -240 : 240, behavior: 'smooth' });
      setTimeout(checkScroll, 300);
    }
  };

  return (
    <div className="relative flex items-center shrink-0 w-full pt-0.5 pb-2.5">
      {canScrollLeft && (
        <div className="absolute left-0 z-20 flex items-center h-full pr-4 bg-gradient-to-r from-slate-50 via-slate-50/90 to-transparent pointer-events-none">
          <button
            type="button"
            onClick={() => handleScroll('left')}
            className="pointer-events-auto w-6 h-6 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-700 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
            title={`이전 ${unit} 보기`}
          >
            <ChevronLeft size={13} />
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={checkScroll}
        className="flex items-center gap-1.5 overflow-x-auto py-1 px-1 w-full flex-nowrap"
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={item.isBlocked}
            onClick={() => onSelect(item.id)}
            title={item.title}
            aria-pressed={item.id === activeId}
            className={`w-[58px] h-[34px] rounded-sm text-xs font-bold transition-colors flex items-center justify-center shrink-0 select-none relative ${
              item.isBlocked
                ? 'cursor-not-allowed border border-slate-200/60 bg-slate-100/60 text-slate-300'
                : item.id === activeId
                  ? BRAND_SELECTED + ' cursor-pointer'
                  : item.isFuture
                    ? 'text-slate-500 hover:text-slate-700 bg-slate-50/70 border border-slate-200/70 cursor-pointer'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 bg-white border border-slate-200/90 shadow-2xs cursor-pointer'
            }`}
          >
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {canScrollRight && (
        <div className="absolute right-0 z-20 flex items-center h-full pl-4 bg-gradient-to-l from-slate-50 via-slate-50/90 to-transparent pointer-events-none">
          <button
            type="button"
            onClick={() => handleScroll('right')}
            className="pointer-events-auto w-6 h-6 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-700 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
            title={`다음 ${unit} 보기`}
          >
            <ChevronRight size={13} />
          </button>
        </div>
      )}
    </div>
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
  const { containerRef, listStyle, divider } = useSplitRatio(24);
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
        className={`min-w-0 flex-1 h-full overflow-y-auto ${
          isPanelBoxed
            ? 'rounded-md border border-slate-200/90 bg-white p-6 lg:p-7 space-y-5 animate-in slide-in-from-right duration-150'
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
          <button
            type="button"
            onClick={onToggleFullScreen}
            className="p-1.5 rounded-sm text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer flex items-center gap-0.5 text-xs font-semibold"
            title={isFullScreen ? '분할 뷰로 축소' : '전체 화면으로 확장'}
          >
            {isFullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>
    </div>
  );
}

interface SubmissionLabelProps {
  /** 예: '제출 완료', '검토 대기'. */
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

interface HeaderIconButtonProps {
  /** edit: 연필(수정 시작), save: 체크(수정 사항 저장). */
  kind: 'edit' | 'save';
  /** 있으면 버튼을 흐리게 막고, 마우스를 올리면 금지 표시와 이 이유가 뜬다. */
  blockedReason?: string | null;
  onClick?: () => void;
}

/** 표 머리 오른쪽의 수정(연필)·저장(체크) 버튼. */
export function HeaderIconButton({ kind, blockedReason = null, onClick }: HeaderIconButtonProps) {
  const label = kind === 'edit' ? '출결 수정' : '수정 사항 저장';
  const icon =
    kind === 'edit' ? (
      <Pencil size={14} aria-hidden="true" />
    ) : (
      <Check size={15} strokeWidth={2} aria-hidden="true" />
    );
  return (
    <span className={EDIT_ICON_SLOT_CLASS}>
      {blockedReason !== null ? (
        <Tooltip label={blockedReason} align="end" isBlocked>
          <button
            type="button"
            disabled
            aria-label={`${label} (${blockedReason})`}
            // 쓸 수 없는 버튼은 마우스 동작을 감싼 칸(말풍선)에 넘긴다.
            className="pointer-events-none inline-flex size-8 items-center justify-center rounded-sm border border-slate-200 bg-slate-50 text-slate-300"
          >
            {icon}
          </button>
        </Tooltip>
      ) : (
        <Tooltip label={label} align="end">
          <button
            type="button"
            onClick={onClick}
            className={EDIT_ICON_BUTTON_CLASS}
            aria-label={label}
          >
            {icon}
          </button>
        </Tooltip>
      )}
    </span>
  );
}

interface MemberThProps {
  id: string;
  label: string;
  resize: ColumnResize;
  /** 끌기 전 너비(px). 없으면 남는 폭을 채운다. */
  width: number | undefined;
  minWidth?: number;
  /** 넓은 칸(비고·누적 출석)처럼 좌우 여백을 조금 더 둔다. */
  isWide?: boolean;
  children?: ReactNode;
}

/** 팀원 표의 머리 칸(끌어서 너비를 바꾸는 손잡이 포함). */
export function MemberTh({ id, label, resize, width, minWidth, isWide, children }: MemberThProps) {
  return (
    <th
      data-column-id={id}
      style={{ width, minWidth }}
      className={`relative text-center ${isWide ? 'px-3' : 'px-2'} py-4 text-[#4b4d52] font-semibold bg-slate-100`}
    >
      <div className="h-5 flex items-center justify-center">{label}</div>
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
        className="grid w-full p-0.5 rounded-md bg-slate-100/90 border border-slate-200/60 font-sans select-none gap-0.5 shadow-2xs max-w-[140px] min-w-[130px]"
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

const STATUS_TEXT: Record<AttendanceStatus, { label: string; className: string }> = {
  present: { label: '출석', className: 'text-emerald-600 font-semibold' },
  remote: { label: '비대면', className: 'text-indigo-600 font-semibold' },
  late: { label: '지각', className: 'text-amber-600 font-semibold' },
  earlyLeave: { label: '조퇴', className: 'text-amber-700 font-semibold' },
  absent: { label: '결석', className: 'text-rose-600 font-semibold' },
  excusedAbsent: { label: '인정결석', className: 'text-blue-600 font-semibold' },
  unexcusedLate: { label: '무단지각', className: 'text-orange-600 font-semibold' },
  unexcusedAbsent: { label: '무단결석', className: 'text-red-700 font-semibold' },
  unmarked: { label: '미정', className: 'text-slate-500 font-normal' },
};

/** 고칠 수 없을 때 표 칸에 보이는 출결 글자. */
export function StatusText({ status }: { status: AttendanceStatus }) {
  const { label, className } = STATUS_TEXT[status];
  return (
    <div className="flex items-center justify-center h-8 font-sans text-sm">
      <span className={className}>{label}</span>
    </div>
  );
}
