import type { Review } from '@/entities/review/model/types';
import { getTrackLabel } from '@/entities/track/model/track';

// 공식 사이트 후기 카드는 높이가 208px로 고정이고 넘친 글을 자르지 않는다.
// 가장 넓은 화면(본문 폭 약 398px)에서 띄어쓰기가 있는 보통 문장이 카드 안 6줄(약 211자)에 들어가는 길이.
export const CONTENT_MAX = 200;

/** 이름(앞뒤 공백 제외)과 기수가 같은 후기. 등록 전 중복 경고에 쓴다. */
export const findSameReview = (reviews: readonly Review[], name: string, term: number) =>
  reviews.find((review) => review.name.trim() === name.trim() && review.term === term);

/** 확인창에 넣는 후기 원문. 예: "김민지 · 20기 분석\n후기 전문" */
export const reviewText = (review: Review) =>
  `${review.name} · ${review.term}기 ${getTrackLabel(review.track, review.term)}\n${review.content}`;
