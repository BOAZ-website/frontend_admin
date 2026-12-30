/**
 * FAQ API 호출. 경로는 백엔드 FaqController(공개 조회)·FaqAdminController(등록·수정·삭제)와 같고,
 * 응답의 { status, data }를 벗긴다. 관리자용 목록 조회 API가 없어 공개 조회를 쓴다.
 */
import { api, withQuery } from '@/shared/api/client';
import type { ApiEnvelope } from '@/shared/api/responseData';

import {
  FAQ_CATEGORIES,
  type Faq,
  type FaqCategory,
  type FaqCreateRequest,
  type FaqUpdateRequest,
} from '../model/types';

const PUBLIC_BASE = '/api/v1/archiving/faqs';
const ADMIN_BASE = '/api/v1/admin/faqs';

/** 카테고리 하나의 FAQ(order_num 순). 백엔드는 category가 필수다. */
async function fetchFaqs(category: FaqCategory): Promise<Faq[]> {
  const { data } = await api.get<ApiEnvelope<Faq[]>>(withQuery(PUBLIC_BASE, { category }));
  return data;
}

/** 모든 카테고리의 FAQ. 백엔드에 전체 조회가 없어 카테고리마다 읽어 합친다. */
export async function fetchAllFaqs(): Promise<Faq[]> {
  return (await Promise.all(FAQ_CATEGORIES.map(fetchFaqs))).flat();
}

export async function createFaq(request: FaqCreateRequest): Promise<Faq> {
  const { data } = await api.post<ApiEnvelope<Faq>>(ADMIN_BASE, request);
  return data;
}

export async function updateFaq(id: number, request: FaqUpdateRequest): Promise<Faq> {
  const { data } = await api.patch<ApiEnvelope<Faq>>(`${ADMIN_BASE}/${id}`, request);
  return data;
}

export async function deleteFaq(id: number): Promise<void> {
  await api.delete(`${ADMIN_BASE}/${id}`);
}
