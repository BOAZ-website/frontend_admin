import type { InputHTMLAttributes } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface StepperInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'min' | 'max'
> {
  value: string;
  min: number;
  /** 입력 중 방향키로 내릴 수 있는 하한. 제출 최소값보다 낮게 둘 수 있다. */
  stepMin?: number;
  /** 없으면 위로는 제한하지 않는다. */
  max?: number;
  /** 위아래 버튼이나 방향키로 1씩 바꿀 때 새 값을 받는다. */
  onStep: (next: string) => void;
}

const STEP_BUTTON =
  'flex w-7 flex-1 cursor-pointer items-center justify-center text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:cursor-default disabled:text-slate-200 disabled:hover:bg-transparent';

/**
 * 숫자 입력칸. 브라우저 기본 화살표(type="number") 대신 칸 안 오른쪽에 위아래 버튼을 두고,
 * 방향키 ↑↓로도 1씩 바꾼다. 비어 있을 때 올리면 min부터 시작한다.
 */
export function StepperInput({
  value,
  min,
  stepMin = min,
  max = Infinity,
  onStep,
  onKeyDown,
  className = '',
  ...inputProps
}: StepperInputProps) {
  const nextOf = (step: 1 | -1) => (value === '' ? min : Number(value) + step);
  const canStep = (step: 1 | -1) => {
    const next = nextOf(step);
    return next >= stepMin && next <= max;
  };
  const step = (direction: 1 | -1) => {
    if (canStep(direction)) onStep(String(nextOf(direction)));
  };

  return (
    <div className="relative">
      <input
        {...inputProps}
        type="text"
        inputMode="numeric"
        value={value}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          step(event.key === 'ArrowUp' ? 1 : -1);
        }}
        className={`${className} pr-9!`}
      />
      <div className="absolute inset-y-1 right-1 flex flex-col overflow-hidden rounded-sm">
        {([1, -1] as const).map((direction) => (
          <button
            key={direction}
            type="button"
            // 키보드는 칸에서 방향키로 바꾸므로 버튼은 Tab 순서에서 뺀다.
            tabIndex={-1}
            aria-label={direction > 0 ? '1 늘리기' : '1 줄이기'}
            disabled={!canStep(direction)}
            onClick={() => step(direction)}
            className={STEP_BUTTON}
          >
            {direction > 0 ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        ))}
      </div>
    </div>
  );
}
