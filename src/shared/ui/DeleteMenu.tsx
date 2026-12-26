import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { MoreHorizontal } from 'lucide-react';

import { HOVER_CARD_OPEN_DELAY_MS } from '@/shared/lib/hoverCard';

import { Tooltip } from './Tooltip';
import { TrashIcon } from './TrashIcon';

/** 단추와 메뉴 사이 빈틈을 지나는 동안 닫지 않고 기다리는 시간. */
const HOVER_CLOSE_DELAY_MS = 150;

interface DeleteMenuProps {
  /** 무엇의 메뉴인지. 화면 낭독기가 '{label} 더보기'로 읽는다. */
  label: string;
  /** 메뉴와 말풍선에 보일 글자. */
  deleteLabel?: string;
  /** true면 마우스를 올리기만 해도 메뉴가 열리고, 벗어나면 닫힌다. 말풍선은 띄우지 않는다. */
  opensOnHover?: boolean;
  disabled?: boolean;
  onDelete: () => void;
}

/** 삭제 하나를 담은 "더보기" 메뉴. 바깥을 누르거나 Esc를 누르면 닫힌다. */
export function DeleteMenu({
  label,
  deleteLabel = '삭제',
  opensOnHover = false,
  disabled = false,
  onDelete,
}: DeleteMenuProps) {
  // 눌러서 연 메뉴는 마우스가 벗어나도 닫지 않는다.
  const [openedBy, setOpenedBy] = useState<'click' | 'hover' | null>(null);
  const isOpen = openedBy !== null;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // 메뉴가 닫히면 메뉴 항목이 사라지거나 단추가 말풍선으로 감싼 새 단추로 바뀌어 포커스가 body로 빠질 수 있다. 다시 그린 뒤 단추로 돌려주되,
  // 그 사이 사용자가 Tab 등으로 다른 요소에 포커스를 옮겼으면 가져오지 않는다.
  const restoreFocus = () =>
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active === null || active === document.body) triggerRef.current?.focus();
    });
  const hoverTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpenedBy(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      // 마우스로 연 메뉴는 포커스가 밖에 있어 문서에서 받는다.
      if (event.key === 'Escape') setOpenedBy(null);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  // 마우스만 올렸을 때는 입력 중인 칸의 포커스를 뺏지 않는다.
  useEffect(() => {
    if (openedBy === 'click')
      rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [openedBy]);

  const hoverTo = (next: 'hover' | null, delay: number) => (event: ReactPointerEvent) => {
    if (!opensOnHover || disabled || event.pointerType !== 'mouse') return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(
      () => setOpenedBy((current) => (current === 'click' ? current : next)),
      delay,
    );
  };

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      aria-label={`${label} 더보기`}
      aria-haspopup="menu"
      aria-expanded={isOpen}
      disabled={disabled}
      onClick={() => {
        window.clearTimeout(hoverTimer.current);
        setOpenedBy((current) => (current === 'click' ? null : 'click'));
        // 눌러서 연 메뉴를 다시 눌러 닫으면 단추가 말풍선으로 감싼 새 단추로 바뀌므로, 다시 그린 뒤에 포커스를 준다.
        if (openedBy === 'click') restoreFocus();
      }}
      className={`cursor-pointer rounded-sm p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-40 ${isOpen ? 'bg-slate-100 text-slate-600' : ''}`}
    >
      <MoreHorizontal size={16} aria-hidden="true" />
    </button>
  );

  return (
    <div
      ref={rootRef}
      // 말풍선 상자가 inline이라 flex로 두어야 단추 아래에 글줄 여백이 생기지 않는다.
      className="relative flex"
      onPointerEnter={hoverTo('hover', HOVER_CARD_OPEN_DELAY_MS)}
      onPointerLeave={hoverTo(null, HOVER_CLOSE_DELAY_MS)}
      // Tab으로 메뉴를 지나쳐 포커스가 다른 곳으로 가면 닫는다. 옮겨 간 곳을 모르는 경우(창 전환 등)는 그대로 둔다.
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (isOpen && next instanceof Node && !event.currentTarget.contains(next))
          setOpenedBy(null);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isOpen) return;
        event.stopPropagation();
        setOpenedBy(null);
        // 닫히면 단추가 말풍선으로 감싼 새 단추로 바뀌므로, 다시 그린 뒤에 포커스를 준다.
        restoreFocus();
      }}
    >
      {/* 메뉴가 열려 있을 때는 말풍선이 메뉴를 가리지 않게 감춘다. */}
      {isOpen || opensOnHover ? (
        trigger
      ) : (
        <Tooltip label={deleteLabel} align="end">
          {trigger}
        </Tooltip>
      )}
      {isOpen && (
        <div
          role="menu"
          aria-label={`${label} 메뉴`}
          className="absolute right-0 top-full z-30 mt-1.5 w-max overflow-hidden rounded-sm border border-slate-200 bg-white shadow-[0_12px_32px_-14px_rgba(15,23,42,0.28)] animate-in fade-in slide-in-from-top-1 duration-150"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              window.clearTimeout(hoverTimer.current);
              setOpenedBy(null);
              onDelete();
              // 삭제 확인을 취소했거나 끝난 뒤에도 키보드 포커스가 body로 빠지지 않게 단추로 돌려준다.
              restoreFocus();
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-[calc(var(--radius-sm)-1px)] px-4 py-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50 focus:bg-red-50 focus:outline-none"
          >
            <TrashIcon size={14} aria-hidden="true" />
            {deleteLabel}
          </button>
        </div>
      )}
    </div>
  );
}
