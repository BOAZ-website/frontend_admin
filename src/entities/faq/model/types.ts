/**
 * FAQ API의 요청·응답 모양. 키 이름은 백엔드(snake_case) 그대로다. 백엔드 `domain/faq/dto`가 기준이다.
 */
import type { components } from '@/shared/api/schema';

export const FAQ_CATEGORIES = ['RECRUITMENT', 'ACTIVITY', 'ETC'] as const;
export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

/**
 * 백엔드 FaqResponse. 공개 조회는 카테고리 하나를 order_num 순으로 준다.
 * 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 */
export type Faq = Required<
  Pick<
    components['schemas']['FaqResponse'],
    'id' | 'question' | 'answer' | 'category' | 'order_num'
  >
>;

/** 백엔드 FaqCreateRequest. order_num은 카테고리 안에서 겹치면 409 DUPLICATE_ORDER_NUM이다. */
export type FaqCreateRequest = components['schemas']['FaqCreateRequest'];

/** 백엔드 FaqUpdateRequest. 보낸 항목만 바꾼다(PATCH). */
export type FaqUpdateRequest = components['schemas']['FaqUpdateRequest'];
