import { useState } from 'react';

import {
  REASON_MIN_LETTERS as MIN_LETTERS,
  reasonLetterCount,
} from '@/entities/attendance/model/reason';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EditDialogFooter } from '@/shared/ui/dialog/EditDialogFooter';

import { StudyReasonField } from './StudyReasonField';

interface StudyReasonDialogProps {
  /** 창 이름. 예: '출결 정정'. */
  title: string;
  /** 무엇이 바뀌는지 한 문장. 예: '홍길동 친바 스터디 1회차를 결석으로 바꿉니다'. */
  description: string;
  /** 저장 중이면 버튼과 Enter 저장을 막는다(R7-8). */
  isSaving: boolean;
  /** 저장 버튼 글자. 승인 창은 '승인'. */
  saveLabel?: string;
  onCancel: () => void;
  onSave: (reason: string) => void;
}

/** 스터디 출결 상태를 바꿀 때 사유를 받는 창. 사유가 모자라면 저장하지 않고 오류를 보인다. */
export function StudyReasonDialog({
  title,
  description,
  isSaving,
  saveLabel,
  onCancel,
  onSave,
}: StudyReasonDialogProps) {
  const [reason, setReason] = useState('');
  const [hasTriedSave, setHasTriedSave] = useState(false);
  // 저장 버튼은 늘 누를 수 있고, 사유가 모자라면 저장하지 않고 칸 아래에 오류를 보인다.
  const save = () => {
    if (isSaving) return;
    if (reasonLetterCount(reason) < MIN_LETTERS) {
      setHasTriedSave(true);
      document.getElementById('study-status-reason')?.focus(); // R10-17
    } else onSave(reason.trim());
  };
  return (
    <Dialog
      title={title}
      description={description}
      onClose={onCancel}
      footer={
        <EditDialogFooter
          isSaving={isSaving}
          saveLabel={saveLabel}
          onCancel={onCancel}
          onSave={save}
        />
      }
    >
      <StudyReasonField
        id="study-status-reason"
        value={reason}
        showError={hasTriedSave}
        onChange={setReason}
        onEnter={save}
      />
    </Dialog>
  );
}
