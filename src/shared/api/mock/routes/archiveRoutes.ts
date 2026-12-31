/**
 * 아카이빙(프로젝트·기술블로그·활동사진) API.
 * 경로·응답 키(snake_case)·오류 코드는 백엔드 ArchiveController·ArchiveAdminController와 ArchiveAdminService를 따른다.
 *   · 응답은 백엔드 ApiResponse처럼 { status, data }로 감싼다.
 *   · 등록·수정은 multipart(data JSON 파트 + image 파일 파트)다. 임시 API는 mockTransport가 바꾼
 *     { data: 값, image: { name, type, size, dataUrl } }을 받고, 이미지는 data URL로 저장한다.
 *   · 활동 반기(half)는 백엔드에서도 이미지 저장 위치에만 쓰이고 응답에 없다. 화면은 이미지 주소에서 읽으므로,
 *     활동사진의 data URL 뒤에 백엔드 저장 경로 모양의 조각(#/activities/{기수}기/{반기}/)을 붙인다.
 */
import { positiveIntOf } from '@/shared/lib/inputFormat';
import {
  CATEGORY_OF,
  deleteArchive,
  findArchive,
  insertArchive,
  listArchives,
  listArchiveTerms,
  updateArchive,
  type ArchiveValues,
} from '@/entities/archive/api/archiveRepository';
import {
  ARCHIVE_HALF_PATTERN,
  ARCHIVE_IMAGE_MAX_BYTES,
  ARCHIVE_LINK_PATTERN,
  halfOfImageUrl,
  isArchiveImageName,
} from '@/entities/archive/model/rules';
import {
  ARCHIVE_CATEGORIES,
  ARCHIVE_TRACKS,
  type ArchiveCategory,
  type ArchivePage,
  type ArchiveTermsResponse,
  type ArchiveTrack,
} from '@/entities/archive/model/types';
import { queryAll } from '@/shared/db/createDatabase';
import { isoDateOf, isValidIsoDate } from '@/shared/lib/date';

import { ApiError, type MockRequest, type MockRoute, type RouteAudit } from '../router';
import { readBody, type Body } from '../validate';
import { requireAny } from './adminAccountRoutes';

const PUBLIC_BASE = '/api/v1/archiving';
const ADMIN_BASE = '/api/v1/admin/archiving';
/** 백엔드 ArchiveService.MAX_PAGE_SIZE·기본 쪽 크기. */
const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 6;

const ok = <T>(data: T) => ({ status: 200, data });
const created = () => ({ status: 201, data: null });

// 오류 코드와 문구는 백엔드 ErrorCode와 같다.
const invalidInput = (message = '입력값이 올바르지 않습니다.') =>
  new ApiError(400, 'INVALID_INPUT_VALUE', message);
const invalidParameter = () =>
  new ApiError(400, 'INVALID_PARAMETER_TYPE', '파라미터 타입이 올바르지 않습니다.');
const missingParameter = () =>
  new ApiError(400, 'MISSING_PARAMETER', '요청 파라미터가 누락되었습니다.');
const archiveNotFound = () =>
  new ApiError(404, 'ARCHIVE_NOT_FOUND', '해당 아카이브를 찾을 수 없습니다.');

// ── 목록 조회 ──────────────────────────────────────────

function intParam(query: URLSearchParams, key: string, fallback?: number): number | undefined {
  const text = query.get(key);
  if (text === null || text === '') return fallback;
  const value = Number(text);
  if (!Number.isInteger(value)) throw invalidParameter();
  return value;
}

function trackParam(query: URLSearchParams): ArchiveTrack {
  const text = query.get('track') || 'ALL';
  const track = ARCHIVE_TRACKS.find((value) => value === text);
  if (!track) throw invalidParameter();
  return track;
}

/** 프로젝트는 track·term, 기술블로그는 track, 활동사진은 term만 받는다(백엔드 ArchiveController). */
function listOf(
  db: MockRequest['db'],
  category: ArchiveCategory,
  query: URLSearchParams,
): ArchivePage {
  const page = intParam(query, 'page', 1) ?? 1;
  const size = intParam(query, 'size', DEFAULT_PAGE_SIZE) ?? DEFAULT_PAGE_SIZE;
  if (page < 1 || size < 1 || size > MAX_PAGE_SIZE) {
    throw new ApiError(400, 'INVALID_PAGINATION', '페이지 값이 올바르지 않습니다.');
  }
  const term = category === 'blogs' ? undefined : intParam(query, 'term');
  if (term !== undefined && term < 0) throw invalidParameter();
  return listArchives(db, category, {
    track: category === 'activities' ? undefined : trackParam(query),
    term,
    keyword: query.get('keyword')?.trim() || undefined,
    page,
    size,
  });
}

// ── 등록·수정 값 읽기 ──────────────────────────────────

interface ImagePart {
  name: string;
  size: number;
  dataUrl: string;
}

function imageOf(value: unknown): ImagePart | undefined {
  if (value === undefined || value === null) return undefined;
  const part = readBody(value);
  const { name, size, dataUrl } = part;
  if (typeof name !== 'string' || typeof size !== 'number' || typeof dataUrl !== 'string') {
    throw invalidInput();
  }
  if (size === 0 || !isArchiveImageName(name)) {
    throw new ApiError(
      400,
      'INVALID_FILE_TYPE',
      '허용되지 않는 이미지 파일 형식입니다. (jpg, jpeg, png, webp)',
    );
  }
  if (size > ARCHIVE_IMAGE_MAX_BYTES) {
    throw new ApiError(400, 'FILE_SIZE_EXCEEDED', '이미지 파일 크기는 5MB를 초과할 수 없습니다.');
  }
  return { name, size, dataUrl };
}

/** links는 { 키: 주소 } JSON 문자열이다. JSON 객체가 아니면 INVALID_INPUT_VALUE, 주소가 틀리면 INVALID_URL_FORMAT. */
function linksOf(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw invalidInput('links를 입력해주세요.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw invalidInput();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw invalidInput();
  if (
    Object.values(parsed).some((url) => typeof url !== 'string' || !ARCHIVE_LINK_PATTERN.test(url))
  ) {
    throw new ApiError(400, 'INVALID_URL_FORMAT', '링크 URL 형식이 올바르지 않습니다.');
  }
  return value;
}

function trackOf(value: unknown, category: ArchiveCategory): ArchiveTrack {
  const track = ARCHIVE_TRACKS.find((item) => item === value);
  if (!track) throw invalidInput();
  if (track === 'ALL' && category !== 'activities') {
    throw new ApiError(400, 'INVALID_TRACK_SELECTION', '지원 부문을 올바르게 선택해주세요.');
  }
  return track;
}

function termOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw invalidInput();
  return value;
}

function titleOf(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw invalidInput('title을 입력해주세요.');
  return value;
}

function teamNameOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidInput();
  return value;
}

/** 날짜는 'YYYY-MM-DD'이고 오늘보다 늦으면 안 된다. 미래 날짜의 오류 코드는 등록과 수정이 다르다. */
function contentDateOf(value: unknown, futureCode = 'FUTURE_DATE_NOT_ALLOWED'): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !isValidIsoDate(value)) throw invalidInput();
  if (value > isoDateOf(new Date())) {
    throw new ApiError(400, futureCode, '미래 날짜는 입력할 수 없습니다.');
  }
  return value;
}

function checkHalf(value: unknown): void {
  if (value === undefined || value === null) return;
  if (typeof value !== 'string' || !ARCHIVE_HALF_PATTERN.test(value)) {
    throw invalidInput('half 형식이 올바르지 않습니다. (예: 26-1)');
  }
}

const HALF_FRAGMENT = /#\/activities\/\d+기\/\d{2}-[12]\/$/;

/** data URL 뒤의 조각은 이미지를 그릴 때 무시된다. 반기가 없으면 붙이지 않는다. */
function activityImageUrl(url: string, term: number, half: unknown): string {
  const base = url.replace(HALF_FRAGMENT, '');
  return half ? `${base}#/activities/${term}기/${half}/` : base;
}

function createValues(category: ArchiveCategory, body: Body): ArchiveValues {
  if (body.data === undefined) throw missingParameter();
  const data = readBody(body.data);
  const image = imageOf(body.image);
  if (!image) throw missingParameter();
  if (data.term === undefined || data.term === null) throw invalidInput('term을 입력해주세요.');
  if (data.content_date === undefined || data.content_date === null) {
    throw invalidInput('contentDate를 입력해주세요.');
  }
  checkHalf(data.half);
  if (category === 'activities' && !data.half) {
    throw new ApiError(400, 'MISSING_HALF', 'half가 누락되었습니다.');
  }
  const term = termOf(data.term);
  return {
    term,
    title: titleOf(data.title),
    team_name: teamNameOf(data.team_name),
    track: trackOf(data.track, category),
    image_url:
      category === 'activities' ? activityImageUrl(image.dataUrl, term, data.half) : image.dataUrl,
    links: linksOf(data.links),
    content_date: contentDateOf(data.content_date, 'INVALID_INPUT_VALUE'),
  };
}

/** 보낸 값만 바꾼다. data와 image 중 하나는 있어야 한다. */
function updatedValues(
  category: ArchiveCategory,
  body: Body,
  current: ArchiveValues,
): ArchiveValues {
  const image = imageOf(body.image);
  if (body.data === undefined && !image) throw invalidInput();
  const data = body.data === undefined ? {} : readBody(body.data);
  checkHalf(data.half);
  const has = (key: string) => data[key] !== undefined;
  const term = has('term') && data.term !== null ? termOf(data.term) : current.term;
  let imageUrl = image?.dataUrl ?? current.image_url;
  // 백엔드처럼 새 이미지가 있을 때만 저장 위치(기수·반기)를 다시 적는다. 반기를 보내지 않으면 기존 반기를 쓴다.
  if (category === 'activities' && image) {
    imageUrl = activityImageUrl(imageUrl, term, data.half ?? halfOfImageUrl(current.image_url));
  }
  return {
    term,
    title: has('title') && data.title !== null ? titleOf(data.title) : current.title,
    team_name: has('team_name') ? teamNameOf(data.team_name) : current.team_name,
    track: has('track') && data.track !== null ? trackOf(data.track, category) : current.track,
    image_url: imageUrl,
    links: has('links') && data.links !== null ? linksOf(data.links) : current.links,
    content_date: has('content_date') ? contentDateOf(data.content_date) : current.content_date,
  };
}

/** 경로의 id. 숫자가 아니면 400이다. */
function idOf(value: string | undefined): number {
  const id = positiveIntOf(value);
  if (id === null) throw invalidParameter();
  return id;
}

/** 수정·삭제할 항목. 없으면 404, 다른 종류면 400이다. */
function requireArchive(
  db: MockRequest['db'],
  category: ArchiveCategory,
  id: number,
): ArchiveValues {
  const found = findArchive(db, id);
  if (!found) throw archiveNotFound();
  if (found.category !== CATEGORY_OF[category]) {
    throw new ApiError(
      400,
      'UNSUPPORTED_ARCHIVE_CATEGORY',
      '해당 카테고리는 지원하지 않는 작업입니다.',
    );
  }
  return found.values;
}

// ── 감사 기록 ──────────────────────────────────────────

const archiveIdParam = ({ params }: MockRequest): string[] => (params.id ? [params.id] : []);
/**
 * 등록 응답 data가 null이라 새 id는 DB에서 읽는다(같은 트랜잭션 안에서 방금 넣은 행).
 * 감사 기록은 처리 전(result undefined)에도 부르므로 그때는 빈 값이다.
 */
const createdId = ({ db }: MockRequest, result: unknown): string[] =>
  result === undefined
    ? []
    : queryAll<{ id: number | null }>(db, 'SELECT MAX(id) AS id FROM archive').flatMap(({ id }) =>
        id === null ? [] : [String(id)],
      );
const contentAudit = (
  action: RouteAudit['action'],
  targets: RouteAudit['targets'],
): RouteAudit => ({ action, targetType: 'CONTENT', targets });

// ── 경로 ──────────────────────────────────────────────

const categoryRoutes = (category: ArchiveCategory): MockRoute[] => [
  {
    method: 'GET',
    pattern: `${PUBLIC_BASE}/${category}`,
    summary: `${category} 목록 한 쪽. 날짜가 늦은 순, 같으면 제목 순. 쪽 값이 틀리면 400 INVALID_PAGINATION`,
    handler: ({ db, query }) => ok(listOf(db, category, query)),
  },
  {
    method: 'POST',
    pattern: `${ADMIN_BASE}/${category}`,
    summary: `${category} 등록(multipart data + image). 이미지·형식 오류 400`,
    audit: contentAudit('CONTENT_CREATE', createdId),
    handler: ({ db, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      insertArchive(db, category, createValues(category, readBody(body)));
      return created();
    },
  },
  {
    method: 'PATCH',
    pattern: `${ADMIN_BASE}/${category}/:id`,
    summary: `${category} 수정(multipart, 보낸 값만). 없는 항목 404, 다른 종류 400`,
    audit: contentAudit('CONTENT_UPDATE', archiveIdParam),
    handler: ({ db, params, body }) => {
      requireAny(db, 'CONTENT_WRITE');
      const id = idOf(params.id);
      const current = requireArchive(db, category, id);
      updateArchive(db, id, updatedValues(category, readBody(body), current));
      return ok(null);
    },
  },
  {
    method: 'DELETE',
    pattern: `${ADMIN_BASE}/${category}/:id`,
    summary: `${category} 삭제. 없는 항목 404, 다른 종류 400`,
    audit: contentAudit('CONTENT_DELETE', archiveIdParam),
    handler: ({ db, params }) => {
      requireAny(db, 'CONTENT_WRITE');
      const id = idOf(params.id);
      requireArchive(db, category, id);
      deleteArchive(db, id);
      return ok(null);
    },
  },
];

export const archiveRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: `${PUBLIC_BASE}/terms`,
    summary: '자료가 있는 기수 목록(큰 기수부터, 7기 이전(0)은 맨 뒤)',
    handler: ({ db }): ReturnType<typeof ok<ArchiveTermsResponse>> =>
      ok({ terms: listArchiveTerms(db) }),
  },
  ...ARCHIVE_CATEGORIES.flatMap(categoryRoutes),
];
