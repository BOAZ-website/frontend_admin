import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { useDialogKeyboard } from '@/shared/lib/useDialogKeyboard';

interface DialogOverlayProps {
  /** 창의 화면 읽기 이름. 화면에 제목이 없을 때 쓴다. */
  label?: string;
  /** 창 제목 요소의 id. 화면에 제목이 있으면 이것을 쓴다(R12-12). */
  labelledBy?: string;
  /** Escape로 닫을 때 부른다. */
  onClose: () => void;
  /** 바탕을 눌러도 닫는다. 안쪽 상자는 누르기 전파를 막아야 한다. */
  closesOnBackdrop?: boolean;
  className: string;
  children: ReactNode;
}

/**
 * 카드 모양이 공통 Dialog와 다른 창(사진 크게 보기, CSV 설정)의 바탕. 키보드 동작은 Dialog와 같다:
 * 열면 창으로 포커스를 옮기고, Tab은 창 안에서만 돌고, Escape로 닫고, 닫으면 열기 전 요소로 되돌린다.
 */
export function DialogOverlay({
  label,
  labelledBy,
  onClose,
  closesOnBackdrop = false,
  className,
  children,
}: DialogOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  useDialogKeyboard(overlayRef, onClose);
  const [previous] = useState(() => document.activeElement);
  useEffect(() => {
    overlayRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [previous]);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-labelledby={labelledBy}
      tabIndex={-1}
      onClick={closesOnBackdrop ? onClose : undefined}
      className={`outline-none ${className}`}
    >
      {children}
    </div>
  );
}
