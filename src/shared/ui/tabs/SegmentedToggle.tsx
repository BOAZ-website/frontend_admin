export interface SegmentedToggleItem<T extends string> {
  id: T;
  label: string;
}

interface SegmentedToggleProps<T extends string> {
  items: readonly SegmentedToggleItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** 묶음의 이름. 화면 읽기 프로그램이 읽는다. */
  label: string;
}

/**
 * 몇 개 값 중 하나를 고르는 묶음 토글(출결 관리의 방학·학기와 같은 모양).
 * 회색 바탕 상자 안에서 고른 값만 흰 바탕으로 보이고, aria-pressed로 표시한다.
 */
export function SegmentedToggle<T extends string>({
  items,
  value,
  onChange,
  label,
}: SegmentedToggleProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit items-center rounded-md border border-slate-200/80 bg-slate-100/90 p-0.5 text-xs select-none"
    >
      {items.map(({ id, label: itemLabel }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`cursor-pointer rounded-sm px-3 py-1 font-bold whitespace-nowrap transition-all ${
            value === id
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {itemLabel}
        </button>
      ))}
    </div>
  );
}
