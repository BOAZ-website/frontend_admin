import { useState, type ReactNode } from 'react';

import { Dialog } from '@/shared/ui/dialog/Dialog';
import { DIALOG_CANCEL_BTN, DIALOG_PRIMARY_BTN } from '@/shared/ui/dialog/dialogStyles';

interface RecruitingDialogProps {
  title: string;
  isSaving: boolean;
  /** 창 안에서 고치는 값. 열 때 값과 달라졌으면 닫기 전에 묻는다(R12-14). */
  draft: unknown;
  onClose: () => void;
  onSave: () => void;
  children: ReactNode;
}

/**
 * 리크루팅 관리 화면의 등록·수정 창. 공용 팝업 틀(Dialog)에 저장 중 잠금과 닫기 전 확인을 더한다.
 * 저장 중에는 닫히지 않고 저장 버튼과 입력도 막힌다(R7-8).
 */
export function RecruitingDialog({
  title,
  isSaving,
  draft,
  onClose,
  onSave,
  children,
}: RecruitingDialogProps) {
  // 창은 열 때마다 새로 그려지므로 처음 값을 한 번만 적어 둔다.
  const [initialDraft] = useState(() => JSON.stringify(draft));
  const requestClose = () => {
    if (isSaving) return;
    if (
      JSON.stringify(draft) !== initialDraft &&
      !window.confirm('입력한 내용을 저장하지 않고 닫을까요?')
    ) {
      return;
    }
    onClose();
  };

  return (
    <Dialog
      title={title}
      onClose={requestClose}
      width="lg"
      footer={
        <>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSaving}
            className={DIALOG_CANCEL_BTN}
          >
            취소
          </button>
          <button type="button" onClick={onSave} disabled={isSaving} className={DIALOG_PRIMARY_BTN}>
            {isSaving ? '저장 중…' : '저장'}
          </button>
        </>
      }
    >
      {/* 저장 중에 받은 입력이 요청에 실리지 않은 채 성공 뒤 지워지지 않도록 입력을 잠근다. */}
      <fieldset disabled={isSaving} className="m-0 min-w-0 space-y-4 border-0 p-0">
        {children}
      </fieldset>
    </Dialog>
  );
}
