import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

import { useDialogKeyboard } from '@/shared/lib/useDialogKeyboard';
import { MODAL_SURFACE } from '@/shared/ui/modalStyles';

/** 팝업 너비. 입력칸 몇 개면 md, 표·목록이 들어가면 lg 이상. */
const WIDTH_CLASS = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  xl: 'max-w-5xl',
} as const;

export interface DialogProps {
  /** 머리글 제목. 창의 이름(aria-labelledby)이 된다. */
  title: ReactNode;
  /** 제목 아래 한 줄 설명. */
  description?: ReactNode;
  /**
   * 닫기 버튼·Escape·바깥 누르기로 닫을 때 부른다. 저장하지 않은 입력이 있으면 부르는 쪽에서 확인한다(R12-14).
   * 없으면 닫을 수 없는 창이다(로그인 전 로그인 창). 닫기 버튼이 빠지고 Escape·바깥 누르기가 무시된다.
   */
  onClose?: () => void;
  /** 제목 왼쪽 그림(로고 등). */
  icon?: ReactNode;
  /** 바닥글(취소·확인 버튼 등). 위에 구분선을 그린다. 없으면 바닥글을 그리지 않는다. */
  footer?: ReactNode;
  width?: keyof typeof WIDTH_CLASS;
  /** 머리글 아래 구분선. 설정 목록처럼 본문이 스스로 줄을 나누는 창(내 계정 창)은 false로 끈다. */
  headerDivider?: boolean;
  /** 닫기 버튼의 화면 읽기 이름. 예: "내 계정 창 닫기". */
  closeLabel?: string;
  children: ReactNode;
}

/**
 * 창 안에서 고르거나 입력하는 팝업의 공통 틀(R12-17). 출결 화면의 생성 팝업(스터디 생성 등)과 같은 카드 모양이다:
 * 머리글(제목·닫기)과 바닥글 구분선, 흰 카드(MODAL_SURFACE), 8px 모서리(rounded-lg).
 *   · role="dialog", aria-modal, aria-labelledby(R12-12)
 *   · Escape로 닫고 Tab은 창 안에서만 돈다. 팝업이 겹치면 맨 위 창만 반응한다(R12-11·R12-13, useDialogKeyboard)
 *   · 열면 쓸 수 있는 첫 입력칸(없으면 창 자체)으로 포커스를 옮기고, 닫으면 열기 전 요소로 되돌린다
 * 확인·안내만 하는 창은 이 틀이 아니라 브라우저 기본 창(window.confirm·window.alert)을 쓴다(R12-15·R12-16).
 */
export function Dialog({
  title,
  description,
  onClose,
  icon,
  footer,
  width = 'md',
  headerDivider = true,
  closeLabel = '창 닫기',
  children,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // 닫을 수 없는 창도 Tab이 창 안에서만 돌게 키보드 처리는 건다. Escape는 아무 일도 하지 않는다.
  useDialogKeyboard(panelRef, onClose ?? (() => {}));
  // 자식 effect(로그인 칸 포커스 등)가 포커스를 옮기기 전, 첫 렌더 때 열기 전 요소를 기억한다.
  const [previous] = useState(() => document.activeElement);
  useEffect(() => {
    const panel = panelRef.current;
    // 쓸 수 있는 입력칸이 없으면(잠긴 칸은 포커스를 못 받는다) 창 자체에 포커스를 둔다. 닫기 버튼에 두면 열자마자 포커스 테두리가 가장 눈에 띈다.
    (panel?.querySelector<HTMLElement>(':is(input, select, textarea):enabled') ?? panel)?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
    // previous는 첫 렌더 값으로 고정이라 이 effect는 열 때 한 번만 돈다.
  }, [previous]);

  return (
    <div
      className="fixed inset-0 z-90 flex items-center justify-center bg-slate-900/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`max-h-full w-full outline-none ${WIDTH_CLASS[width]} rounded-lg p-6 font-sans ${MODAL_SURFACE} ${footer ? 'flex flex-col' : 'space-y-5 overflow-y-auto'}`}
      >
        <div
          className={`flex items-start justify-between gap-3 ${headerDivider ? 'border-b border-slate-100 pb-3' : ''}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            {icon}
            <div className="min-w-0">
              <h3 id={titleId} className="text-base font-bold text-slate-900">
                {title}
              </h3>
              {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="shrink-0 cursor-pointer rounded-sm p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        {/*
          패널은 화면 높이(max-h-full)를 넘지 않는다. 넘칠 때:
            · 바닥글이 있는 창(수정 창 등): 머리글과 바닥글(저장 버튼 줄)은 고정하고 본문만 스크롤한다.
              본문 좌우를 패널 안쪽 여백만큼 넓혀(-mx-6 px-6) 입력칸 포커스 테두리가 잘리지 않고, 스크롤바는 패널 오른쪽 끝에 붙는다.
              머리글·바닥글과의 간격(py-5)은 스크롤 상자 안에 둔다. 그래야 본문이 머리글 아래 선과 바닥글 위 선에서 잘려 보이고,
              선 없는 빈 곳에서 잘려 표 같은 상자의 아래 테두리가 사라진 것처럼 보이지 않는다.
              data-dialog-body는 본문 스크롤을 맞춰야 하는 화면(지원서 문항의 항목 추가)이 이 상자를 찾는 표시다.
            · 바닥글이 없는 창(로그인, 내 계정): 지금처럼 패널 전체가 스크롤한다. 내 계정 창은 본문을 머리글 자리로
              끌어올리는데(-mt), 본문만 스크롤하게 하면 끌어올린 부분이 잘린다.
        */}
        {footer ? (
          <div data-dialog-body className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {children}
          </div>
        ) : (
          children
        )}

        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 pt-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
