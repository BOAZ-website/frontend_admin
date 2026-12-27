import { useState } from 'react';

import { REASON_MIN_LETTERS, reasonLetterCount } from '@/entities/attendance/model/reason';
import { DatePickerField } from '@/shared/ui/DatePickerField';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EditDialogFooter } from '@/shared/ui/dialog/EditDialogFooter';
import { EDIT_FIELD_LABEL } from '@/shared/ui/systemStyles';

import { StudyReasonField } from './StudyReasonField';

interface StudyHeldOnDialogProps {
  /** 무엇을 하는지. 예: 'SQL 스터디 3회차'. */
  description: string;
  /** 이미 정한 진행일. 있으면 진행일 변경이라 사유도 받는다(ATT-50). */
  currentHeldOn: string | null;
  /** 저장 중이면 버튼과 닫기를 막는다(R7-8). */
  isSaving: boolean;
  onCancel: () => void;
  onSave: (heldOn: string, reason: string) => void;
}

/**
 * 일반 스터디 회차의 실제 진행일을 받는 창. 첫 입력이면 날짜만, 진행일 변경이면 날짜와 사유를 받는다.
 * 기간 안인지는 서버가 검사하고(그룹 운영 기간), 벗어나면 저장 오류로 알린다.
 */
export function StudyHeldOnDialog({
  description,
  currentHeldOn,
  isSaving,
  onCancel,
  onSave,
}: StudyHeldOnDialogProps) {
  const isChange = currentHeldOn !== null;
  const [heldOn, setHeldOn] = useState(currentHeldOn ?? '');
  const [isDateValid, setIsDateValid] = useState(true);
  const [reason, setReason] = useState('');
  const [hasTriedSave, setHasTriedSave] = useState(false);
  const isDateReady = heldOn !== '' && isDateValid && heldOn !== currentHeldOn;
  // 날짜가 맞으면 저장 버튼을 누를 수 있고, 사유가 모자라면 저장하지 않고 칸 아래에 오류를 보인다.
  const save = () => {
    if (!isDateReady || isSaving) return;
    if (isChange && reasonLetterCount(reason) < REASON_MIN_LETTERS) {
      setHasTriedSave(true);
      document.getElementById('study-held-on-reason')?.focus(); // R10-17
    } else onSave(heldOn, reason.trim());
  };

  return (
    <Dialog
      title={isChange ? '진행일 변경' : '진행일 입력'}
      description={description}
      onClose={isSaving ? undefined : onCancel}
      footer={
        <EditDialogFooter
          isSaving={isSaving}
          isChanged={isDateReady}
          onCancel={onCancel}
          onSave={save}
        />
      }
    >
      <div className="space-y-4">
        <div>
          <p className={`mb-1.5 ${EDIT_FIELD_LABEL}`}>
            실제 진행일 <span className="text-slate-400">*</span>
          </p>
          <DatePickerField
            ariaLabel="실제 진행일"
            value={heldOn}
            onChange={setHeldOn}
            disabled={isSaving}
            onValidityChange={(valid) => setIsDateValid(valid)}
          />
          {isChange && (
            <p className="mt-1.5 text-xs text-slate-500">
              이 회차에 기록이 있는 구성원의 진행일이 함께 바뀝니다.
            </p>
          )}
        </div>
        {isChange && (
          <StudyReasonField
            id="study-held-on-reason"
            value={reason}
            showError={hasTriedSave}
            disabled={isSaving}
            onChange={setReason}
            onEnter={save}
          />
        )}
      </div>
    </Dialog>
  );
}
