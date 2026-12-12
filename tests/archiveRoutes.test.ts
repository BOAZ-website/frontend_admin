import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { ArchivePage, ArchiveTermsResponse } from '../src/entities/archive/model/types';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';

// 아카이빙 API. 경로·응답·오류 코드는 백엔드 ArchiveController·ArchiveAdminController·ArchiveAdminService를 따른다.

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';

// 시드: 프로젝트 1~8번(21·20·19기), 기술블로그 9~11번, 활동사진 12~13번.
const MASTER_ID = 1;
const HOST_ID = 101;
const PROJECT_ID = 1;
const BLOG_ID = 9;
const IMAGE = {
  name: 'cover.png',
  type: 'image/png',
  size: 100,
  dataUrl: 'data:image/png;base64,AA',
};

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: MASTER_ID });
  const list = (path: string) => call<{ status: number; data: ArchivePage }>('GET', path).data;
  return { db, call, list };
}

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

const projectData = {
  term: 22,
  title: '새 프로젝트',
  team_name: null,
  track: 'ANALYSIS',
  links: '{"slideshare":"https://slideshare.net/boaz/new"}',
  content_date: '2026-01-02',
};

test('lists one page sorted by date then title, with backend page fields', async () => {
  const { list } = await setup();
  const page = list('/api/v1/archiving/projects?page=1&size=3');
  assert.equal(page.total_size, 8);
  assert.equal(page.total_pages, 3);
  assert.equal(page.has_next, true);
  assert.equal(page.has_previous, false);
  assert.deepEqual(
    page.posts.map((post) => post.title),
    [
      '배달앱 리뷰 텍스트로 매장 이탈 예측',
      '서울시 따릉이 재배치 시뮬레이션',
      '공모전 수상작 다시 보기 대시보드',
    ],
  );
  assert.deepEqual(page.posts[0].links, {
    github: 'https://github.com/boaz-analysis/delivery-churn',
    slideshare: 'https://slideshare.net/boaz/delivery-churn',
  });
});

test('filters by track, term and a keyword that ignores spaces and case', async () => {
  const { list } = await setup();
  assert.equal(list('/api/v1/archiving/projects?track=ANALYSIS&term=20').total_size, 1);
  assert.equal(list('/api/v1/archiving/projects?track=ALL').total_size, 8);
  assert.equal(list('/api/v1/archiving/blogs?keyword=tabnet과light').total_size, 1);
  // 활동사진은 track을 받지 않는다.
  assert.equal(list('/api/v1/archiving/activities?track=ANALYSIS').total_size, 2);
});

test('rejects bad paging and query values like the backend', async () => {
  const { call } = await setup();
  expectApiError(
    () => call('GET', '/api/v1/archiving/projects?size=101'),
    400,
    'INVALID_PAGINATION',
  );
  expectApiError(() => call('GET', '/api/v1/archiving/projects?page=0'), 400, 'INVALID_PAGINATION');
  expectApiError(
    () => call('GET', '/api/v1/archiving/projects?term=-1'),
    400,
    'INVALID_PARAMETER_TYPE',
  );
  expectApiError(
    () => call('GET', '/api/v1/archiving/projects?track=X'),
    400,
    'INVALID_PARAMETER_TYPE',
  );
});

test('terms list biggest first with 7기 이전 last', async () => {
  const { call } = await setup();
  call('POST', '/api/v1/admin/archiving/projects', {
    data: { ...projectData, term: 0 },
    image: IMAGE,
  });
  const { data } = call<{ data: ArchiveTermsResponse }>('GET', '/api/v1/archiving/terms');
  assert.deepEqual(
    data.terms.map((term) => term.label),
    ['21기', '20기', '19기', '7기 이전'],
  );
});

test('creates an item with the uploaded image and records the audit log', async () => {
  const { db, call, list } = await setup();
  const result = call('POST', '/api/v1/admin/archiving/projects', {
    data: projectData,
    image: IMAGE,
  });
  assert.deepEqual(result, { status: 201, data: null });
  const created = list('/api/v1/archiving/projects?term=22').posts[0];
  assert.equal(created.title, '새 프로젝트');
  assert.equal(created.image_url, IMAGE.dataUrl);
  const [log] = queryAll<{ action: string; target_ids: string }>(
    db,
    'SELECT action, target_ids FROM audit_log ORDER BY id DESC LIMIT 1',
  );
  assert.deepEqual(log, {
    action: 'CONTENT_CREATE',
    target_ids: JSON.stringify([String(created.id)]),
  });
});

test('rejects create input the backend rejects', async () => {
  const { call } = await setup();
  const post = (path: string, body: unknown) => () =>
    call('POST', `/api/v1/admin/archiving/${path}`, body);
  expectApiError(post('projects', { data: projectData }), 400, 'MISSING_PARAMETER');
  expectApiError(
    post('projects', { data: { ...projectData, track: 'ALL' }, image: IMAGE }),
    400,
    'INVALID_TRACK_SELECTION',
  );
  expectApiError(
    post('projects', { data: { ...projectData, links: '{"a":"ftp://x"}' }, image: IMAGE }),
    400,
    'INVALID_URL_FORMAT',
  );
  expectApiError(
    post('projects', { data: { ...projectData, content_date: '2999-01-01' }, image: IMAGE }),
    400,
    'FUTURE_DATE_NOT_ALLOWED',
  );
  expectApiError(
    post('projects', { data: projectData, image: { ...IMAGE, name: 'a.gif' } }),
    400,
    'INVALID_FILE_TYPE',
  );
  expectApiError(
    post('projects', { data: projectData, image: { ...IMAGE, size: 6 * 1024 * 1024 } }),
    400,
    'FILE_SIZE_EXCEEDED',
  );
  expectApiError(
    post('activities', { data: { ...projectData, track: 'ALL' }, image: IMAGE }),
    400,
    'MISSING_HALF',
  );
});

test('updates only the values sent, and can replace just the image', async () => {
  const { call, list } = await setup();
  call('PATCH', `/api/v1/admin/archiving/projects/${PROJECT_ID}`, { data: { title: '바꾼 제목' } });
  call('PATCH', `/api/v1/admin/archiving/projects/${PROJECT_ID}`, { image: IMAGE });
  const updated = list('/api/v1/archiving/projects?term=21').posts.find(
    (post) => post.id === PROJECT_ID,
  );
  assert.equal(updated?.title, '바꾼 제목');
  assert.equal(updated?.team_name, '리뷰읽는사람들');
  assert.equal(updated?.image_url, IMAGE.dataUrl);
  expectApiError(
    () => call('PATCH', `/api/v1/admin/archiving/projects/${PROJECT_ID}`, {}),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('update and delete check existence and category', async () => {
  const { call, list } = await setup();
  expectApiError(
    () => call('DELETE', '/api/v1/admin/archiving/projects/999'),
    404,
    'ARCHIVE_NOT_FOUND',
  );
  expectApiError(
    () => call('DELETE', `/api/v1/admin/archiving/projects/${BLOG_ID}`),
    400,
    'UNSUPPORTED_ARCHIVE_CATEGORY',
  );
  call('DELETE', `/api/v1/admin/archiving/blogs/${BLOG_ID}`);
  assert.equal(list('/api/v1/archiving/blogs').total_size, 2);
});

test('writes need CONTENT_WRITE', async () => {
  const { call } = await setup();
  call('PUT', '/api/v1/mock/admin-session', { accountId: HOST_ID });
  expectApiError(
    () => call('DELETE', `/api/v1/admin/archiving/blogs/${BLOG_ID}`),
    403,
    'ACCESS_DENIED',
  );
});
