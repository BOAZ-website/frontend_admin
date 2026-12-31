/** 개별 회차 표의 회차 열 id. 회차를 옮겨도 끈 너비가 이어지게 하나를 쓴다. */
const STUDY_SINGLE_ROUND_COL = 'study_single_round';

export function studyRoundColKey(roundNo: number, isSingleRound: boolean): string {
  return isSingleRound ? STUDY_SINGLE_ROUND_COL : `study_round_w_${roundNo}`;
}

/** 표 위 설명 줄에 붙이는 회차·주차 범위. 예: ` (1~8회차)`. 회차가 없으면 빈 문자열. */
export function roundRangeLabel(
  roundNos: readonly number[],
  unit: '회차' | '주차' = '회차',
): string {
  if (roundNos.length === 0) return '';
  const first = Math.min(...roundNos);
  const last = Math.max(...roundNos);
  return first === last ? ` (${first}${unit})` : ` (${first}~${last}${unit})`;
}
