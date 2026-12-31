/**
 * 입력 형식 검사. 값이 형식에 맞으면 null, 틀리면 칸 아래에 보일 문구를 돌려준다.
 * 형식만 본다. 필수 여부(빈 값을 막을지)는 부르는 쪽이 정한다.
 * 정규식은 백엔드와 같다(비밀번호 `AdminPasswordResetRequest`, 이메일 `RecruitmentService`, 전화번호는 홈페이지와 같은 숫자 10~11자리).
 * 바꿀 때는 백엔드 코드를 먼저 확인한다.
 */

export const EMAIL_MAX_LENGTH = 255;

const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[!@#$%^&*]).{8,}$/;
const EMAIL_PATTERN = /^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+$/;
const PHONE_PATTERN = /^01[0-9]{8,9}$/;
const COHORT_PATTERN = /^\d+$/;

export const PASSWORD_ERROR =
  '비밀번호는 8자 이상이며 영문, 숫자, 특수문자(!@#$%^&*)를 각 1개 이상 포함해야 합니다.';
/** 새 비밀번호 칸 아래에 평소 보이는 규칙 안내. 오류가 나면 그 자리에 오류 문구가 보인다(오류 문구 `PASSWORD_ERROR`의 짧은 말). */
export const PASSWORD_HINT = '8자 이상, 영문, 숫자, 특수문자(!@#$%^&*) 포함';
export const EMAIL_ERROR = '이메일은 name@example.com 형식으로 입력해 주세요.';
export const PHONE_ERROR = '전화번호 형식이 올바르지 않습니다. (예: 01012345678)';
export const COHORT_ERROR = '기수는 1 이상의 숫자로 입력해 주세요. 예: 28';

/** 새로 정하는 비밀번호. 앞뒤 공백도 비밀번호의 일부라 지우지 않고 그대로 검사한다. */
export function validatePassword(value: string): string | null {
  return PASSWORD_PATTERN.test(value) ? null : PASSWORD_ERROR;
}

export function validateEmail(value: string): string | null {
  return value.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(value) ? null : EMAIL_ERROR;
}

/** 하이픈 없는 숫자만 받는다. 사람이 직접 넣은 하이픈은 오류이고, 파일에서 읽은 값은 `stripHyphens`로 먼저 지운다. */
export function validatePhone(value: string): string | null {
  return PHONE_PATTERN.test(value) ? null : PHONE_ERROR;
}

/** 1 이상의 안전한 정수(`Number.isSafeInteger`). 20자리 같은 값은 숫자로 바꾸면 부정확해져 막는다. */
export function validateCohort(value: string): string | null {
  return COHORT_PATTERN.test(value) && Number.isSafeInteger(Number(value)) && Number(value) >= 1
    ? null
    : COHORT_ERROR;
}

/**
 * 주소·쿼리에 글자로 온 양의 정수(id, 쪽 번호). 아니면 null.
 * `Number()`는 '1e2', '0x10', '1.0'과 빈 값도 숫자로 바꾸므로 숫자 글자만 받는다.
 */
export function positiveIntOf(value: string | null | undefined): number | null {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** 전화번호 구분자(하이픈·공백·점)를 지운다. 저장·검색·표시 전에 쓴다. */
export function stripHyphens(value: string): string {
  return value.replace(/[-\s.]/g, '');
}

/** 저장된 숫자를 읽기 쉽게 010-1234-5678(11자리) · 010-123-4567(10자리) 모양으로 보여 준다. 다른 모양은 그대로 둔다. */
export function formatPhone(phone: string): string {
  const trimmed = phone.trim();
  const digits = stripHyphens(trimmed);
  if (/^01\d{9}$/.test(digits)) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }
  if (/^01\d{8}$/.test(digits)) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return trimmed;
}

/** 전화번호 검색. 검색어와 값 모두 하이픈을 지우고 비교해서 하이픈을 넣어도 빼도 찾아진다. */
export function phoneMatches(phone: string, query: string): boolean {
  const needle = stripHyphens(query.trim());
  return needle !== '' && stripHyphens(phone).includes(needle);
}
