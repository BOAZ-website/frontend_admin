/** 칸 아래 오류 문구. 문구가 없어도 한 줄 높이를 잡아 둬서, 오류가 뜰 때 아래 칸이 밀리지 않는다. */
export const FIELD_ERROR = 'mt-1 min-h-[1lh] text-xs text-red-600';

/** 칸 아래 늘 보이는 입력 규칙 안내. 오류(`FieldError`)는 그 아래에 따로 뜬다. */
export const FIELD_HINT = 'mt-1 text-xs text-slate-500';

interface FieldErrorProps {
  /** 칸의 `aria-describedby`가 가리키는 id. */
  id?: string;
  error?: string;
}

export function FieldError({ id, error }: FieldErrorProps) {
  return (
    <p id={id} className={FIELD_ERROR}>
      {error}
    </p>
  );
}
