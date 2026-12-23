import type { FilterDropdownOption } from '@/shared/ui/FilterDropdown';

/** 거르지 않는 '전체' 선택지의 값. */
export const ALL_EMAIL_DOMAINS = '';

/** 메일 서비스 필터의 선택지. 값은 이메일의 @ 뒤 도메인이다. */
export const EMAIL_DOMAIN_OPTIONS: readonly FilterDropdownOption<string>[] = [
  { value: ALL_EMAIL_DOMAINS, label: '전체 메일' },
  { value: 'gmail.com', label: '구글' },
  { value: 'naver.com', label: '네이버' },
  { value: 'kakao.com', label: '카카오' },
  { value: 'daum.net', label: '다음' },
];

/** 이메일의 @ 뒤 도메인(소문자). @가 없으면 ''. 예: 'a@Naver.com' → 'naver.com'. 한메일은 다음과 같은 서비스라 'daum.net'으로 본다. */
export function emailDomainOf(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf('@');
  if (at < 0) return '';
  const domain = trimmed.slice(at + 1).toLowerCase();
  return domain === 'hanmail.net' ? 'daum.net' : domain;
}
