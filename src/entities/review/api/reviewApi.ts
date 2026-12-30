/**
 * 수료자 후기 API 호출. 경로는 백엔드 ReviewController(공개 조회)·ReviewAdminController(등록·수정·삭제)와 같고,
 * 응답의 { status, data }를 벗긴다. 관리자용 목록 조회 API가 없어 공개 조회를 쓴다.
 */
import { api, withQuery } from '@/shared/api/client';
import type { ApiEnvelope } from '@/shared/api/responseData';

import type { ReviewCreateRequest, ReviewListQuery, ReviewUpdateRequest } from '../model/dto';
import type { Review } from '../model/types';

const PUBLIC_BASE = '/api/v1/reviews';
const ADMIN_BASE = '/api/v1/admin/reviews';

export async function fetchReviews(query: ReviewListQuery = {}): Promise<Review[]> {
  const { data } = await api.get<ApiEnvelope<Review[]>>(withQuery(PUBLIC_BASE, { ...query }));
  return data;
}

export async function createReview(request: ReviewCreateRequest): Promise<Review> {
  const { data } = await api.post<ApiEnvelope<Review>>(ADMIN_BASE, request);
  return data;
}

export async function updateReview(id: number, request: ReviewUpdateRequest): Promise<Review> {
  const { data } = await api.patch<ApiEnvelope<Review>>(`${ADMIN_BASE}/${id}`, request);
  return data;
}

export async function deleteReview(id: number): Promise<void> {
  await api.delete(`${ADMIN_BASE}/${id}`);
}
