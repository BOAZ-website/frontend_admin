import { BRAND_SELECTED } from '@/shared/ui/modalStyles';

export type PeriodTabUnit = '주차' | '회차';

interface PeriodTabState {
  unit: PeriodTabUnit;
  isActive: boolean;
  /** 아직 열리지 않은 주차. 고를 수는 있고 흐리게 보인다. */
  isUpcoming?: boolean;
  /** 고를 수 없는 탭. */
  isBlocked?: boolean;
  /** 휴강 주차. 연분홍 바탕에 분홍 테두리, 고르면 분홍으로 채운다. 검토 대기·예정보다 우선한다. */
  isVoid?: boolean;
  /** 검토 대기 회차. 주황 테두리, 고르면 주황으로 채운다. 예정보다 우선한다. */
  isPending?: boolean;
}

/** 회차·주차 탭 버튼의 모양. 출결 관리와 출결 입력이 함께 쓴다. 너비는 부르는 쪽이 정한다. */
export function periodTabClass({
  unit,
  isActive,
  isUpcoming = false,
  isBlocked = false,
  isVoid = false,
  isPending = false,
}: PeriodTabState): string {
  const shadow =
    unit === '주차' && !isActive && (!isUpcoming || isPending) && !isBlocked && !isVoid
      ? 'shadow-2xs'
      : '';
  const tone = isBlocked
    ? 'cursor-not-allowed border border-slate-200/60 bg-slate-100/60 text-slate-300'
    : isVoid
      ? isActive
        ? 'cursor-pointer bg-pink-600 border border-pink-600 text-white'
        : 'cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-pink-100 bg-pink-50 border border-pink-400'
      : isPending
        ? isActive
          ? 'cursor-pointer bg-amber-700 border border-amber-700 text-white'
          : 'cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-amber-50 bg-white border border-amber-500'
        : isActive
          ? `cursor-pointer ${BRAND_SELECTED}`
          : isUpcoming
            ? 'cursor-pointer text-slate-500 hover:text-slate-700 bg-slate-50/70 border border-slate-200/70'
            : 'cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 bg-white border border-slate-200/90';
  return `h-11 rounded-sm text-xs font-bold transition-colors flex flex-col items-center justify-center shrink-0 select-none ${shadow} ${tone}`;
}

/** 번호 탭 하나의 너비. */
export const PERIOD_TAB_WIDTH = 'w-[58px]';
