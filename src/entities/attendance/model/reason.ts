/** 출결 정정 사유 규칙(백엔드 ATT-50): 공백·특수기호·이모지를 뺀 글자 5자 이상, 전체 200자 이하. 화면과 임시 API가 같이 쓴다. */
export const REASON_MIN_LETTERS = 5;
export const REASON_MAX_LENGTH = 200;

/** 공백·특수기호·이모지를 뺀 글자(문자·숫자) 수. */
export const reasonLetterCount = (value: string): number =>
  value.match(/[\p{L}\p{N}]/gu)?.length ?? 0;

/** 앞뒤 공백을 뺀 값이 사유 규칙을 지키는지. 길이는 코드포인트로 센다. */
export const isValidReason = (value: unknown): value is string =>
  typeof value === 'string' &&
  reasonLetterCount(value.trim()) >= REASON_MIN_LETTERS &&
  [...value.trim()].length <= REASON_MAX_LENGTH;
