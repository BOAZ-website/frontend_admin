import type { Review } from '@/entities/review/model/types';
import { getTrackLabel } from '@/entities/track/model/track';

// 공식 사이트 후기 카드는 높이가 208px로 고정이고 넘친 글을 자르지 않는다.
// 가장 넓은 화면(본문 폭 약 398px)에서 띄어쓰기가 있는 보통 문장이 카드 안 6줄(약 211자)에 들어가는 길이.
export const CONTENT_MAX = 200;

/**
 * 후기 내용 입력칸의 다음 값. 200자까지는 넘친 뒤를 자르고, 이미 200자를 넘게 저장된 글은
 * 자르지 않고 글자를 줄이는 입력만 받는다(한 글자만 고쳐도 뒤가 잘려 저장되지 않도록).
 */
export function nextContent(previous: string, input: string): string {
  if (previous.length <= CONTENT_MAX) return input.slice(0, CONTENT_MAX);
  return input.length <= previous.length ? input : previous;
}

/** 이름(앞뒤 공백 제외)과 기수가 같은 후기. 등록 전 중복 경고에 쓴다. */
export const findSameReview = (reviews: readonly Review[], name: string, term: number) =>
  reviews.find((review) => review.name.trim() === name.trim() && review.term === term);

/** 확인창에 넣는 후기 원문. 예: "김민지 · 20기 분석\n후기 전문" */
export const reviewText = (review: Review) =>
  `${review.name} · ${review.term}기 ${getTrackLabel(review.track, review.term)}\n${review.content}`;
