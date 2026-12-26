import { stripHyphens } from '@/shared/lib/inputFormat';

// 한글은 끝말로, 영문은 phone·mobile로 끝나거나 tel·telephone 그 자체일 때만 본다("hotel"이 tel로 끝나도 아님).
const PHONE_LABEL =
  /(연락처|전화|전화번호|휴대폰|휴대폰번호|휴대전화|휴대전화번호|핸드폰|핸드폰번호|phone|phonenumber|mobile)$|^(tel|telephone)$/;

const plainLabel = (label: string) =>
  label
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, '')
    .replace(/\d+$/, '');

/**
 * 행사 명단의 열 이름이 전화번호 열인지. 소문자로 바꾸고 소괄호 안 설명·공백·끝의 숫자를 지운 뒤,
 * 전화번호를 뜻하는 말로 끝나면 참이다("비상연락처", "보호자 연락처", "전화번호1" 포함).
 * "연락 방법"·"연락처 수신 동의"처럼 연락이 들어가도 그 말로 끝나지 않는 열은 전화번호가 아니다.
 */
export function isPhoneLabel(label: string): boolean {
  return PHONE_LABEL.test(plainLabel(label));
}

/**
 * 명단의 열 이름 중 본인 번호를 적는 열 하나. '본인'이라고 적힌 열이 먼저다. 그다음은 열 이름 전체가 전화번호를 뜻하는 말인 열("휴대폰 번호", "전화번호(본인)")을
 * 앞에 다른 말이 붙은 열("비상연락처", "보호자 연락처")보다 먼저 고른다. 그런 열이 없으면 맨 앞의 전화번호 열이다.
 */
export function ownPhoneLabelOf(labels: readonly string[]): string | undefined {
  const phones = labels.filter(isPhoneLabel);
  return (
    phones.find((label) => label.includes('본인')) ??
    ['전화번호', '연락처'].find((label) => phones.includes(label)) ??
    phones.find((label) => PHONE_LABEL.exec(plainLabel(label))?.index === 0) ??
    phones[0]
  );
}

/** 행사 명단 한 칸의 저장값. 전화번호 열만 하이픈을 지우고, 다른 응답은 그대로 둔다. */
export function normalizeAnswer(label: string, value: string): string {
  return isPhoneLabel(label) ? stripHyphens(value) : value;
}
