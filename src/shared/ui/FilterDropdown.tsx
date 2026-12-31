import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

import { isScrolledOut } from '@/shared/lib/isScrolledOut';

import { useListboxKeyboard } from './useListboxKeyboard';

export interface FilterDropdownOption<T extends string> {
  value: T;
  label: string;
}

/** 목록과 화면 끝 사이에 남길 여백. */
const EDGE_MARGIN = 8;
/** 버튼과 목록 사이 간격(0.375rem). */
const LIST_GAP = 5.25;
/** 목록 최대 높이(16rem). 넘치면 목록 안에서 스크롤한다. */
const LIST_MAX_HEIGHT = 224;

/** el을 담은 가장 가까운 가로 스크롤 영역의 좌우 끝. 없으면 창의 좌우 끝이다. */
function horizontalBoundsOf(el: HTMLElement): { left: number; right: number } {
  let left = 0;
  let right = window.innerWidth;
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (getComputedStyle(node).overflowX === 'visible') continue;
    const rect = node.getBoundingClientRect();
    left = Math.max(left, rect.left);
    right = Math.min(right, rect.right);
    break;
  }
  return { left: left + EDGE_MARGIN, right: right - EDGE_MARGIN };
}

interface FilterDropdownProps<T extends string> {
  /** 버튼과 목록의 접근성 이름. 예: '기수 필터'. */
  ariaLabel: string;
  /** 첫 번째 선택지(전체)를 고른 상태에서 버튼에 보일 이름. 예: '기수'. */
  title: string;
  value: T;
  /** 첫 번째 선택지는 거르지 않는 '전체' 값이다. */
  options: readonly FilterDropdownOption<T>[];
  onChange: (value: T) => void;
  /** 입력 칸처럼 너비를 꽉 채운다(참가자 추가 창의 부문 등). */
  isFullWidth?: boolean;
  /**
   * 목록을 버튼 어느 끝에 맞춰 열지. 기본 'start'(왼쪽 끝). 도구 줄 오른쪽 끝에 놓인 버튼은 'end'로
   * 목록이 버튼 오른쪽 끝을 넘어 본문 오른쪽 끝 밖으로 삐져나오지 않게 한다. 어느 쪽이든 넘치면 반대쪽에 맞춘다.
   */
  align?: 'start' | 'end';
}

/**
 * 표 위 도구 줄의 필터 드롭다운. 그룹 계정 관리의 팀 선택 드롭다운과 같은 모양이다.
 * 바깥으로 포커스가 나가거나 Escape를 누르면 닫힌다. 키보드 조작은 선택 드롭다운(SelectDropdown)과 같다(N2).
 * 목록은 버튼 왼쪽 끝(align 'end'면 오른쪽 끝)에 맞춰 열고, 그쪽으로 넘치면 반대쪽 끝에 맞춘다.
 * 목록은 화면 맨 위층(document.body)에 띄워, 가로로 넘기는 도구 줄(FadeScrollRow) 안에서도 잘리거나 흐려지지 않는다.
 * 아래 공간이 모자라고 위가 더 넓으면 위로 연다. 스크롤하면 버튼을 따라 움직이고, 버튼이 가려지면 닫는다.
 */
export function FilterDropdown<T extends string>({
  ariaLabel,
  title,
  value,
  options,
  onChange,
  isFullWidth = false,
  align = 'start',
}: FilterDropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [listStyle, setListStyle] = useState<CSSProperties>();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selectedLabel =
    value === options[0]?.value
      ? title
      : (options.find((option) => option.value === value)?.label ?? title);
  const select = (next: T) => {
    onChange(next);
    setIsOpen(false);
  };
  const keyboard = useListboxKeyboard({ options, value, isOpen, setIsOpen, onSelect: select });

  // 그리기 전에 목록 크기를 재서 자리와 열 방향을 정하고, 스크롤되거나 창 크기가 바뀌면 다시 잰다.
  useLayoutEffect(() => {
    if (!isOpen) {
      // 지난번 버튼 너비가 다음에 열 때의 목록 폭에 섞이지 않게 비운다.
      setListStyle(undefined);
      return;
    }
    const measure = () => {
      const root = rootRef.current;
      const list = listRef.current;
      if (!root || !list) return;
      if (isScrolledOut(root)) {
        setIsOpen(false);
        return;
      }
      const button = root.getBoundingClientRect();
      const bounds = horizontalBoundsOf(root);
      const width = Math.max(list.offsetWidth, button.width);
      const fitsLeftAligned = button.left + width <= bounds.right;
      const fitsRightAligned = button.right - width >= bounds.left;
      // 원하는 쪽으로 넘치고 반대쪽으로는 들어올 때만 바꾼다.
      const isAlignedRight =
        align === 'end'
          ? fitsRightAligned || !fitsLeftAligned
          : !fitsLeftAligned && fitsRightAligned;
      const left = isAlignedRight ? button.right - width : button.left;
      const spaceBelow = window.innerHeight - button.bottom - LIST_GAP - EDGE_MARGIN;
      const spaceAbove = button.top - LIST_GAP - EDGE_MARGIN;
      const isAbove =
        spaceBelow < Math.min(LIST_MAX_HEIGHT, list.scrollHeight) && spaceAbove > spaceBelow;
      setListStyle({
        ...(isAbove
          ? { bottom: window.innerHeight - button.top + LIST_GAP }
          : { top: button.bottom + LIST_GAP }),
        left: Math.max(EDGE_MARGIN, Math.min(left, window.innerWidth - width - EDGE_MARGIN)),
        minWidth: button.width,
        // 공간이 거의 없어도 한 줄은 보이게 한다. 나머지는 목록 안 스크롤로 닿는다.
        maxHeight: Math.max(50, Math.min(LIST_MAX_HEIGHT, isAbove ? spaceAbove : spaceBelow)),
      });
    };
    measure();
    let frame = 0;
    const scheduleMeasure = (event: Event) => {
      // 목록 자체를 스크롤할 때는 자리가 바뀌지 않는다.
      if (event.target instanceof Node && listRef.current?.contains(event.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener('scroll', scheduleMeasure, true);
    window.addEventListener('resize', scheduleMeasure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scheduleMeasure, true);
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [isOpen, align]);

  // 너비 조절 손잡이처럼 포커스를 옮기지 않는 곳을 눌러도 닫는다. 열어 둔 채 패널 너비가 바뀌면 목록이 버튼에서 떨어진다.
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !listRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  return (
    <div
      ref={rootRef}
      className={`relative ${isFullWidth ? 'w-full' : ''}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        {...keyboard.buttonProps}
        onClick={keyboard.onClick}
        onKeyDown={keyboard.onKeyDown}
        className={`h-[40px] min-w-24 ${isFullWidth ? 'w-full' : ''} whitespace-nowrap rounded-sm border border-slate-200 bg-white pl-[16px] pr-[40px] text-left text-sm font-normal text-slate-800 shadow-2xs outline-none transition-colors hover:border-slate-300 focus:border-slate-400 cursor-pointer`}
      >
        {selectedLabel}
      </button>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
      />
      {isOpen &&
        createPortal(
          <div
            ref={listRef}
            id={keyboard.listId}
            role="listbox"
            aria-label={ariaLabel}
            // 목록 여백·스크롤 막대를 눌러도 포커스가 버튼에 남아 목록이 닫히지 않는다.
            onMouseDown={(event) => event.preventDefault()}
            style={listStyle}
            className="fixed z-[9999] w-max overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-[0_12px_32px_-14px_rgba(15,23,42,0.28)] transition-none animate-in fade-in slide-in-from-top-1 duration-150"
          >
            {options.map((option, index) => (
              // 항목은 포커스를 받지 않는다. 누를 때 포커스가 버튼에 남아 목록이 바로 닫히지 않는다.
              <div
                key={option.value}
                id={keyboard.optionId(index)}
                role="option"
                aria-selected={option.value === value}
                data-active={index === keyboard.activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => keyboard.setActiveIndex(index)}
                onClick={() => select(option.value)}
                className={`flex w-full items-center border-b border-slate-100 px-4 py-2.5 text-left text-sm whitespace-nowrap transition-colors duration-150 last:border-b-0 cursor-pointer ${
                  index === keyboard.activeIndex
                    ? 'bg-slate-200'
                    : option.value === value
                      ? 'bg-slate-100'
                      : ''
                } ${option.value === value ? 'font-semibold text-slate-950' : 'text-slate-700'}`}
              >
                {option.label}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
