/**
 * 회원 등록(MEM-02)·수정(MEM-03) 요청 본문. 화면 입력값(camelCase)을 명세 요청(snake_case)으로 바꾼다.
 * 명세는 빈 문자열을 받지 않아(400) 빈 선택 칸은 등록에서는 빼고, 수정에서 지울 때는 null로 보낸다.
 */
import type { ClubMemberForm } from './dto';

/** 등록·수정에서 보내는 칸 */
export type MemberWriteFields = Pick<
  ClubMemberForm,
  'name' | 'term' | 'track' | 'status' | 'phone' | 'email' | 'birthDate' | 'university' | 'major'
>;

const REQUIRED_FIELDS = ['name', 'term', 'track', 'status'] as const;
const OPTIONAL_FIELDS = {
  phone: 'phone',
  email: 'email',
  birthDate: 'birth_date',
  university: 'university',
  major: 'major',
} as const;
type OptionalField = keyof typeof OPTIONAL_FIELDS;
const OPTIONAL_KEYS = Object.keys(OPTIONAL_FIELDS) as OptionalField[];

const optionalValue = (value: string | null): string | null => (value ? value : null);

/** 등록 요청. 빈 선택 칸은 보내지 않는다. */
export function memberCreateBody(fields: MemberWriteFields): Record<string, unknown> {
  const body: Record<string, unknown> = Object.fromEntries(
    REQUIRED_FIELDS.map((key) => [key, fields[key]]),
  );
  for (const key of OPTIONAL_KEYS) {
    const value = optionalValue(fields[key]);
    if (value !== null) body[OPTIONAL_FIELDS[key]] = value;
  }
  return body;
}

/** 수정 요청에서 version을 뺀 바꾼 칸. 지운 선택 칸은 null이다. 바꾼 칸이 없으면 빈 객체다. */
export function memberUpdateChanges(
  current: MemberWriteFields,
  fields: MemberWriteFields,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const key of REQUIRED_FIELDS) {
    if (fields[key] !== current[key]) body[key] = fields[key];
  }
  for (const key of OPTIONAL_KEYS) {
    const value = optionalValue(fields[key]);
    if (value !== optionalValue(current[key])) body[OPTIONAL_FIELDS[key]] = value;
  }
  return body;
}
