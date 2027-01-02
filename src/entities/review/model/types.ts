/**
 * 수료자 후기의 업무 타입. 키 이름은 백엔드 ReviewResponse(snake_case) 그대로다.
 */
import type { components } from '@/shared/api/schema';

type ReviewSchema = components['schemas']['ReviewResponse'];

/**
 * 백엔드 ReviewResponse. 공개 조회는 기수 내림차순으로 준다.
 * 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 */
export interface Review extends Required<
  Pick<ReviewSchema, 'id' | 'name' | 'track' | 'term' | 'content'>
> {
  image_url: NonNullable<ReviewSchema['image_url']> | null;
}
