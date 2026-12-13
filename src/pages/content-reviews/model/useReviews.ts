/**
 * 수료자 후기 화면 데이터. 목록을 공개 조회 API로 읽고, 등록·수정·삭제가 끝나면 다시 읽는다(R7-6).
 * 확인창·알림 같은 화면 흐름은 화면 컴포넌트가 맡는다.
 */
import {
  createReview,
  deleteReview,
  fetchReviews,
  updateReview,
} from '@/entities/review/api/reviewApi';
import type { ReviewCreateRequest } from '@/entities/review/model/dto';
import type { Review } from '@/entities/review/model/types';
import { useLoaded } from '@/shared/lib/useLoaded';

import { findSameReview } from './reviewForm';

export interface ReviewsState {
  /** 읽기 전이거나 읽지 못했으면 빈 배열이다. */
  reviews: Review[];
  error: Error | null;
  isLoading: boolean;
  reload: () => void;
  /** 화면 목록은 읽기에 실패했거나 오래됐을 수 있어, 등록 직전에 목록을 다시 읽어 같은 이름·기수 후기를 찾는다. */
  findDuplicate: (name: string, term: number) => Promise<Review | undefined>;
  create: (request: ReviewCreateRequest) => Promise<void>;
  update: (id: number, request: ReviewCreateRequest) => Promise<void>;
  remove: (id: number) => Promise<void>;
}

const loadReviews = (): Promise<Review[]> => fetchReviews();

export function useReviews(): ReviewsState {
  const loaded = useLoaded('reviews', loadReviews);

  // 쓰기가 끝나면 목록을 다시 읽는다. 다시 읽기 실패는 error로만 보여 쓰기 실패로 알리지 않는다(R7-7).
  const thenReload = async (write: Promise<unknown>): Promise<void> => {
    await write;
    loaded.reload();
  };

  return {
    // 읽기에 실패했으면 이전 목록을 두지 않는다(실패 안내와 목록을 함께 보이지 않음).
    reviews: loaded.error ? [] : (loaded.data ?? []),
    error: loaded.error,
    isLoading: loaded.isLoading,
    reload: loaded.reload,
    findDuplicate: async (name, term) => findSameReview(await fetchReviews(), name, term),
    create: (request) => thenReload(createReview(request)),
    update: (id, request) => thenReload(updateReview(id, request)),
    remove: (id) => thenReload(deleteReview(id)),
  };
}
