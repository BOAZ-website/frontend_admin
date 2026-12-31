/** 칸 아래 문구. 문구가 없어도 한 줄 높이를 잡아 둬서, 오류가 뜰 때 아래 칸이 밀리지 않는다. */
const FIELD_MESSAGE = 'mt-1 min-h-[1lh] text-xs';

interface FieldErrorProps {
  /** 칸의 `aria-describedby`가 가리키는 id. */
  id?: string;
  error?: string;
  /** 평소에 보일 입력 규칙 안내. 오류가 나면 같은 자리에 오류만 보인다. */
  hint?: string;
}

export function FieldError({ id, error, hint }: FieldErrorProps) {
  return (
    <p id={id} className={`${FIELD_MESSAGE} ${error ? 'text-red-600' : 'text-slate-500'}`}>
      {error || hint}
    </p>
  );
}
