/** 버튼 묶음과 버튼 하나의 모양. 크기(64×28)는 여기서만 정한다. 모양이 특별한 버튼(말풍선 등)은 클래스만 가져다 쓴다. */
export const STATUS_SEGMENT_GROUP =
  'inline-flex shrink-0 gap-0.5 p-0.5 rounded-md bg-slate-100/90 border border-slate-200/60 shadow-2xs select-none';
export const STATUS_SEGMENT_BUTTON =
  'inline-flex h-[28px] w-[64px] shrink-0 items-center justify-center gap-1 rounded-md px-1 text-xs leading-none whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';

interface StatusSegmentProps<T extends string> {
  ariaLabel: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  /** 상태별 색. 고른 버튼은 active, 나머지는 inactive. */
  styles: Record<T, { active: string; inactive: string }>;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/** 출결 상태를 한 번에 고르는 버튼 묶음(행사·스터디·BASE·ADV 공통). */
export function StatusSegment<T extends string>({
  ariaLabel,
  value,
  options,
  styles,
  disabled = false,
  onChange,
}: StatusSegmentProps<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={STATUS_SEGMENT_GROUP}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation();
            onChange(option.value);
          }}
          className={`${STATUS_SEGMENT_BUTTON} ${styles[option.value][option.value === value ? 'active' : 'inactive']}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
