/**
 * 수료자 후기의 업무 타입. 키 이름은 백엔드 ReviewResponse(snake_case) 그대로다.
 */
import type { Track } from '@/entities/track/model/track';

/** 백엔드 ReviewResponse. 공개 조회는 기수 내림차순으로 준다. */
export interface Review {
  id: number;
  name: string;
  track: Track;
  term: number;
  content: string;
  image_url: string | null;
}
