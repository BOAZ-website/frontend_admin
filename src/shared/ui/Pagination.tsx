import { ChevronLeft, ChevronRight } from 'lucide-react';

/** 이전·다음 버튼. */
const PAGER_BTN =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';

interface PaginationProps {
  /** 지금 쪽(1부터). */
  page: number;
  /** 전체 쪽 수. 0이어도 한 쪽으로 보인다. */
  totalPages: number;
  onChange: (page: number) => void;
  /**
   * 바깥 상자 모양. 기본은 가운데이고, 부모가 세로 flex면 mt-auto로 맨 아래에 붙는다.
   * 목록이 짧아도 쪽 넘김이 화면마다 같은 자리(아래)에 오게 하려는 것이다.
   */
  className?: string;
}

/**
 * 쪽 넘김: 가운데에 이전 · '지금 쪽 / 전체 쪽' · 다음.
 * 한 쪽뿐이어도 보인다(이전·다음은 꺼진다). 쪽 수가 바뀔 때 화면이 튀지 않게 하려는 것이다.
 */
export function Pagination({
  page,
  totalPages,
  onChange,
  className = 'mt-auto flex justify-center pt-2',
}: PaginationProps) {
  const last = Math.max(1, totalPages);
  const current = Math.min(Math.max(1, page), last);
  return (
    <nav aria-label="쪽 넘김" className={className}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(current - 1)}
          disabled={current <= 1}
          aria-label="이전 쪽"
          className={PAGER_BTN}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span
          aria-live="polite"
          className="min-w-16 text-center text-xs font-semibold tabular-nums text-slate-600"
        >
          {current} / {last}
        </span>
        <button
          type="button"
          onClick={() => onChange(current + 1)}
          disabled={current >= last}
          aria-label="다음 쪽"
          className={PAGER_BTN}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
