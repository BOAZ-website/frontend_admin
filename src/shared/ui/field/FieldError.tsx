/** 칸 아래 오류 문구. 문구가 없어도 한 줄 높이를 잡아 둬서, 오류가 뜰 때 아래 칸이 밀리지 않는다. */
export const FIELD_ERROR = 'mt-1 min-h-[1lh] text-xs text-red-600';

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
