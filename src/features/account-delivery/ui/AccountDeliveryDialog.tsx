import { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

import { useDialogKeyboard } from '@/shared/lib/useDialogKeyboard';
import { MODAL_SURFACE } from '@/shared/ui/modalStyles';
import { MODAL_BACKDROP, MODAL_CLOSE_BTN, MODAL_CONFIRM_BTN } from '@/shared/ui/systemStyles';

/** 복사 완료 표시를 보여 주는 시간. */
const COPIED_NOTICE_MS = 2000;

interface AccountDeliveryDialogProps {
  /** 창 제목 앞부분. 뒤에 '계정 전달문'이 붙는다. 예: '전혜린 비밀번호 재설정' */
  title: string;
  /** 전달문. 보내기 전에 고칠 수 있다. */
  text: string;
  onTextChange: (text: string) => void;
  onClose: () => void;
}

/**
 * 계정 전달문 창(카카오톡·슬랙 전달용). 계정 발급이나 비밀번호 재설정 뒤에 띄워, 아이디·비밀번호 안내를 복사하게 한다.
 * 출결의 그룹 계정 관리(HOST 계정) 창과 같은 모양·흐름으로 만들었다. 지금은 운영진 계정 관리가 쓰고, 출결 화면은 자체 창을 쓴다.
 */
export function AccountDeliveryDialog({
  title,
  text,
  onTextChange,
  onClose,
}: AccountDeliveryDialogProps) {
  const [isCopied, setIsCopied] = useState(false);
  // Escape는 창 안 빈 곳을 눌러 포커스가 빠져도 받고, Tab 포커스는 창 안에서만 돈다.
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogKeyboard(panelRef, onClose);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!isCopied) return undefined;
    const timer = window.setTimeout(() => setIsCopied(false), COPIED_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [isCopied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
    } catch {
      // 브라우저가 클립보드 접근을 막으면 알리고, 글을 골라 두어 직접 복사하게 한다. 알림창 뒤에 골라야 선택이 남는다.
      // 전달문에는 비밀번호가 있을 수 있어 알림창·로그에 넣지 않는다.
      window.alert('클립보드에 복사하지 못했습니다. 선택된 글을 직접 복사해 주세요.');
      textRef.current?.select();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-delivery-title"
      className={`${MODAL_BACKDROP} animate-in fade-in duration-150`}
    >
      <div ref={panelRef} className={`w-full max-w-lg overflow-hidden rounded-lg ${MODAL_SURFACE}`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3
            id="account-delivery-title"
            className="min-w-0 text-base font-bold text-slate-900 text-wrap-balance"
          >
            {title} 계정 전달문
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="전달문 닫기"
            className={`${MODAL_CLOSE_BTN} shrink-0`}
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3 px-6 py-4">
          <textarea
            ref={textRef}
            rows={11}
            aria-label="계정 전달문 내용"
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
            className="w-full resize-none rounded-sm border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-700 outline-none transition-colors focus:bg-white"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void copy()}
              className={`${MODAL_CONFIRM_BTN} inline-flex items-center gap-2`}
            >
              {isCopied ? <Check size={14} /> : <Copy size={14} />}
              <span>{isCopied ? '복사 완료' : '전달문 복사'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
