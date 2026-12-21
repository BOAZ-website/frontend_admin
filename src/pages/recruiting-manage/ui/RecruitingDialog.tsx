import { useState, type ReactNode } from 'react';

import { DISCARD_INPUT_MESSAGE } from '@/shared/lib/leaveGuard';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EditDialogFooter } from '@/shared/ui/dialog/EditDialogFooter';

interface RecruitingDialogProps {
  title: string;
  isSaving: boolean;
  /** 창 안에서 고치는 값. 열 때 값과 달라졌으면 닫기 전에 묻는다(R12-14). */
  draft: unknown;
  onClose: () => void;
  onSave: () => void;
  /** 있으면 바닥 왼쪽에 빨간 "삭제"를 둔다(프로젝트 수정 창과 같은 자리). */
  onDelete?: () => void;
  /** 기본 'lg'. 입력칸이 많은 창은 '2xl'로 넓힌다. */
  width?: 'lg' | '2xl';
  /** 새로 만드는 창이면 true. 저장 버튼이 '등록'이 되고, 바뀐 것이 없어도 누를 수 있다(EditDialogFooter). */
  isNew?: boolean;
  children: ReactNode;
}

/**
 * 리크루팅 관리 화면의 등록·수정 창. 바닥 버튼은 공용 편집 바닥글(EditDialogFooter)이다.
 * 공용 팝업 틀(Dialog)에 저장 중 잠금과 닫기 전 확인을 더한다.
 * 저장 중에는 닫히지 않고 저장 버튼과 입력도 막힌다(R7-8).
 */
export function RecruitingDialog({
  title,
  isSaving,
  draft,
  onClose,
  onSave,
  onDelete,
  width = 'lg',
  isNew = false,
  children,
}: RecruitingDialogProps) {
  // 창은 열 때마다 새로 그려지므로 처음 값을 한 번만 적어 둔다.
  const [initialDraft] = useState(() => JSON.stringify(draft));
  // 고쳤다가 원래대로 되돌려도 바뀐 것이 없는 것으로 본다.
  const isChanged = JSON.stringify(draft) !== initialDraft;
  const requestClose = () => {
    if (isSaving) return;
    if (isChanged && !window.confirm(DISCARD_INPUT_MESSAGE)) {
      return;
    }
    onClose();
  };

  return (
    <Dialog
      title={title}
      onClose={requestClose}
      width={width}
      footer={
        <EditDialogFooter
          isSaving={isSaving}
          isNew={isNew}
          isChanged={isChanged}
          onCancel={requestClose}
          onSave={onSave}
          onDelete={onDelete}
        />
      }
    >
      {/* 저장 중에 받은 입력이 요청에 실리지 않은 채 성공 뒤 지워지지 않도록 입력을 잠근다. */}
      <fieldset disabled={isSaving} className="min-w-0 space-y-4 border-0 p-0">
        {children}
      </fieldset>
    </Dialog>
  );
}
