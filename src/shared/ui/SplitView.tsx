import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, GripVertical, Maximize2, Minimize2 } from 'lucide-react';
import { FadeOverflowText } from './FadeOverflowText';
import { TrashIcon } from './TrashIcon';

import { useSplitRatio } from '@/shared/lib/useSplitRatio';

/** 분할 화면 오른쪽 창이 열리거나 확장에서 분할로 돌아올 때: 오른쪽에서 들어온다. */
export const SPLIT_PANEL_ENTER =
  'animate-in slide-in-from-right duration-150 motion-reduce:animate-none';
/** 오른쪽 창을 전체 화면으로 확장할 때: 가운데에서 커진다. */
export const SPLIT_PANEL_EXPAND =
  'animate-in zoom-in-95 fade-in duration-200 motion-reduce:animate-none';

/** 열려 있으면 Escape를 먼저 쓰는 것: 창(Radix Popover·고정 말풍선 포함), 선택 목록, 메뉴, 말풍선. */
const ESCAPE_OWNERS = '[role="dialog"], [role="listbox"], [role="menu"], [role="tooltip"]';

interface ExpandButtonProps {
  isExpanded: boolean;
  onToggle: () => void;
  /** 좁은 화면(640px 미만)에서는 확장 전 버튼을 숨긴다. 확장한 뒤에는 되돌릴 수 있게 늘 보인다. */
  hidesOnNarrow?: boolean;
}

/** 출결 분할 화면 오른쪽 패널의 확장·축소 버튼. 확장한 동안에는 Escape로도 축소한다. */
export function ExpandButton({ isExpanded, onToggle, hidesOnNarrow = false }: ExpandButtonProps) {
  // 숨긴 화면(<Activity>)에서는 effect가 정리되어 키를 받지 않는다.
  useEffect(() => {
    if (!isExpanded) return;
    const collapseOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const target = event.target as Element;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
      // 숨긴 화면에 남은 창은 세지 않는다.
      const owners = [...document.querySelectorAll(ESCAPE_OWNERS)];
      if (owners.some((owner) => owner.getClientRects().length > 0)) return;
      event.preventDefault();
      onToggle();
    };
    // 캡처 단계에서 받는다. 나중에 받으면 창·목록이 먼저 닫혀, 열려 있었는지 알 수 없다.
    window.addEventListener('keydown', collapseOnEscape, true);
    return () => window.removeEventListener('keydown', collapseOnEscape, true);
  }, [isExpanded, onToggle]);

  // 축소하면 주차·회차 줄이 패널 밖에 새로 그려져, 거기 있던 포커스가 사라진다. 그때만 이 버튼으로 옮긴다.
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasExpandedRef = useRef(isExpanded);
  useEffect(() => {
    const hasCollapsed = wasExpandedRef.current && !isExpanded;
    wasExpandedRef.current = isExpanded;
    if (hasCollapsed && document.activeElement === document.body) {
      buttonRef.current?.focus({ preventScroll: true });
    }
  }, [isExpanded]);

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onToggle}
      className={`cursor-pointer items-center rounded-sm p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 ${hidesOnNarrow && !isExpanded ? 'hidden sm:flex' : 'flex'}`}
      title={isExpanded ? '분할 뷰로 축소' : '전체 화면으로 확장'}
      // 펼침 여부는 aria-expanded가 읽어 주므로 이름은 상태에 따라 바꾸지 않는다.
      aria-label="패널 전체 화면"
      aria-expanded={isExpanded}
    >
      {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
    </button>
  );
}

interface SplitViewProps {
  /** 왼쪽 목록의 화면 읽기 프로그램용 이름. */
  listLabel: string;
  /** 스크롤되는 목록. */
  list: ReactNode;
  /** 오른쪽 상세 패널을 열었는지. */
  isOpen: boolean;
  panelTitle: string;
  /** 제목 바로 오른쪽에 붙이는 태그. 예: '진행 중'. */
  titleTag?: ReactNode;
  /**
   * 있으면 제목 글자 대신 빈 자리를 두고 이 함수로 넘긴다. 패널 내용이 그 자리에 제목을 그려 넣는다(createPortal).
   * 제목에서 바로 이름을 고칠 때 쓴다(예: 진행 예정 반기). panelTitle은 패널 이름(aria-label)으로 계속 쓴다.
   */
  titleSlotRef?: (element: HTMLElement | null) => void;
  /** 오른쪽 상세 패널 내용. */
  children: ReactNode;
  /** 제목 아래 구분선을 그린다. 패널 내용이 탭 밑줄로 시작하면 꺼서 선이 두 줄로 보이지 않게 한다. */
  hasTitleDivider?: boolean;
}

/**
 * 시스템·계정 화면의 분할 화면. 출결(BASE·ADV·스터디)의 분할 화면과 같다:
 * 왼쪽 목록에서 고르면 오른쪽에 상세 패널이 열리고, 가운데 막대로 너비를 바꾸고,
 * 패널을 전체 화면으로 키우거나 닫을 수 있다. 목록과 패널은 따로 스크롤된다.
 */
export function SplitView({
  listLabel,
  list,
  isOpen,
  panelTitle,
  titleTag,
  titleSlotRef,
  children,
  hasTitleDivider = true,
}: SplitViewProps) {
  const { containerRef, listStyle, divider } = useSplitRatio();
  const [isFullScreen, setIsFullScreen] = useState(false);
  // 패널이 닫히면 전체 화면도 푼다. 다시 열 때는 분할 화면으로 시작한다.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setIsFullScreen(false);
  }

  return (
    <div
      ref={containerRef}
      className={`relative h-[calc(100vh-12rem)] min-h-[420px] w-full ${
        isOpen && !isFullScreen ? 'flex min-w-0 flex-row gap-0' : 'block'
      }`}
    >
      {/* 왼쪽: 목록 */}
      {(!isOpen || !isFullScreen) && (
        <aside
          style={isOpen ? listStyle : undefined}
          className={`flex h-full shrink-0 flex-col gap-2 ${isOpen ? 'pr-2' : 'w-full'}`}
          aria-label={listLabel}
        >
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{list}</div>
        </aside>
      )}

      {isOpen && !isFullScreen && <SplitDivider {...divider} />}

      {/* 오른쪽: 상세 패널 */}
      {isOpen && (
        <section
          className={`flex h-full min-w-0 flex-1 flex-col space-y-4 overflow-y-auto *:shrink-0 overscroll-contain rounded-md border border-slate-200/90 bg-white p-6 lg:p-7 ${SPLIT_PANEL_ENTER}`}
          aria-label={panelTitle}
        >
          <div
            className={`flex items-center justify-between gap-4 ${hasTitleDivider ? 'border-b border-slate-100 pb-3' : ''}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              {/* 전체 화면에서는 제목 왼쪽에 목록으로 돌아가는 화살표를 둔다(서류 평가 지원자 상세의 ← 와 같은 모양). */}
              {isFullScreen && (
                <button
                  type="button"
                  onClick={() => setIsFullScreen(false)}
                  className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  title="목록으로"
                  aria-label="목록으로"
                >
                  <ArrowLeft size={18} aria-hidden="true" />
                </button>
              )}
              <h3
                className={`min-w-0 text-xl font-bold leading-snug tracking-tight text-slate-950 sm:text-2xl ${titleSlotRef ? 'truncate' : ''}`}
              >
                {titleSlotRef ? (
                  <span ref={titleSlotRef} className="contents" />
                ) : (
                  <FadeOverflowText text={panelTitle} />
                )}
              </h3>
              {titleTag && <div className="shrink-0">{titleTag}</div>}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setIsFullScreen(!isFullScreen)}
                className="hidden cursor-pointer items-center rounded-sm p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 sm:flex"
                title={isFullScreen ? '분할 뷰로 축소' : '전체 화면으로 확장'}
                aria-label={isFullScreen ? '분할 뷰로 축소' : '전체 화면으로 확장'}
              >
                {isFullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
            </div>
          </div>

          {children}
        </section>
      )}
    </div>
  );
}

interface SplitDividerProps {
  isDragging: boolean;
  onDragStart: () => void;
}

/** 목록과 패널 사이 너비 조절 손잡이. useSplitRatio의 divider를 그대로 넘겨 쓴다. */
export function SplitDivider({ isDragging, onDragStart }: SplitDividerProps) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="목록 너비 조절"
      onMouseDown={(event) => {
        event.preventDefault();
        onDragStart();
      }}
      onTouchStart={onDragStart}
      className={`group z-20 -mx-1 flex w-4 shrink-0 cursor-col-resize touch-none select-none items-center justify-center self-stretch py-12 transition-colors ${
        isDragging ? 'bg-slate-200/50' : 'hover:bg-slate-100/80'
      }`}
      title="마우스로 드래그하여 패널 너비 조절"
    >
      <div
        className={`flex w-1 flex-col items-center justify-center rounded-full transition-all ${
          isDragging
            ? 'h-20 bg-slate-700'
            : 'h-14 bg-slate-300 group-hover:h-16 group-hover:bg-slate-500'
        }`}
      >
        <GripVertical
          size={10}
          className="text-white opacity-0 transition-opacity group-hover:opacity-100"
        />
      </div>
    </div>
  );
}

interface SplitListItemProps {
  label: string;
  isSelected: boolean;
  onSelect: () => void;
  /** 있으면 오른쪽 화살표 자리에 휴지통 버튼을 둔다. */
  onDelete?: () => void;
  /** 있으면 오른쪽 화살표 자리에 이 버튼을 둔다(예: 점수 규칙의 ⋯ 메뉴). onDelete와 함께 쓰지 않는다. */
  action?: ReactNode;
}

/** 분할 화면 목록의 한 칸: 이름만 보여 준다. 출결 분할 화면의 팀 카드와 같은 모양이다. */
export function SplitListItem({
  label,
  isSelected,
  onSelect,
  onDelete,
  action,
}: SplitListItemProps) {
  const hasButton = Boolean(onDelete || action);
  return (
    // 버튼 안에 버튼을 둘 수 없어 휴지통·설정 버튼은 칸 위에 겹쳐 놓는다.
    <div className="relative">
      <button
        type="button"
        onClick={onSelect}
        aria-current={isSelected ? 'true' : undefined}
        className={`group relative flex w-full shrink-0 cursor-pointer select-none items-center justify-between gap-3 rounded-md border p-4 text-left transition-all ${
          hasButton ? 'pr-12' : ''
        } ${
          isSelected
            ? 'border-slate-300 bg-slate-100/80'
            : 'border-slate-200 bg-white hover:border-slate-300'
        }`}
      >
        <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900">
          <FadeOverflowText text={label} />
        </span>
        {!hasButton && (
          <ChevronRight
            size={16}
            aria-hidden="true"
            className={`shrink-0 transition-transform ${
              isSelected
                ? 'translate-x-0.5 text-slate-500'
                : 'text-slate-300 group-hover:text-slate-500'
            }`}
          />
        )}
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`${label} 삭제`}
          title={`${label} 삭제`}
          className="absolute right-3 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
        >
          <TrashIcon size={15} />
        </button>
      )}
      {action && <div className="absolute right-3 top-1/2 -translate-y-1/2">{action}</div>}
    </div>
  );
}
