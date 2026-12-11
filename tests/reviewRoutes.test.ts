import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { Review } from '../src/entities/review/model/types';
import {
  CONTENT_MAX,
  findSameReview,
  nextContent,
} from '../src/pages/content-reviews/model/reviewForm';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';

// 수료자 후기 API. 경로·응답·오류 코드는 백엔드 ReviewController·ReviewAdminController·ReviewService를 따른다.

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const MASTER_ID = 1;
const ADMIN = '/api/v1/admin/reviews';
const BODY = { name: '홍길동', track: 'ENGINEERING', term: 28, content: '후기' };

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: MASTER_ID });
  const get = (query = '') => call<{ data: Review[] }>('GET', `/api/v1/reviews${query}`).data;
  return { call, get };
}

function expectApiError(work: () => unknown, status: number, code: string, message?: string) {
  assert.throws(
    work,
    (error: unknown) =>
      error instanceof ApiError &&
      error.status === status &&
      error.code === code &&
      (message === undefined || error.message === message),
  );
}

test('GET lists reviews by term descending and filters by track and term', async () => {
  const { get } = await setup();
  const terms = get().map((review) => review.term);
  assert.deepEqual(
    terms,
    [...terms].sort((a, b) => b - a),
  );
  assert.ok(get('?track=ANALYSIS').every((review) => review.track === 'ANALYSIS'));
  assert.ok(get('?term=27').every((review) => review.term === 27));
  assert.deepEqual(
    get('?track=VISUALIZATION&term=27').map((review) => review.name),
    ['한서연'],
  );
  assert.equal(get()[0].image_url, null);
});

test('GET rejects track=ALL, unknown track and non-integer term', async () => {
  const { get } = await setup();
  expectApiError(() => get('?track=ALL'), 400, 'INVALID_TRACK_SELECTION');
  expectApiError(() => get('?track=AI'), 400, 'INVALID_PARAMETER_TYPE');
  expectApiError(() => get('?term=abc'), 400, 'INVALID_PARAMETER_TYPE');
});

test('POST creates a review and validates required fields', async () => {
  const { call, get } = await setup();
  const created = call<{ status: number; data: Review }>('POST', ADMIN, BODY);
  assert.equal(created.status, 201);
  assert.deepEqual(created.data, { id: created.data.id, ...BODY, image_url: null });
  assert.ok(get().some((review) => review.id === created.data.id));

  const cases: [Record<string, unknown>, string][] = [
    [{ ...BODY, name: ' ' }, '이름은 필수입니다.'],
    [{ ...BODY, track: undefined }, '부문은 필수입니다.'],
    [{ ...BODY, term: undefined }, '기수는 필수입니다.'],
    [{ ...BODY, term: 0 }, '기수는 양의 정수여야 합니다.'],
    [{ ...BODY, content: '' }, '내용은 필수입니다.'],
  ];
  for (const [body, message] of cases) {
    expectApiError(() => call('POST', ADMIN, body), 400, 'INVALID_INPUT_VALUE', message);
  }
  expectApiError(
    () => call('POST', ADMIN, { ...BODY, track: 'ALL' }),
    400,
    'INVALID_TRACK_SELECTION',
  );
});

test('PATCH changes only sent fields and PATCH/DELETE return 404 for unknown id', async () => {
  const { call, get } = await setup();
  const before = get().find((review) => review.id === 1);
  const patched = call<{ data: Review }>('PATCH', `${ADMIN}/1`, {
    content: '바뀐 후기',
    term: null,
  });
  assert.deepEqual(patched.data, { ...before, content: '바뀐 후기' });
  expectApiError(() => call('PATCH', `${ADMIN}/1`, { term: -1 }), 400, 'INVALID_INPUT_VALUE');
  // 문자열 칸에 문자열이 아닌 값이 오면 백엔드는 본문을 읽지 못해 400이다. 빈 글자는 그대로 저장한다.
  for (const body of [{ name: { bad: true } }, { content: ['후기'] }, { name: 1 }]) {
    expectApiError(() => call('PATCH', `${ADMIN}/1`, body), 400, 'INVALID_INPUT_VALUE');
  }
  assert.equal(call<{ data: Review }>('PATCH', `${ADMIN}/1`, { name: '' }).data.name, '');

  call('DELETE', `${ADMIN}/1`);
  assert.ok(!get().some((review) => review.id === 1));
  expectApiError(() => call('PATCH', `${ADMIN}/1`, { name: '이름' }), 404, 'REVIEW_NOT_FOUND');
  expectApiError(() => call('DELETE', `${ADMIN}/1`), 404, 'REVIEW_NOT_FOUND');
});

test('nextContent cuts new input at the limit but never cuts an already longer review', () => {
  const full = 'a'.repeat(CONTENT_MAX);
  assert.equal(nextContent('', `${full}bb`), full);
  const long = 'b'.repeat(CONTENT_MAX + 30);
  assert.equal(nextContent(long, long.slice(1)), long.slice(1));
  assert.equal(nextContent(long, `${long}c`), long);
});

test('findSameReview matches trimmed name and term only', async () => {
  const { get } = await setup();
  const reviews = get();
  assert.equal(findSameReview(reviews, ' 김민지 ', 20)?.id, 1);
  assert.equal(findSameReview(reviews, '김민지', 21), undefined);
});
