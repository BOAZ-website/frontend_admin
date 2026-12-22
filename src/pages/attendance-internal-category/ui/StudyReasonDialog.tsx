import { useState } from 'react';

import {
  isValidReason,
  REASON_MAX_LENGTH,
  REASON_MIN_LETTERS,
  reasonLetterCount,
} from '@/entities/attendance/model/reason';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EditDialogFooter } from '@/shared/ui/dialog/EditDialogFooter';
import { EDIT_FIELD_LABEL, FIELD_INPUT } from '@/shared/ui/systemStyles';

interface StudyReasonDialogProps {
  /** 무엇을 바꾸는지. 예: '홍길동 친바 스터디 1회차 결석으로 변경'. */
  description: string;
  /** 저장 중이면 버튼과 Enter 저장을 막는다(R7-8). */
  isSaving: boolean;
  onCancel: () => void;
  onSave: (reason: string) => void;
}

/** 스터디 출결 상태를 바꿀 때 사유를 받는 창. 사유를 채워야 저장할 수 있다. */
export function StudyReasonDialog({
  description,
  isSaving,
  onCancel,
  onSave,
}: StudyReasonDialogProps) {
  const [reason, setReason] = useState('');
  const letterCount = reasonLetterCount(reason);
  const isValid = isValidReason(reason);
  return (
    <Dialog
      title="출결 상태 변경"
      description={description}
      onClose={onCancel}
      footer={
        <EditDialogFooter
          isSaving={isSaving}
          isChanged={isValid}
          onCancel={onCancel}
          onSave={() => onSave(reason.trim())}
        />
      }
    >
      <label htmlFor="study-status-reason" className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
        사유 <span className="text-slate-400">*</span>
      </label>
      <input
        id="study-status-reason"
        value={reason}
        maxLength={REASON_MAX_LENGTH}
        placeholder="변경 사유 입력"
        onChange={(event) => setReason(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && isValid && !isSaving)
            onSave(reason.trim());
        }}
        required
        aria-describedby="study-status-reason-rule"
        className={`${FIELD_INPUT} w-full`}
      />
      <p
        id="study-status-reason-rule"
        className="mt-1.5 flex justify-between gap-3 text-xs text-slate-500"
      >
        <span>공백, 특수기호, 이모지를 빼고 {REASON_MIN_LETTERS}자 이상 입력해주세요</span>
        <span
          aria-live="polite"
          className={`shrink-0 tabular-nums ${isValid ? 'text-emerald-700' : 'text-slate-500'}`}
        >
          {Math.min(letterCount, REASON_MIN_LETTERS)}/{REASON_MIN_LETTERS}자
        </span>
      </p>
    </Dialog>
  );
}
