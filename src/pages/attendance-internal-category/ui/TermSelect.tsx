import { SelectDropdown } from '@/shared/ui/SelectDropdown';

interface TermSelectProps {
  value: number | null;
  terms: readonly number[];
  onChange: (term: number | null) => void;
}

const ALL = 'all';

/** 기수 선택 드롭다운. 공용 선택 드롭다운(SelectDropdown) 모양을 쓴다. */
export function TermSelect({ value, terms, onChange }: TermSelectProps) {
  const options = [
    { value: ALL, label: '전체' },
    ...terms.map((term) => ({ value: String(term), label: `${term}기` })),
  ];
  return (
    <SelectDropdown
      ariaLabel="기수"
      value={value === null ? ALL : String(value)}
      options={options}
      onChange={(next) => onChange(next === ALL ? null : Number(next))}
      buttonClassName="h-[30px] min-w-[4.5rem] text-left"
    />
  );
}
