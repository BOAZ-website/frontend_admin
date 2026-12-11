/**
 * 행사 출결 명단의 부문 읽기. 행사 참가자 자료에는 부문 코드 칸이 없어서
 * 부문 열 답변과 소속 글에서 부문을 찾는다.
 */
import { MEMBER_TRACK_LABEL } from '@/entities/event/model/memberIdentity';
import type { AttendeeRecord } from '@/entities/event/model/types';
import { getTrackLabel, toTrackCode } from '@/entities/track/model/track';

/** 부문 답변에 낱말로 적힌 AI. 'KAIST'처럼 낱말 속 ai는 부문으로 보지 않는다. */
export const AI_WORD = /(^|[^a-z])ai([^a-z]|$)/i;

/** 소속 글에서 기수 바로 뒤에 적힌 AI(예: '28기 AI'). 'LG AI연구원' 같은 회사 이름은 부문으로 보지 않는다. */
const COHORT_AI = /\d+\s*기\s*ai([^a-z]|$)/i;

/** 부문 필터가 찾는 낱말. 엔지니어링은 '개발'로 적은 답변도 받는다. */
const TRACK_WORDS = ['분석', '시각', '엔지', '개발'];

/** 부문 열인지(부문·트랙·분야). 참가자 추가 창에서 부문은 드롭다운으로 고른다. */
export function isTrackLabel(label: string): boolean {
  return ['부문', '트랙', '분야'].some((word) => label.includes(word));
}

/** 소속 같은 글에 적힌 부문. 한글 부문 이름을 먼저 찾고, 없으면 기수 뒤의 AI를 본다. 없으면 빈 값. */
export function trackWordIn(text: string): string {
  const named = ['분석', '엔지니어링', '시각화'].find((track) => text.includes(track));
  if (named) return named;
  return COHORT_AI.test(text) ? 'AI' : '';
}

/** 부문 열에 보일 값. 부문 코드(대소문자 무관)는 그 기수의 부문 이름으로 바꾸고, 다른 값은 그대로 둔다. */
export function trackFieldText(value: string, term: number | null | undefined): string {
  const code = toTrackCode(value.trim().toUpperCase());
  return code ? getTrackLabel(code, term) : value;
}

/**
 * 명단의 부문 답변. 회원 부문 답변을 먼저 보고, 없으면 부문·트랙·분야 열의 답변을 본다.
 * '관심 분야: 머신러닝'처럼 부문으로 읽히지 않는 답변은 건너뛴다. 찾지 못하면 빈 값이고, 그때는 소속 글로 거른다.
 */
export function trackAnswerOf(att: AttendeeRecord): string {
  const answers = att.customAnswers ?? {};
  const candidates = [
    answers[MEMBER_TRACK_LABEL],
    ...Object.entries(answers)
      .filter(([label]) => isTrackLabel(label))
      .map(([, value]) => value),
  ];
  for (const value of candidates) {
    if (!value) continue;
    const text = trackFieldText(value, att.term);
    if (TRACK_WORDS.some((word) => text.includes(word)) || AI_WORD.test(text)) return text;
  }
  return '';
}
