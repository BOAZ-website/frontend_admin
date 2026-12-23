import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/** 토스트 하나. 성공 알림은 id가 바뀌면 같은 문구라도 표시 시간을 다시 센다. */
export interface ToastMessage {
  id: number;
  message: string;
  tone: 'success' | 'error';
  /** 알림 안의 단추(예: 삭제 되돌리기). 있으면 누를 시간을 주려고 더 오래 둔다. */
  action?: { label: string; onClick: () => void };
}

interface ToastProps {
  toast: ToastMessage | null;
  onClose: () => void;
}

const TOAST_DURATION_MS = 3000;
const TOAST_WITH_ACTION_DURATION_MS = 5000;

// 실패는 흰 바탕에 빨간 글자(red-600, 대비 약 4.8:1)로 성공(어두운 상자)과 구분한다. role도 alert로 달라 화면 읽기 프로그램에 바로 알린다.
const TONE_CLASS: Record<ToastMessage['tone'], string> = {
  success: 'bg-slate-800 text-white',
  error: 'border border-slate-200 bg-white text-red-600',
};

/**
 * 화면 아래쪽에 뜨는 알림. 저장 성공처럼 화면을 막지 않을 안내에 쓴다. API 실패는 토스트로 알리지 않는다(R10-12, 알림창은 alertApiError).
 * 성공은 3초 뒤 저절로 닫히고, 실패는 닫기 버튼을 누를 때까지 남는다.
 * 화면별 스타일(예: 서류 평가의 `.evaluation-page`)의 영향을 받지 않도록 body에 그린다.
 */
export function Toast({ toast, onClose }: ToastProps) {
  // 부모가 그릴 때마다 새 onClose를 넘겨도 표시 시간이 다시 시작되지 않게 최신 함수만 기억한다.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    // 오류 알림은 놓치지 않게 자동으로 닫지 않는다. 닫기 버튼으로만 닫는다.
    if (!toast || toast.tone === 'error') return;
    const timer = setTimeout(
      () => onCloseRef.current(),
      toast.action ? TOAST_WITH_ACTION_DURATION_MS : TOAST_DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  return createPortal(
    <div
      // 연달아 띄우면 앞 알림을 바로 없애고 새로 떠오르게 한다. 문구가 같아도 새 알림인 줄 알 수 있다.
      key={toast.id}
      role={toast.tone === 'error' ? 'alert' : 'status'}
      className={`fixed bottom-6 left-1/2 z-70 -translate-x-1/2 animate-[rise-in_180ms_ease-out] motion-reduce:animate-none rounded-md px-4 py-3 text-sm font-normal shadow-lg ${TONE_CLASS[toast.tone]}`}
    >
      {toast.tone === 'error' ? (
        <div className="flex items-center gap-3">
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={onClose}
            className="inline-grid size-7 cursor-pointer place-items-center rounded-sm hover:bg-red-50"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              onClick={toast.action.onClick}
              className="cursor-pointer rounded-sm px-2 py-1 text-xs font-semibold text-white underline underline-offset-2 hover:bg-white/10"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
