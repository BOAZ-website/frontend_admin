/**
 * 커리큘럼 API의 요청·응답 모양. 키 이름은 백엔드(snake_case) 그대로다.
 * 백엔드 `domain/curriculum/dto`가 기준이다. 부문마다 커리큘럼은 하나이고, 주차 목록은 통째로 저장한다.
 */
import type { components } from '@/shared/api/schema';

/** 커리큘럼 부문. 백엔드 Track에서 ALL을 뺀 값이다(ALL은 400 INVALID_TRACK_SELECTION). */
export const CURRICULUM_TRACKS = ['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const;
export type CurriculumTrack = (typeof CURRICULUM_TRACKS)[number];

/**
 * 백엔드 CurriculumStepRequest·CurriculumStepResponse. title·desc는 빈 글자를 받지 않는다.
 * 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 */
export type CurriculumStep = Required<
  Pick<components['schemas']['CurriculumStepResponse'], 'step' | 'title' | 'desc'>
>;

/** 백엔드 CurriculumResponse. 주차는 step 순으로 온다. */
export interface Curriculum extends Required<
  Pick<components['schemas']['CurriculumResponse'], 'id' | 'track'>
> {
  curriculum_steps: CurriculumStep[];
}
