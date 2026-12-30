/** 횟수 한 칸. 0회는 흐리게, 읽지 못했으면(null) `-`를 적는다. */
import { TEXT_BODY } from '@/shared/ui/table/tableStyles';

export function CountValue({ count, unit = '' }: { count: number | null; unit?: '회' | '' }) {
  if (count === null) return <span className="font-normal text-slate-500">-</span>;
  return (
    <span
      className={count > 0 ? `text-sm font-semibold ${TEXT_BODY}` : 'text-slate-500 font-normal'}
    >
      {count}
      {unit}
    </span>
  );
}
