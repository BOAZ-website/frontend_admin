export type ScoreUnit = '점' | '';

/** 점수 표기: 양수 `+2.5`, 음수 `-1`, 0은 부호 없이 `0`. 읽지 못한 점수(null)는 0점으로 보이지 않게 `-`다. */
export const scoreText = (score: number | null, unit: ScoreUnit = ''): string =>
  score === null ? '-' : `${score > 0 ? '+' : ''}${score}${unit}`;
