import { ChevronLeft, ChevronRight } from 'lucide-react';

import { pageItems } from './pageItems';

/**
 * 이전·다음 화살표 버튼. 끝 쪽에서는 disabled 대신 aria-disabled로 흐리게만 둔다.
 * disabled로 끄면 키보드로 누르던 버튼에서 포커스가 빠져 다음 Tab이 화면 처음부터 시작한다.
 */
const PAGER_STEP_BTN =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-slate-500';

/** 쪽 번호 버튼. 지금 쪽은 사이드바의 현재 메뉴처럼 옅은 회색 바탕에 진한 글자다(6-3절). */
const PAGE_BTN =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-sm tabular-nums transition-colors';
const PAGE_BTN_IDLE = 'text-slate-500 hover:bg-slate-100/70 hover:text-slate-900';
const PAGE_BTN_CURRENT = 'bg-slate-100 font-semibold text-slate-900';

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
 * 쪽 넘김: 가운데에 이전 화살표, 쪽 번호(많으면 … 으로 줄임), 다음 화살표.
 * 한 쪽뿐이어도 보인다(이전·다음은 흐리게 두고 눌러도 넘어가지 않는다). 쪽 수가 바뀔 때 화면이 튀지 않게 하려는 것이다.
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
      <ul className="flex items-center gap-1">
        <li>
          <button
            type="button"
            onClick={() => current > 1 && onChange(current - 1)}
            aria-disabled={current <= 1}
            aria-label="이전 쪽"
            className={PAGER_STEP_BTN}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        </li>
        {pageItems(current, last).map((item, index) =>
          item === 'gap' ? (
            // '…'은 앞뒤로 하나씩만 생겨 자리(index)가 안정된 키다.
            <li
              key={`gap-${index}`}
              aria-hidden="true"
              className="w-8 text-center text-sm text-slate-500"
            >
              …
            </li>
          ) : (
            <li key={item}>
              <button
                type="button"
                onClick={() => onChange(item)}
                aria-label={`${item}쪽`}
                aria-current={item === current ? 'page' : undefined}
                className={`${PAGE_BTN} ${item === current ? PAGE_BTN_CURRENT : PAGE_BTN_IDLE}`}
              >
                {item}
              </button>
            </li>
          ),
        )}
        <li>
          <button
            type="button"
            onClick={() => current < last && onChange(current + 1)}
            aria-disabled={current >= last}
            aria-label="다음 쪽"
            className={PAGER_STEP_BTN}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      </ul>
      {/* 화면 읽기 프로그램이 쪽을 넘긴 뒤 몇 쪽인지 읽어 주게 한다. 화면에는 보이지 않는다. */}
      <span aria-live="polite" className="sr-only">{`${current} / ${last}쪽`}</span>
    </nav>
  );
}
