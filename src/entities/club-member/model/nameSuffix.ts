/**
 * 동명이인 구분값(name_suffix). 백엔드 MemberService.resolveNameSuffix·suffixOf를 그대로 옮겼다(erd/member.md "표시와 수정").
 * 같은 기수·부문·이름의 회원이 있을 때만 출생연도 끝 두 자리를 붙이고, 한 번 붙인 값은 동명이인이 사라져도 지우지 않는다.
 */

export interface SameNameMember {
  id: string;
  nameSuffix: string | null;
  birthDate: string | null;
}

export interface NameSuffixResult {
  /** 대상 회원의 구분값 */
  suffix: string | null;
  /** 구분값이 없던 동명이인에게 새로 붙일 값(회원 id → 구분값) */
  assign: ReadonlyMap<string, string>;
}

/** 구분값을 정할 수 없는 경우(생년월일이 없거나 구분값이 겹침). 부르는 쪽이 409 MEMBER_NAME_CONFLICT로 바꾼다. */
export class NameSuffixConflict extends Error {}

/** 화면에 보이는 이름(백엔드 display_name): 이름 뒤에 구분값을 구분자 없이 붙인다. 예: 김민수98 */
export const displayNameOf = (name: string, nameSuffix: string | null): string =>
  name + (nameSuffix ?? '');

/** 생년월일(YYYY-MM-DD)의 출생연도 끝 두 자리. 생년월일이 없으면 null이다. */
export const suffixOf = (birthDate: string | null): string | null =>
  birthDate === null ? null : birthDate.slice(2, 4);

/**
 * 대상의 구분값을 정하고, 구분값이 없던 동명이인에게 붙일 값도 함께 돌려준다.
 * 동명이인이 없으면 기존 구분값을 두되, 생년월일을 고쳤으면 고친 연도로 바꾸고 지웠으면 그대로 둔다.
 *
 * @param others 대상을 뺀 같은 기수·부문·이름의 회원(지운 회원 제외, 상태 무관)
 */
export function resolveNameSuffix(
  currentSuffix: string | null,
  birthDate: string | null,
  birthDateChanged: boolean,
  others: readonly SameNameMember[],
): NameSuffixResult {
  if (others.length === 0) {
    const suffix =
      currentSuffix !== null && birthDateChanged && birthDate !== null
        ? suffixOf(birthDate)
        : currentSuffix;
    return { suffix, assign: new Map() };
  }
  const target = birthDateChanged || currentSuffix === null ? suffixOf(birthDate) : currentSuffix;
  if (target === null) throw new NameSuffixConflict();
  const seen = new Set([target]);
  const assign = new Map<string, string>();
  for (const other of others) {
    let suffix = other.nameSuffix;
    if (suffix === null) {
      suffix = suffixOf(other.birthDate);
      if (suffix === null) throw new NameSuffixConflict();
      assign.set(other.id, suffix);
    }
    if (seen.has(suffix)) throw new NameSuffixConflict();
    seen.add(suffix);
  }
  return { suffix: target, assign };
}
