/**
 * FAQ API의 요청·응답 모양. 키 이름은 백엔드(snake_case) 그대로다. 백엔드 `domain/faq/dto`가 기준이다.
 */

export const FAQ_CATEGORIES = ['RECRUITMENT', 'ACTIVITY', 'ETC'] as const;
export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

/** 백엔드 FaqResponse. 공개 조회는 카테고리 하나를 order_num 순으로 준다. */
export interface Faq {
  id: number;
  question: string;
  answer: string;
  category: FaqCategory;
  order_num: number;
}

/** 백엔드 FaqCreateRequest. 모두 필수이고, order_num은 카테고리 안에서 겹치면 409 DUPLICATE_ORDER_NUM이다. */
export type FaqCreateRequest = Omit<Faq, 'id'>;

/** 백엔드 FaqUpdateRequest. 보낸 항목만 바꾼다(PATCH). */
export type FaqUpdateRequest = Partial<FaqCreateRequest>;
