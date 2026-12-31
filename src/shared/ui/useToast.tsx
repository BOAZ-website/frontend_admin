import { useCallback, useRef, useState } from 'react';

import { Toast, type ToastMessage } from './Toast';

/**
 * 화면이 토스트를 띄울 때 쓰는 공용 Hook. 성공 안내는 `showToast`로 띄우고, `toastNode`를 화면 어딘가에 한 번 그린다.
 * 요청을 보내기 전에 화면이 막은 일은 `showErrorToast`로 알린다. 닫기 버튼을 누를 때까지 남는다.
 * 연속으로 띄우면 새 알림이 앞 알림을 바꾸고 표시 시간도 처음부터 다시 센다.
 * API 실패는 토스트로 알리지 않고 `alertApiError`를 쓴다(R10-12). 이 Hook은 `useToast.tsx`에 있다(`Toast.tsx`에는 컴포넌트만 둔다: react-refresh 규칙).
 */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const nextId = useRef(0);
  const closeToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((message: string, action?: ToastMessage['action']) => {
    nextId.current += 1;
    setToast({ id: nextId.current, message, tone: 'success', action });
  }, []);
  const showErrorToast = useCallback((message: string) => {
    nextId.current += 1;
    setToast({ id: nextId.current, message, tone: 'error' });
  }, []);
  return {
    showToast,
    showErrorToast,
    closeToast,
    toastNode: <Toast toast={toast} onClose={closeToast} />,
  };
}
