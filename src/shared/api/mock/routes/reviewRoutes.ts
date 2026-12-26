/**
 * 수료자 후기 API. 경로·응답 키(snake_case)·오류 코드는 백엔드 ReviewController·ReviewAdminController와 ReviewService를 따른다.
 * 공개 조회는 track·term으로 거르고(둘 다 선택, 페이지 나누기 없음) 기수 내림차순으로 준다.
 * 백엔드는 같은 이름·기수 중복과 글자 수를 검사하지 않는다(중복 경고는 화면이 한다).
 */
import { positiveIntOf } from '@/shared/lib/inputFormat';
import {
  deleteReviewRow,
  findReview,
  insertReview,
  listReviews,
  updateReviewRow,
} from '@/entities/review/api/reviewRepository';
import type { Review } from '@/entities/review/model/types';
import { TRACKS, type Track } from '@/entities/track/model/track';

import { ApiError, type MockRequest, type MockRoute, type RouteAudit } from '../router';
import { readBody, type Body } from '../validate';
import { requireAny } from './adminAccountRoutes';

const PUBLIC_BASE = '/api/v1/reviews';
const ADMIN_BASE = '/api/v1/admin/reviews';

// 오류 코드와 문구는 백엔드 ErrorCode·요청 검증 문구와 같다.
const invalidInput = (message = '입력값이 올바르지 않습니다.') =>
  new ApiError(400, 'INVALID_INPUT_VALUE', message);
const invalidParameter = () =>
  new ApiError(400, 'INVALID_PARAMETER_TYPE', '파라미터 타입이 올바르지 않습니다.');
const invalidTrack = () =>
  new ApiError(400, 'INVALID_TRACK_SELECTION', '지원 부문을 올바르게 선택해주세요.');
const notFound = () => new ApiError(404, 'REVIEW_NOT_FOUND', '해당 후기를 찾을 수 없습니다.');

/** 백엔드 Track enum 값(ALL 포함)을 읽는다. ALL은 validateNotAll에 걸린다. */
function trackOf(value: unknown, onUnknown: () => ApiError): Track {
  if (value === 'ALL') throw invalidTrack();
  const track = TRACKS.find((item) => item === value);
  if (!track) throw onUnknown();
  return track;
}

/** @Positive 정수. */
function termOf(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1) {
    throw invalidInput('기수는 양의 정수여야 합니다.');
  }
  return value as number;
}

/** @NotBlank 문자열. 백엔드는 앞뒤 공백을 지우지 않고 그대로 저장한다. */
function textOf(body: Body, key: 'name' | 'content', message: string): string {
  const value = body[key];
  if (typeof value !== 'string' || !value.trim()) throw invalidInput(message);
  return value;
}

/** PATCH의 문자열 항목. 없거나 null이면 그대로 두고, 문자열이 아니면 백엔드처럼 본문을 읽지 못해 400이다. */
function optionalTextOf(body: Body, key: 'name' | 'content'): string | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw invalidInput();
  return value;
}

function imageUrlOf(body: Body): string | null {
  const value = body.image_url;
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidInput();
  return value;
}

function termParam(query: URLSearchParams): number | undefined {
  const text = query.get('term');
  if (text === null || text === '') return undefined;
  const value = Number(text);
  if (!Number.isInteger(value)) throw invalidParameter();
  return value;
}

function requireReview(db: MockRequest['db'], value: string | undefined): Review {
  const id = positiveIntOf(value);
  if (id === null) throw invalidParameter();
  const found = findReview(db, id);
  if (!found) throw notFound();
  return found;
}

const ok = <T>(data: T) => ({ status: 200, data });
const idParam = ({ params }: MockRequest): string[] => (params.id ? [params.id] : []);
const contentAudit = (
  action: RouteAudit['action'],
  targets: RouteAudit['targets'],
): RouteAudit => ({ action, targetType: 'CONTENT', targets });

export const reviewRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: PUBLIC_BASE,
    summary: '수료자 후기 목록(기수 내림차순). track·term으로 거른다. track=ALL이면 400',
    handler: ({ db, query }) => {
      const text = query.get('track');
      return ok(
        listReviews(db, {
          track: text ? trackOf(text, invalidParameter) : undefined,
          term: termParam(query),
        }),
      );
    },
  },
  {
    method: 'POST',
    pattern: ADMIN_BASE,
    summary: '수료자 후기 등록. name·track·term·content 필수, image_url 선택',
    // 감사 기록은 처리 전(result undefined)에도 부르므로 그때는 빈 값이다.
    audit: contentAudit('CONTENT_CREATE', (_request, result) => {
      const id = (result as { data?: Review } | undefined)?.data?.id;
      return id === undefined ? [] : [String(id)];
    }),
    handler: ({ db, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      const data = readBody(body);
      const name = textOf(data, 'name', '이름은 필수입니다.');
      if (data.track === undefined || data.track === null) throw invalidInput('부문은 필수입니다.');
      const track = trackOf(data.track, () => invalidInput());
      if (data.term === undefined || data.term === null) throw invalidInput('기수는 필수입니다.');
      const term = termOf(data.term);
      const content = textOf(data, 'content', '내용은 필수입니다.');
      return {
        status: 201,
        data: insertReview(db, { name, track, term, content, image_url: imageUrlOf(data) }),
      };
    },
  },
  {
    method: 'PATCH',
    pattern: `${ADMIN_BASE}/:id`,
    summary: '수료자 후기 부분 수정(보낸 항목만). 없으면 404',
    audit: contentAudit('CONTENT_UPDATE', idParam),
    handler: ({ db, params, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      const current = requireReview(db, params.id);
      const data = readBody(body);
      // 백엔드는 null인 항목을 바꾸지 않는다. 빈 글자는 검증하지 않고 그대로 저장한다.
      const name = optionalTextOf(data, 'name');
      const content = optionalTextOf(data, 'content');
      const imageUrl = imageUrlOf(data);
      const next: Review = {
        ...current,
        ...(name !== undefined && { name }),
        ...(data.track != null && { track: trackOf(data.track, () => invalidInput()) }),
        ...(data.term != null && { term: termOf(data.term) }),
        ...(content !== undefined && { content }),
        ...(imageUrl !== null && { image_url: imageUrl }),
      };
      updateReviewRow(db, next);
      return ok(next);
    },
  },
  {
    method: 'DELETE',
    pattern: `${ADMIN_BASE}/:id`,
    summary: '수료자 후기 삭제. 없으면 404',
    audit: contentAudit('CONTENT_DELETE', idParam),
    handler: ({ db, params }) => {
      requireAny(db, 'CONTENT_WRITE');
      deleteReviewRow(db, requireReview(db, params.id).id);
      return ok(null);
    },
  },
];
