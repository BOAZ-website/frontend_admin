/**
 * 커리큘럼 API. 경로·응답 키(snake_case)·오류 코드는 백엔드 CurriculumController·CurriculumAdminController와
 * CurriculumService를 따른다. 부문마다 하나이고, 수정은 주차 목록 전체를 덮어쓴다(이전 목록은 남지 않는다).
 */
import { positiveIntOf } from '@/shared/lib/inputFormat';
import {
  deleteCurriculum,
  findCurriculum,
  insertCurriculum,
  listCurriculums,
  updateCurriculumSteps,
} from '@/entities/curriculum/api/curriculumRepository';
import {
  CURRICULUM_TRACKS,
  type Curriculum,
  type CurriculumStep,
  type CurriculumTrack,
} from '@/entities/curriculum/model/types';

import { ApiError, type MockRequest, type MockRoute, type RouteAudit } from '../router';
import { readBody, type Body } from '../validate';
import { requireAny } from './adminAccountRoutes';

const PUBLIC_BASE = '/api/v1/curriculums';
const ADMIN_BASE = '/api/v1/admin/curriculums';

// 오류 코드와 문구는 백엔드 ErrorCode·요청 검증 문구와 같다.
const invalidInput = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);
const invalidParameter = () =>
  new ApiError(400, 'INVALID_PARAMETER_TYPE', '파라미터 타입이 올바르지 않습니다.');
const allTrack = () =>
  new ApiError(400, 'INVALID_TRACK_SELECTION', '지원 부문을 올바르게 선택해주세요.');
const notFound = () =>
  new ApiError(404, 'CURRICULUM_NOT_FOUND', '해당 커리큘럼을 찾을 수 없습니다.');
const duplicateTrack = () => new ApiError(409, 'DUPLICATE_TRACK', '이미 존재하는 트랙입니다.');

/** 백엔드 Track 값이면 받는다. ALL은 Track에 있지만 커리큘럼에서는 거절한다(validateNotAll). */
function trackOf(value: unknown, onUnknown: () => ApiError): CurriculumTrack {
  if (value === 'ALL') throw allTrack();
  const track = CURRICULUM_TRACKS.find((item) => item === value);
  if (!track) throw onUnknown();
  return track;
}

/** curriculum_steps 검증(1개 이상, step은 1 이상, title·desc 필수). 서버처럼 step 순으로 정렬해 돌려준다. */
function stepsOf(body: Body): CurriculumStep[] {
  const value = body.curriculum_steps;
  if (!Array.isArray(value)) throw invalidInput('커리큘럼 단계 목록은 필수입니다.');
  if (value.length === 0) throw invalidInput('커리큘럼 단계는 1개 이상이어야 합니다.');
  const steps = value.map((raw: unknown): CurriculumStep => {
    const item = readBody(raw);
    if (!Number.isInteger(item.step)) throw invalidInput('단계 번호는 필수입니다.');
    if ((item.step as number) < 1) throw invalidInput('단계 번호는 양의 정수여야 합니다.');
    if (typeof item.title !== 'string' || !item.title.trim()) {
      throw invalidInput('단계 제목은 필수입니다.');
    }
    if (typeof item.desc !== 'string' || !item.desc.trim()) {
      throw invalidInput('단계 설명은 필수입니다.');
    }
    return { step: item.step as number, title: item.title, desc: item.desc };
  });
  return steps.sort((a, b) => a.step - b.step);
}

function requireCurriculum(db: MockRequest['db'], value: string | undefined): Curriculum {
  const id = positiveIntOf(value);
  if (id === null) throw invalidParameter();
  const found = findCurriculum(db, id);
  if (!found) throw notFound();
  return found;
}

const ok = <T>(data: T) => ({ status: 200, data });
const idParam = ({ params }: MockRequest): string[] => (params.id ? [params.id] : []);
const contentAudit = (
  action: RouteAudit['action'],
  targets: RouteAudit['targets'],
): RouteAudit => ({ action, targetType: 'CONTENT', targets });

export const curriculumRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: PUBLIC_BASE,
    summary: '커리큘럼 목록. track을 주면 그 부문만(없으면 빈 목록), ALL은 400',
    handler: ({ db, query }) => {
      const text = query.get('track');
      return ok(listCurriculums(db, text ? trackOf(text, invalidParameter) : undefined));
    },
  },
  {
    method: 'POST',
    pattern: ADMIN_BASE,
    summary: '커리큘럼 등록(부문 + 주차 전체). 같은 부문이 있으면 409 DUPLICATE_TRACK',
    // 감사 기록은 처리 전(result undefined)에도 부르므로 그때는 빈 값이다.
    audit: contentAudit('CONTENT_CREATE', (_request, result) => {
      const id = (result as { data?: Curriculum } | undefined)?.data?.id;
      return id === undefined ? [] : [String(id)];
    }),
    handler: ({ db, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      const data = readBody(body);
      if (data.track === undefined || data.track === null) {
        throw invalidInput('부문은 필수입니다.');
      }
      const track = trackOf(data.track, () => invalidInput('입력값이 올바르지 않습니다.'));
      const steps = stepsOf(data);
      if (listCurriculums(db, track).length > 0) throw duplicateTrack();
      return { status: 201, data: insertCurriculum(db, track, steps) };
    },
  },
  {
    method: 'PUT',
    pattern: `${ADMIN_BASE}/:id`,
    summary: '커리큘럼 주차 전체 덮어쓰기. 없으면 404',
    audit: contentAudit('CONTENT_UPDATE', idParam),
    handler: ({ db, params, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      const current = requireCurriculum(db, params.id);
      const steps = stepsOf(readBody(body));
      updateCurriculumSteps(db, current.id, steps);
      return ok({ ...current, curriculum_steps: steps });
    },
  },
  {
    method: 'DELETE',
    pattern: `${ADMIN_BASE}/:id`,
    summary: '커리큘럼(부문 전체) 삭제. 없으면 404',
    audit: contentAudit('CONTENT_DELETE', idParam),
    handler: ({ db, params }) => {
      requireAny(db, 'CONTENT_WRITE');
      deleteCurriculum(db, requireCurriculum(db, params.id).id);
      return ok(null);
    },
  },
];
