import { useState } from 'react';

import {
  REASON_MAX_LENGTH,
  REASON_MIN_LETTERS,
  reasonLetterCount,
} from '@/entities/attendance/model/reason';
import type { ParallelQuitDto } from '@/entities/cohort/model/dto';
import type { ParallelQuitType } from '@/entities/score-rule/model/parallelScore';
import { DatePickerField } from '@/shared/ui/DatePickerField';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EditDialogFooter } from '@/shared/ui/dialog/EditDialogFooter';
import { FieldError } from '@/shared/ui/field/FieldError';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { EDIT_FIELD_LABEL, FIELD_INPUT } from '@/shared/ui/systemStyles';

const TYPE_OPTIONS: { value: ParallelQuitType; label: string }[] = [
  { value: 'GIVE_UP', label: '포기 (감점 -10점)' },
  { value: 'FORCE_MAJEURE', label: '불가항력 인정 (감점 없음)' },
];
/** 임시 점수가 아직 ADV 병행 점수를 계산하지 않아, ADV에는 점수를 표시하지 않는다. */
const ADV_TYPE_OPTIONS: typeof TYPE_OPTIONS = [
  { value: 'GIVE_UP', label: '포기' },
  { value: 'FORCE_MAJEURE', label: '불가항력 인정' },
];
const REASON_ID = 'parallel-quit-reason';

interface ParallelQuitDialogProps {
  /** 포기하는 사람이 ADV인지. */
  isAdv: boolean;
  /** 이미 넣은 포기 정보. 있으면 수정이고 지울 수 있다. */
  current: ParallelQuitDto | null;
  onCancel: () => void;
  /** null이면 포기 정보를 지운다. 명단을 저장할 때 함께 보낸다(ATT-21). */
  onSave: (quit: ParallelQuitDto | null) => void;
}

/**
 * 병행 포기일, 종류, 사유를 받는 창(ATT-21). 세 값을 모두 받는다.
 * 포기일이 반기 기간 안인지는 서버가 검사하고, 벗어나면 명단 저장 오류로 알린다.
 */
export function ParallelQuitDialog({ isAdv, current, onCancel, onSave }: ParallelQuitDialogProps) {
  const [on, setOn] = useState(current?.on ?? '');
  const [isDateValid, setIsDateValid] = useState(true);
  const [type, setType] = useState<ParallelQuitType>(current?.type ?? 'GIVE_UP');
  const [reason, setReason] = useState(current?.reason ?? '');
  const [hasTriedSave, setHasTriedSave] = useState(false);
  const isDateReady = on !== '' && isDateValid;
  const isShort = reasonLetterCount(reason) < REASON_MIN_LETTERS;
  const reasonError =
    hasTriedSave && isShort
      ? `공백, 특수기호, 이모지를 빼고 ${REASON_MIN_LETTERS}자 이상 입력해 주세요`
      : undefined;
  const save = () => {
    if (!isDateReady) return;
    if (isShort) {
      setHasTriedSave(true);
      document.getElementById(REASON_ID)?.focus(); // R10-17
    } else onSave({ on, type, reason: reason.trim() });
  };

  return (
    <Dialog
      title={current ? '병행 포기 수정' : '병행 포기 입력'}
      onClose={onCancel}
      footer={
        <EditDialogFooter
          isSaving={false}
          isChanged={isDateReady}
          saveLabel="확인"
          onCancel={onCancel}
          onSave={save}
          onDelete={current ? () => onSave(null) : undefined}
        />
      }
    >
      <div className="space-y-4">
        <div>
          <p className={`mb-1.5 ${EDIT_FIELD_LABEL}`}>
            포기일 <span className="text-slate-400">*</span>
          </p>
          <DatePickerField
            ariaLabel="병행 포기일"
            value={on}
            onChange={setOn}
            onValidityChange={(valid) => setIsDateValid(valid)}
          />
          <p className="mt-1.5 text-xs text-slate-500">
            포기일이 든 주차부터 병행 부문 출결을 점수에 세지 않습니다.
          </p>
        </div>
        <div>
          <p className={`mb-1.5 ${EDIT_FIELD_LABEL}`}>
            종류 <span className="text-slate-400">*</span>
          </p>
          <SelectDropdown
            ariaLabel="병행 포기 종류"
            value={type}
            options={isAdv ? ADV_TYPE_OPTIONS : TYPE_OPTIONS}
            buttonClassName="h-10 w-full text-left"
            onChange={(next) => setType(next === 'FORCE_MAJEURE' ? 'FORCE_MAJEURE' : 'GIVE_UP')}
          />
          <p className="mt-1.5 text-xs text-slate-500">
            불가항력은 운영진 회의에서 증빙을 확인하고 인정한 경우에만 고릅니다.
          </p>
        </div>
        <div>
          <label htmlFor={REASON_ID} className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
            사유 <span className="text-slate-400">*</span>
          </label>
          <input
            id={REASON_ID}
            value={reason}
            maxLength={REASON_MAX_LENGTH}
            placeholder={`사유 입력 (${REASON_MIN_LETTERS}자 이상)`}
            onChange={(event) => setReason(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) save();
            }}
            required
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={`${REASON_ID}-error`}
            className={`${FIELD_INPUT} w-full`}
          />
          <FieldError id={`${REASON_ID}-error`} error={reasonError} />
        </div>
      </div>
    </Dialog>
  );
}
