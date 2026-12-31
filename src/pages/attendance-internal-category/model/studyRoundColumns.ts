/** 개별 회차 표의 회차 열 id. 회차를 옮겨도 끈 너비가 이어지게 하나를 쓴다. */
const STUDY_SINGLE_ROUND_COL = 'study_single_round';

export function studyRoundColKey(roundNo: number, isSingleRound: boolean): string {
  return isSingleRound ? STUDY_SINGLE_ROUND_COL : `study_round_w_${roundNo}`;
}
