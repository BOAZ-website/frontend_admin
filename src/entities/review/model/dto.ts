/**
 * 수료자 후기 API의 요청 본문과 조회 조건. 백엔드 `domain/review/dto/request`와 ReviewController가 기준이다.
 */
import type { Track } from '@/entities/track/model/track';
import type { components } from '@/shared/api/schema';

/** 백엔드 ReviewCreateRequest. image_url만 선택이다. */
export type ReviewCreateRequest = components['schemas']['ReviewCreateRequest'];

/** 백엔드 ReviewUpdateRequest. 보낸 항목만 바꾼다(PATCH). */
export type ReviewUpdateRequest = components['schemas']['ReviewUpdateRequest'];

/** 공개 조회 필터. 둘 다 선택이고 페이지 나누기는 없다. */
export interface ReviewListQuery {
  track?: Track;
  term?: number;
}
