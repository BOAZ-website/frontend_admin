import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Ban, X } from 'lucide-react';
import { HOVER_CARD_OPEN_DELAY_MS, isPointIn, trackPointerOutside } from '@/shared/lib/hoverCard';

interface TooltipProps {
  /** 말풍선에 보일 글자. 예: 'CSV 다운로드'. */
  label: string;
  /**
   * 말풍선 가로 위치. 'center'는 버튼 가운데, 'end'는 버튼 오른쪽 끝에 맞춘다.
   * 화면 오른쪽 끝에 붙은 버튼은 'end'로 두면 말풍선이 화면 밖으로 나가지 않는다.
   * 'start'는 버튼 왼쪽 끝에 맞춰 오른쪽으로 펼친다(이웃 줄 글자를 덜 가리게).
   */
  align?: 'center' | 'end' | 'start';
  /** 말풍선 위치. 기본은 버튼 아래(bottom), 'top'은 버튼 위다. 'left'는 흰 상자(card)만: 버튼 왼쪽에 위를 맞춰 띄워 아래 줄을 가리지 않는다. */
  side?: 'bottom' | 'top' | 'left' | 'right';
  /**
   * true면 버튼을 지금 쓸 수 없다는 뜻으로, 말풍선 앞에 금지 표시를 붙이고 label에 그 이유를 쓴다.
   * 쓸 수 없는(disabled) 버튼은 마우스 동작을 받지 않으므로, 말풍선은 버튼을 감싼 칸에서 띄운다.
   */
  isBlocked?: boolean;
  /** 주면 검은 말풍선 대신 이 내용을 흰 상자(달력 주차 요약과 같은 모양)로 띄운다. 예: 달력 공휴일. */
  card?: ReactNode;
  /** 감싸는 상자에 더할 클래스. 예: 말줄임표로 자를 글자의 최대 너비. */
  className?: string;
  /**
   * card와 함께 쓴다. true면 누를 때 흰 상자를 고정한다(달력 주차 요약과 같다): 마우스를 빼도 닫히지 않고,
   * 닫기 버튼·Esc·상자 밖 누르기로 닫는다. 다시 누르면 닫는다.
   */
  isPinnable?: boolean;
  /** true면 말풍선을 띄우지 않는다. 감싸는 상자는 그대로 두어, 켜고 끌 때 안쪽 요소가 다시 만들어지지 않는다. */
  isDisabled?: boolean;
  children: ReactNode;
}

const GAP = 6;
/** 마우스 끝에서 말풍선 왼쪽 위 모서리까지의 거리(px). 마우스 화살표에 글자가 가리지 않게 띄운다. */
const CURSOR_GAP = 14;
/** 말풍선이 화면 왼쪽·오른쪽 끝과 떨어지는 최소 거리(px). */
const VIEWPORT_MARGIN = 8;
/** 흰 상자가 스크롤 영역 아래로 잘릴 때 스크롤해서 남기는 여백(px). */
const CARD_SCROLL_MARGIN = 12;
/** 흰 상자를 보이려고 스크롤하는 동안 마우스가 버튼에서 벗어나도 닫지 않는 시간(부드러운 스크롤 길이). */
const CARD_SCROLL_HOLD_MS = 500;

/**
 * 지금 열린 말풍선을 닫는 함수. 말풍선은 한 번에 하나만 둔다.
 */
let closeOpenTooltip: (() => void) | null = null;
/** 눌러서 고정한 흰 상자의 닫기 함수. 고정한 동안 다른 버튼에 마우스만 올려서는 그 상자를 닫지 않는다. */
let pinnedTooltip: (() => void) | null = null;

/** 가장 가까운, 세로로 스크롤되는 조상. 없으면 null. */
const scrollParentOf = (element: HTMLElement): HTMLElement | null => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight)
      return node;
  }
  return null;
};

/**
 * 아이콘 버튼 등에 붙이는 말풍선. 브라우저 기본 말풍선(title)은 한참 뒤에 뜨므로,
 * 마우스를 올리거나 키보드로 버튼에 오면 바로 뜨는 말풍선을 쓴다.
 * 말풍선은 화면 맨 위층(document.body)에 띄워, 표·목록처럼 스크롤되거나 고정된 영역 안의 버튼이라도
 * 잘리거나 다른 요소에 가리지 않는다. 버튼에는 화면 읽기 프로그램용 이름(aria-label)을 따로 붙인다.
 */
export function Tooltip({
  label,
  align = 'center',
  side = 'bottom',
  isBlocked = false,
  card,
  className = '',
  isDisabled = false,
  isPinnable = false,
  children,
}: TooltipProps) {
  // 효과의 의존성에는 JSX(card) 대신 참/거짓을 쓴다. JSX는 그릴 때마다 새 값이라 효과가 매번 다시 돈다.
  const isCard = card !== undefined;
  // 검은 말풍선은 마우스 오른쪽 아래에 떠서 마우스를 따라간다(아랫줄·이웃 버튼을 가리지 않게). 마우스를 받지 않고,
  // 벗어나거나 스크롤하면 닫는다. 키보드 포커스로 열리면 마우스 위치가 없으므로 align·side 자리에 띄운다.
  const atCursor = !isCard;
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
    isAtCursor?: boolean;
  } | null>(null);
  // atCursor일 때 마지막 마우스 위치. 마우스가 벗어나면 비워, 키보드 포커스로 열릴 때는 버튼 기준 자리를 쓴다.
  const cursorRef = useRef<{ x: number; y: number } | null>(null);
  const positionAtCursor = ({ x, y }: { x: number; y: number }) =>
    setPosition({ top: y + CURSOR_GAP, left: x + CURSOR_GAP, isAtCursor: true });
  // 다른 말풍선이 열릴 때 이 말풍선을 바로 닫는 함수. 인스턴스마다 하나로 고정해 누가 열려 있는지 비교한다.
  const [closeNow] = useState(() => () => {
    setIsOpen(false);
    setIsPinned(false);
  });
  useEffect(
    () => () => {
      if (closeOpenTooltip === closeNow) closeOpenTooltip = null;
    },
    [closeNow],
  );
  // 흰 상자를 보이려고 스크롤하는 동안은 버튼이 마우스 밑에서 움직여도 닫지 않는다.
  const holdOpenUntilRef = useRef(0);
  const open = () => {
    if (isDisabled) return;
    if (closeOpenTooltip !== closeNow) closeOpenTooltip?.();
    closeOpenTooltip = closeNow;
    setIsOpen(true);
  };
  // 다른 흰 상자가 고정돼 있으면 마우스를 올리거나 포커스가 와도 띄우지 않는다. 띄우면 고정한 상자가 닫힌다(말풍선은 한 번에 하나).
  // 누르는 것(togglePinned)은 open을 바로 불러 고정한 상자를 이 상자로 바꾼다.
  const openUnlessPinned = () => {
    if (pinnedTooltip && pinnedTooltip !== closeNow) return;
    open();
  };
  // 흰 상자는 달력 주차 요약과 같이 움직인다: 올리고 조금 뒤에 뜨고, 버튼에서 벗어나면 바로 닫는다.
  // 상자는 마우스를 받지 않는다. 다만 스크롤로 버튼이 마우스 밑에서 빠져 마우스가 상자 위에 남으면,
  // 상자와 버튼 밖으로 움직일 때까지 열어 둔다(상자는 마우스를 받지 않아 좌표로 본다).
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopTrackingRef = useRef<(() => void) | undefined>(undefined);
  const stopTracking = () => {
    stopTrackingRef.current?.();
    stopTrackingRef.current = undefined;
  };
  useEffect(
    () => () => {
      clearTimeout(openTimerRef.current);
      stopTracking();
    },
    [],
  );
  const openCardLater = () => {
    clearTimeout(openTimerRef.current);
    stopTracking();
    openTimerRef.current = setTimeout(openUnlessPinned, HOVER_CARD_OPEN_DELAY_MS);
  };
  const closeCard = (event: React.MouseEvent<HTMLSpanElement>) => {
    clearTimeout(openTimerRef.current);
    const isHeld = performance.now() < holdOpenUntilRef.current;
    if (!isHeld && !isPointIn(tooltipRef.current, event.clientX, event.clientY)) {
      close();
      return;
    }
    const anchor = event.currentTarget;
    stopTracking();
    stopTrackingRef.current = trackPointerOutside(
      () => [tooltipRef.current, anchor],
      close,
      () => performance.now() < holdOpenUntilRef.current,
    );
  };
  const close = () => {
    setIsOpen(false);
    setIsPinned(false);
  };
  // 고정한 상자는 마우스를 빼거나 포커스가 닫기 버튼으로 옮겨도 닫지 않는다.
  const closeUnlessPinned = (event: React.MouseEvent<HTMLSpanElement>) => {
    if (isPinned) return;
    cursorRef.current = null;
    if (card) closeCard(event);
    else close();
  };
  const togglePinned = () => {
    clearTimeout(openTimerRef.current);
    stopTracking();
    if (isPinned) {
      close();
      return;
    }
    open();
    setIsPinned(true);
  };
  useEffect(() => {
    if (!isPinned) return;
    pinnedTooltip = closeNow;
    return () => {
      if (pinnedTooltip === closeNow) pinnedTooltip = null;
    };
  }, [isPinned, closeNow]);
  // 고정한 동안 버튼과 상자 밖을 누르면 닫는다.
  useEffect(() => {
    if (!isPinned) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (anchorRef.current?.contains(target) || tooltipRef.current?.contains(target)) return;
      closeNow();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isPinned, closeNow]);

  // 열린 동안 Esc로 닫는다. 포커스는 버튼에 그대로 둔다(1.4.13).
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      setIsPinned(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // 열릴 때 버튼 위치를 재어 말풍선 자리를 정한다. 열린 동안 스크롤되면 다시 재어 버튼을 따라간다.
  useLayoutEffect(() => {
    if (!isOpen || !anchorRef.current) {
      setPosition(null);
      return;
    }
    const anchor = anchorRef.current;
    const measure = () => {
      if (cursorRef.current) {
        positionAtCursor(cursorRef.current);
        return;
      }
      const rect = anchor.getBoundingClientRect();
      if (isCard) {
        // 흰 상자는 왼쪽 위 모서리를 버튼 왼쪽 아래에 둔다. 마우스가 들어온 자리와 상관없이 늘 같은 곳에 뜬다.
        // 'left'면 오른쪽 위 모서리를 버튼 왼쪽 위에 둔다(translateX -100%).
        setPosition(
          side === 'left'
            ? { top: rect.top, left: rect.left - GAP }
            : { top: rect.bottom + GAP, left: rect.left },
        );
        return;
      }
      setPosition({
        top:
          side === 'right'
            ? rect.top + rect.height / 2
            : side === 'top'
              ? rect.top - GAP
              : rect.bottom + GAP,
        left:
          side === 'right'
            ? rect.right + GAP
            : align === 'end'
              ? rect.right
              : align === 'start'
                ? rect.left
                : rect.left + rect.width / 2,
      });
    };
    measure();
    // 마우스로 연 말풍선만 스크롤하면 닫는다. 키보드 포커스로 연 말풍선은 버튼을 따라간다(Tab으로 옮기면 브라우저가 스크롤한다).
    const onScroll = () => (cursorRef.current ? closeNow() : measure());
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, [isOpen, align, side, label, isBlocked, isCard, closeNow]);

  // 흰 상자가 스크롤 영역(예: 달력) 아래로 잘리면, 잘린 만큼만 부드럽게 스크롤해 보이게 한다. 열릴 때 한 번만 한다.
  const hasScrolledForCardRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      hasScrolledForCardRef.current = false;
      return;
    }
    const tooltip = tooltipRef.current;
    const anchor = anchorRef.current;
    if (!isCard || !tooltip || !anchor || !position || hasScrolledForCardRef.current) return;
    hasScrolledForCardRef.current = true;
    const scroller = scrollParentOf(anchor);
    if (!scroller) return;
    const overflow =
      tooltip.getBoundingClientRect().bottom -
      scroller.getBoundingClientRect().bottom +
      CARD_SCROLL_MARGIN;
    if (overflow <= 0) return;
    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    holdOpenUntilRef.current = performance.now() + CARD_SCROLL_HOLD_MS;
    scroller.scrollBy({ top: overflow, behavior: isReduced ? 'auto' : 'smooth' });
  }, [isOpen, isCard, position]);

  // 그려진 말풍선이 화면 왼쪽·오른쪽 끝에서 8px 안쪽에 들어오도록, 화면에 보이기 전에 가로로 옮긴다.
  // 오른쪽 끝은 스크롤 막대를 뺀 폭(clientWidth)으로 재고, 둘 다 넘치면 왼쪽 끝을 맞춘다.
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!tooltip || !position) return;
    const rect = tooltip.getBoundingClientRect();
    const maxRight = document.documentElement.clientWidth - VIEWPORT_MARGIN;
    const cursor = cursorRef.current;
    if (position.isAtCursor && cursor) {
      // 마우스 오른쪽 아래에 둘 자리가 모자라면 밀지 않고 반대쪽(왼쪽, 위)에 둔다. 밀면 말풍선이 마우스와 버튼을 덮는다.
      const fitsRight = cursor.x + CURSOR_GAP + rect.width <= maxRight;
      const fitsBelow = cursor.y + CURSOR_GAP + rect.height <= window.innerHeight - VIEWPORT_MARGIN;
      const left = fitsRight
        ? cursor.x + CURSOR_GAP
        : Math.max(VIEWPORT_MARGIN, cursor.x - CURSOR_GAP - rect.width);
      const top = fitsBelow ? cursor.y + CURSOR_GAP : cursor.y - CURSOR_GAP - rect.height;
      if (Math.abs(left - position.left) > 0.5 || Math.abs(top - position.top) > 0.5)
        setPosition({ ...position, left, top });
      return;
    }
    let shift = rect.right > maxRight ? maxRight - rect.right : 0;
    if (rect.left + shift < VIEWPORT_MARGIN) shift = VIEWPORT_MARGIN - rect.left;
    // 소수점 오차로 다시 옮기기를 되풀이하지 않게 0.5px 넘게 벗어날 때만 옮긴다.
    if (Math.abs(shift) > 0.5) setPosition({ ...position, left: position.left + shift });
  }, [position]);

  const translateX = position?.isAtCursor
    ? '0'
    : card
      ? side === 'left'
        ? '-100%'
        : '0'
      : side === 'right'
        ? '0'
        : align === 'end'
          ? '-100%'
          : align === 'start'
            ? '0'
            : '-50%';
  const translateY =
    card || position?.isAtCursor ? '0' : side === 'right' ? '-50%' : side === 'top' ? '-100%' : '0';

  return (
    <span
      ref={anchorRef}
      // 열린 동안 표시해, 감싼 내용이 in-data-open: 으로 강조될 수 있게 한다(예: 달력 공휴일 숫자).
      data-open={(isOpen && !isDisabled) || undefined}
      className={`relative inline-flex ${isBlocked ? 'cursor-not-allowed' : ''} ${className}`}
      onMouseEnter={
        card
          ? openCardLater
          : (event) => {
              if (atCursor) cursorRef.current = { x: event.clientX, y: event.clientY };
              openUnlessPinned();
            }
      }
      onMouseMove={
        atCursor
          ? (event) => {
              cursorRef.current = { x: event.clientX, y: event.clientY };
              if (isOpen) positionAtCursor(cursorRef.current);
            }
          : undefined
      }
      onMouseLeave={closeUnlessPinned}
      // 키보드로 옮긴 포커스(:focus-visible)에서만 연다. 팝업을 닫아 포커스가 버튼으로 돌아올 때처럼
      // 마우스로 쓰는 중에 코드가 옮긴 포커스로는 열지 않아, 마우스가 다른 곳에 있는데 말풍선이 남지 않는다.
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) openUnlessPinned();
      }}
      onBlur={() => !isPinned && close()}
      // 누르면 닫아, 버튼이 다른 화면을 열 때 말풍선이 남지 않게 한다. 고정할 수 있는 상자는 누르면 고정한다.
      onMouseDown={isPinnable && card ? undefined : close}
      onClick={isPinnable && card ? togglePinned : undefined}
    >
      {children}
      {isOpen &&
        !isDisabled &&
        position &&
        createPortal(
          <span
            ref={tooltipRef}
            role={isPinned ? 'dialog' : 'tooltip'}
            // 상자는 포털이지만 React 클릭은 감싼 버튼(togglePinned)까지 올라간다. 상자 안을 눌러도 닫히지 않게 끊는다.
            onClick={(event) => event.stopPropagation()}
            aria-label={isPinned ? label : undefined}
            style={{
              top: position.top,
              left: position.left,
              transform: `translate(${translateX}, ${translateY})`,
            }}
            className={
              card
                ? `${isPinned ? 'pr-7' : 'pointer-events-none'} fixed z-[10000] w-48 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-left text-xs font-normal text-slate-900 shadow-md`
                : `pointer-events-none fixed z-[10000] inline-flex w-max max-w-[calc(100%-16px)] items-center gap-1 wrap-anywhere rounded-sm bg-slate-800 px-2 py-1 text-xs font-normal text-white`
            }
          >
            {isPinned && (
              <button
                type="button"
                className="absolute right-1.5 top-1.5 inline-flex size-5 cursor-pointer items-center justify-center rounded-sm text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                aria-label={`${label} 닫기`}
                onClick={close}
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
            {card ?? (
              <>
                {isBlocked && (
                  <Ban size={11} className="shrink-0 text-rose-300" aria-hidden="true" />
                )}
                {label}
              </>
            )}
          </span>,
          document.body,
        )}
    </span>
  );
}
