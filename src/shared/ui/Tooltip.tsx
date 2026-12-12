import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Ban } from 'lucide-react';

interface TooltipProps {
  /** 말풍선에 보일 글자. 예: 'CSV 추출'. */
  label: string;
  /**
   * 말풍선 가로 위치. 'center'는 버튼 가운데, 'end'는 버튼 오른쪽 끝에 맞춘다.
   * 화면 오른쪽 끝에 붙은 버튼은 'end'로 두면 말풍선이 화면 밖으로 나가지 않는다.
   */
  align?: 'center' | 'end';
  /** 말풍선 세로 위치. 기본은 버튼 아래(bottom), 'top'은 버튼 위다. */
  side?: 'bottom' | 'top';
  /**
   * true면 버튼을 지금 쓸 수 없다는 뜻으로, 말풍선 앞에 금지 표시를 붙이고 label에 그 이유를 쓴다.
   * 쓸 수 없는(disabled) 버튼은 마우스 동작을 받지 않으므로, 말풍선은 버튼을 감싼 칸에서 띄운다.
   */
  isBlocked?: boolean;
  children: ReactNode;
}

const GAP = 6;
/** 말풍선이 화면 왼쪽·오른쪽 끝과 떨어지는 최소 거리(px). */
const VIEWPORT_MARGIN = 8;
/** 버튼에서 말풍선으로 마우스를 옮기는 동안(6px 간격) 닫지 않고 기다리는 시간. */
const CLOSE_DELAY_MS = 100;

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
  children,
}: TooltipProps) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  };
  const open = () => {
    cancelClose();
    setIsOpen(true);
  };
  // 마우스가 버튼이나 말풍선을 벗어나면 잠깐 뒤에 닫는다. 그 사이 말풍선 위로 옮기면 열린 채 둔다(WCAG 2.2 1.4.13).
  const closeLater = () => {
    cancelClose();
    closeTimerRef.current = setTimeout(() => setIsOpen(false), CLOSE_DELAY_MS);
  };
  const close = () => {
    cancelClose();
    setIsOpen(false);
  };
  useEffect(() => cancelClose, []);

  // 열린 동안 Esc로 닫는다. 포커스는 버튼에 그대로 둔다(1.4.13).
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      setIsOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // 열릴 때 버튼 위치를 재어 말풍선 자리를 정한다.
  useLayoutEffect(() => {
    if (!isOpen || !anchorRef.current) {
      setPosition(null);
      return;
    }
    const rect = anchorRef.current.getBoundingClientRect();
    setPosition({
      top: side === 'top' ? rect.top - GAP : rect.bottom + GAP,
      left: align === 'end' ? rect.right : rect.left + rect.width / 2,
    });
  }, [isOpen, align, side, label, isBlocked]);

  // 그려진 말풍선이 화면 왼쪽·오른쪽 끝에서 8px 안쪽에 들어오도록, 화면에 보이기 전에 가로로 옮긴다.
  // 오른쪽 끝은 스크롤 막대를 뺀 폭(clientWidth)으로 재고, 둘 다 넘치면 왼쪽 끝을 맞춘다.
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!tooltip || !position) return;
    const rect = tooltip.getBoundingClientRect();
    const maxRight = document.documentElement.clientWidth - VIEWPORT_MARGIN;
    let shift = rect.right > maxRight ? maxRight - rect.right : 0;
    if (rect.left + shift < VIEWPORT_MARGIN) shift = VIEWPORT_MARGIN - rect.left;
    // 소수점 오차로 다시 옮기기를 되풀이하지 않게 0.5px 넘게 벗어날 때만 옮긴다.
    if (Math.abs(shift) > 0.5) setPosition({ ...position, left: position.left + shift });
  }, [position]);

  const translateX = align === 'end' ? '-100%' : '-50%';
  const translateY = side === 'top' ? '-100%' : '0';

  return (
    <span
      ref={anchorRef}
      className={`relative inline-flex ${isBlocked ? 'cursor-not-allowed' : ''}`}
      onMouseEnter={open}
      onMouseLeave={closeLater}
      onFocus={open}
      onBlur={close}
      // 누르면 닫아, 버튼이 다른 화면을 열 때 말풍선이 남지 않게 한다.
      onMouseDown={close}
    >
      {children}
      {isOpen &&
        position &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            style={{
              top: position.top,
              left: position.left,
              transform: `translate(${translateX}, ${translateY})`,
            }}
            onMouseEnter={cancelClose}
            onMouseLeave={closeLater}
            className="fixed z-[10000] inline-flex w-max max-w-[calc(100%-16px)] items-center gap-1 wrap-anywhere rounded-sm bg-slate-800 px-2 py-1 text-xs font-normal text-white"
          >
            {isBlocked && <Ban size={11} className="shrink-0 text-rose-300" aria-hidden="true" />}
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}
