/**
 * 참가자 추가 창의 입력 형식 검사. 형식이 틀린 칸이 있으면 추가하지 않고, 칸 아래에 고치는 방법을 빨갛게 보여 준다.
 * 비어 있는 칸은 이름을 빼고 검사하지 않는다(이름만 필수).
 */

import { validateCohort, validateEmail, validatePhone } from '@/shared/lib/inputFormat';

export const NAME_REQUIRED_ERROR = '이름을 입력해 주세요.';

/** 열 이름으로 고른 형식 규칙. 해당하는 규칙이 없는 열은 아무 값이나 받는다. 형식 검사는 inputFormat의 것을 쓴다. */
const FORMAT_RULES: readonly {
  matches: (label: string) => boolean;
  errorOf: (value: string) => string | null;
}[] = [
  { matches: (label) => label.includes('기수'), errorOf: validateCohort },
  {
    matches: (label) => ['전화', '연락처', '핸드폰', '휴대폰'].some((word) => label.includes(word)),
    errorOf: validatePhone,
  },
  {
    matches: (label) => label.includes('메일') || label.toLowerCase().includes('email'),
    errorOf: validateEmail,
  },
];

/** 추가 컬럼 한 칸의 형식 오류. 맞거나 비어 있으면 undefined다. */
export function quickAddFieldErrorOf(label: string, value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const rule = FORMAT_RULES.find((item) => item.matches(label));
  return rule?.errorOf(trimmed) ?? undefined;
}
