export interface AnswerPart {
  text: string;
  href?: string;
}

function trimUrlEnd(candidate: string): string {
  const balance: Record<string, number> = { ')': 0, ']': 0, '}': 0 };
  const closing: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  for (const character of candidate) {
    if (closing[character]) balance[closing[character]]++;
    else if (character in balance) balance[character]--;
  }
  let end = candidate.length;
  while (end > 0) {
    const character = candidate[end - 1];
    if (/[.,;:!…。！，；：！\p{Pi}\p{Pf}]/u.test(character)) end--;
    else if (character in balance && balance[character] < 0) {
      balance[character]++;
      end--;
    } else if (/\p{Pe}/u.test(character) && !(character in balance)) end--;
    else break;
  }
  return candidate.slice(0, end);
}

/** 주소 뒤에 띄어쓰기 없이 붙는 조사. 영문·숫자나 닫는 괄호 바로 뒤, 주소 끝에 있을 때만 뗀다. */
const PARTICLE_SUFFIX =
  /(?<=[a-z\d)\]}/])(?:(?:에서|에게|으로|에|로)(?:는|도|만|의)?|은|는|이|가|을|를|의|와|과|도|만|까지|부터|이고|이며|입니다|이에요|예요|참고)$/iu;

/** 주소에 붙은 우리말을 뗀다. 경로·쿼리의 한글(예: /작품집, ?q=경험)은 주소로 본다. */
function trimKoreanSuffix(candidate: string): string {
  const authorityStart = candidate.indexOf('://') + 3;
  const remainder = candidate.slice(authorityStart);
  const pathStart = remainder.search(/[/?#]/u);
  const authority = pathStart < 0 ? remainder : remainder.slice(0, pathStart);
  // 영문 주소에 붙은 조사를 제외함. 한글로 시작하는 도메인은 유지함.
  const hostSuffix = authority.search(/[a-z\d]\p{Script=Hangul}/iu);
  if (hostSuffix >= 0) return candidate.slice(0, authorityStart + hostSuffix + 1);
  return pathStart < 0 ? candidate : trimUrlEnd(candidate).replace(PARTICLE_SUFFIX, '');
}

/** HTTP·HTTPS 주소만 분리함. 모든 조각을 이어 붙이면 원문과 같음. */
export function splitAnswerLinks(text: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let cursor = 0;
  // 경로·쿼리 안의 주소(?url=https://…, /web/https://…)는 바깥 주소의 일부다. 쉼표 등으로 이어 적은 주소는 나눈다.
  for (const match of text.matchAll(
    /https?:\/\/(?:(?:(?<=[^/][=/])|(?!https?:\/\/))[^\s<>"'`\\\p{Cc}])+/giu,
  )) {
    const start = match.index;
    if (start > 0 && /[\w/@]/u.test(text[start - 1])) continue;
    if (text[start - 1] === ':') {
      let prefixStart = start - 2;
      while (prefixStart >= 0 && /[a-z\d+.-]/iu.test(text[prefixStart])) prefixStart--;
      if (/^[a-z][a-z\d+.-]*:$/iu.test(text.slice(prefixStart + 1, start))) continue;
    }
    const candidate = trimUrlEnd(trimKoreanSuffix(match[0]));
    try {
      const url = new URL(candidate);
      if (!url.hostname || !['http:', 'https:'].includes(url.protocol)) continue;
    } catch {
      continue;
    }
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push({ text: candidate, href: candidate });
    cursor = start + candidate.length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}
