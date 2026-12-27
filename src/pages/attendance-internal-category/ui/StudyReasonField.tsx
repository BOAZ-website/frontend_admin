import {
  REASON_MAX_LENGTH as MAX_LENGTH,
  REASON_MIN_LETTERS as MIN_LETTERS,
  reasonLetterCount,
} from '@/entities/attendance/model/reason';
import { FieldError } from '@/shared/ui/field/FieldError';
import { EDIT_FIELD_LABEL, FIELD_INPUT } from '@/shared/ui/systemStyles';

interface StudyReasonFieldProps {
  id: string;
  value: string;
  disabled?: boolean;
  /** 저장을 눌렀는데 사유가 모자랐으면 true. 그때부터 모자란 동안 오류를 보인다. */
  showError: boolean;
  onChange: (value: string) => void;
  /** Enter를 누르면 부른다. 저장할 수 있는지는 부르는 쪽이 판단한다. */
  onEnter: () => void;
}

/** 스터디 출결을 정정할 때 받는 사유 입력칸(ATT-50). 글자 수 규칙은 `studyReason.ts`. */
export function StudyReasonField({
  id,
  value,
  disabled,
  showError,
  onChange,
  onEnter,
}: StudyReasonFieldProps) {
  const isShort = reasonLetterCount(value) < MIN_LETTERS;
  // 충분히 쳤는데도 모자라면 세지 않는 글자를 쓴 것이라, 그때는 이유까지 알린다.
  const hasUncounted = value.trim().length >= MIN_LETTERS;
  const error =
    showError && isShort
      ? `${hasUncounted ? '공백, 특수기호, 이모지를 빼고 ' : ''}${MIN_LETTERS}자 이상 입력해 주세요`
      : undefined;
  return (
    <div>
      <label htmlFor={id} className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
        정정 사유 <span className="text-slate-400">*</span>
      </label>
      <input
        id={id}
        value={value}
        maxLength={MAX_LENGTH}
        placeholder={`사유 입력 (${MIN_LETTERS}자 이상)`}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) onEnter();
        }}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-error`}
        className={`${FIELD_INPUT} w-full`}
      />
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}
