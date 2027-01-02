/**
 * 커리큘럼 API 호출. 경로는 백엔드 CurriculumController(조회)·CurriculumAdminController(등록·수정·삭제)와 같고,
 * 응답의 { status, data }를 벗긴다. 수정은 이전 주차 목록을 남기지 않고 덮어쓴다.
 */
import { api, withQuery } from '@/shared/api/client';
import { responseData } from '@/shared/api/responseData';
import type { components } from '@/shared/api/schema';

import type { Curriculum, CurriculumStep, CurriculumTrack } from '../model/types';

const PUBLIC_BASE = '/api/v1/curriculums';
const ADMIN_BASE = '/api/v1/admin/curriculums';

/** 부문의 커리큘럼. 아직 없으면 null이다. */
export async function fetchCurriculum(track: CurriculumTrack): Promise<Curriculum | null> {
  const data = responseData<Curriculum[]>(await api.get(withQuery(PUBLIC_BASE, { track })));
  return data[0] ?? null;
}

/**
 * 부문의 주차 목록 전체를 저장하고 저장된 커리큘럼을 돌려준다. 커리큘럼이 없으면 등록(POST), 있으면 덮어쓴다(PUT).
 * 주차는 1개 이상이어야 한다. 같은 부문을 두 번 등록하면 409 DUPLICATE_TRACK이다.
 */
export async function saveCurriculumSteps(
  track: CurriculumTrack,
  current: Curriculum | null,
  steps: CurriculumStep[],
): Promise<Curriculum> {
  const response = current
    ? await api.put(`${ADMIN_BASE}/${current.id}`, {
        curriculum_steps: steps,
      } satisfies components['schemas']['CurriculumUpdateRequest'])
    : await api.post(ADMIN_BASE, {
        track,
        curriculum_steps: steps,
      } satisfies components['schemas']['CurriculumCreateRequest']);
  return responseData(response, 'write');
}

/** 부문 커리큘럼 전체를 지운다. 마지막 주차를 지울 때 쓴다(주차 0개로는 덮어쓸 수 없다). */
export async function deleteCurriculum(id: number): Promise<void> {
  await api.delete(`${ADMIN_BASE}/${id}`);
}
