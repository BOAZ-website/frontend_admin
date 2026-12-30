import { TOTAL_BG } from '@/shared/ui/table/tableStyles';

import type { ScoreField } from '../model/scoreColumns';

interface ScoreColumnClass {
  /** 기본 너비이자 처음 그릴 때의 최소 너비. 열마다 머리 칸 하나에 준다. */
  width: string;
  /** 본문 칸 바탕. 병행 부문 줄도 같이 쓴다. */
  cell?: string;
}

/** 출석 점수와 병행 점수 열은 기본 너비가 같아야 해서 한 값을 쓴다. */
const SESSION_SCORE_WIDTH = 'min-w-[84px]';

/** 점수 열의 모양. 열의 종류와 순서는 SCORE_COLUMNS가 정하고, 열을 빠뜨리면 타입 검사에서 걸린다. */
export const SCORE_COLUMN_CLASS: Readonly<Record<ScoreField, ScoreColumnClass>> = {
  late: { width: 'min-w-[84px]' },
  earlyLeave: { width: 'min-w-[70px]' },
  absent: { width: 'min-w-[84px]' },
  attendance: { width: SESSION_SCORE_WIDTH, cell: TOTAL_BG },
  parallel: { width: SESSION_SCORE_WIDTH, cell: TOTAL_BG },
  study: { width: 'min-w-[80px]' },
  event: { width: 'min-w-[80px]' },
  total: { width: 'min-w-[110px]', cell: TOTAL_BG },
};
