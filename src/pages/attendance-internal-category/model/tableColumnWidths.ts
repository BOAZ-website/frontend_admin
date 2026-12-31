/** 출결 관리 표의 열 기본 너비(px) 중 여러 열이 함께 쓰는 값. 열 구성은 attendanceTableColumns.ts와 studyScoreTable.ts가 정한다. */

import { TERM_WIDTH, TRACK_WIDTH, WEEK_WIDTH } from '@/shared/ui/table/columnWidths';
import { NAME_WIDTH } from '@/shared/ui/table/nameColumn';

export const COUNT_WIDTH = 80;
export const SCORE_WIDTH = 104;
/** 개별 회차의 회차 열: 출석/결석/미기록 버튼 묶음(202px)에 칸 여백을 더한 값. */
export const STUDY_ROUND_BUTTONS_WIDTH = 222;

/** 스터디 점수 집계 표의 열 종류별 기본 너비. */
export const STUDY_SCORE_COL_WIDTHS = {
  term: TERM_WIDTH,
  name: NAME_WIDTH,
  track: TRACK_WIDTH,
  /** 조·스터디 이름. 더 길면 끝을 흐리게 지운다. */
  team: 126,
  round: WEEK_WIDTH,
  count: COUNT_WIDTH,
  /** '친바 참여 횟수'처럼 COUNT_WIDTH에 다 들어가지 않는 횟수 열 */
  longCount: 96,
  score: SCORE_WIDTH,
  /** 총점: 머리글 아래 포함 항목이 한 줄에 들어가는 폭. 스터디 팀 표의 점수 열도 함께 쓴다. */
  studyTotal: 136,
  overallTotal: 112,
} as const;

/** 상태 버튼 묶음(StatusSegment)이 들어가는 열의 너비: 버튼(64px)과 사이 간격에 칸 여백을 더한 값. */
const statusButtonsWidth = (count: number) => count * 66 + 28;
/** 상태 글자만 있는 열의 최소 너비. */
const STATUS_TEXT_MIN_WIDTH = 92;

/** 팀 표(주차 하나) 출결 열의 기본 너비. buttonCount는 칸에 놓이는 상태 버튼 수(글자만이면 0)다. */
export function defaultStatusColWidth(isAdv: boolean, buttonCount: number): number {
  if (buttonCount > 0) return statusButtonsWidth(buttonCount);
  return isAdv ? 110 : STATUS_TEXT_MIN_WIDTH;
}

/** 팀 표 출결 열의 최소 너비. 제목보다 넓은 버튼이 깨지지 않게 더 좁아지지 않는다. */
export function minStatusColWidth(buttonCount: number): number {
  return buttonCount > 0 ? statusButtonsWidth(buttonCount) : STATUS_TEXT_MIN_WIDTH;
}
