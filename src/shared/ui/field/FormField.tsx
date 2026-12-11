import type { ReactNode } from 'react';

import { EDIT_FIELD_LABEL } from '@/shared/ui/systemStyles';

/** 칸 아래 오류 문구. 문구가 없어도 한 줄 높이를 잡아 둬서, 오류가 뜰 때 아래 칸이 밀리지 않는다. */
const FIELD_ERROR = 'mt-1 min-h-[1lh] text-xs text-red-600';

interface FormFieldProps {
  label: string;
  isRequired?: boolean;
  /** 입력칸 id. 없으면(드롭다운 등) 칸 이름을 label 대신 span으로 둔다. */
  inputId?: string;
  error?: string;
  errorId?: string;
  children: ReactNode;
}

/** 편집 창의 칸 이름 + 입력칸 + 칸 아래 오류 한 줄. 아카이빙·수료자 후기 편집 창이 함께 쓴다. */
export function FormField({
  label,
  isRequired,
  inputId,
  error,
  errorId,
  children,
}: FormFieldProps) {
  const Label = inputId ? 'label' : 'span';
  return (
    <div>
      <Label htmlFor={inputId} className={EDIT_FIELD_LABEL}>
        {label} {isRequired && <span className="font-bold text-slate-400">*</span>}
      </Label>
      {children}
      <p id={errorId} className={FIELD_ERROR}>
        {error}
      </p>
    </div>
  );
}
