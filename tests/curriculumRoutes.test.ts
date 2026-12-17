import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { Curriculum } from '../src/entities/curriculum/model/types';
import { ApiError } from '../src/shared/api/apiError';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';

// 커리큘럼 API. 경로·응답·오류 코드는 백엔드 CurriculumController·CurriculumAdminController·CurriculumService를 따른다.

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const schema = `${read('schema.sql')}\n${read('event-schema.sql')}`;
const seed = `${read('seed.sql')}\n${read('event-seed.sql')}`;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const MASTER_ID = 1;
const HOST_ID = 101;
const STEP = { step: 1, title: '기초', desc: '설명' };

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seed);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    router.dispatch(db, method, path, body) as T;
  call('PUT', '/api/v1/mock/admin-session', { accountId: MASTER_ID });
  const get = (track: string) =>
    call<{ data: Curriculum[] }>('GET', `/api/v1/curriculums?track=${track}`).data;
  return { call, get };
}

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

test('GET returns one curriculum per track and all when track is omitted', async () => {
  const { call, get } = await setup();
  assert.equal(get('ANALYSIS').length, 1);
  assert.equal(call<{ data: Curriculum[] }>('GET', '/api/v1/curriculums').data.length, 3);
  expectApiError(() => get('ALL'), 400, 'INVALID_TRACK_SELECTION');
  expectApiError(() => get('DESIGN'), 400, 'INVALID_PARAMETER_TYPE');
});

test('PUT overwrites the whole step list sorted by step', async () => {
  const { call, get } = await setup();
  const { id } = get('ANALYSIS')[0];
  call('PUT', `/api/v1/admin/curriculums/${id}`, {
    curriculum_steps: [{ ...STEP, step: 2, title: '둘' }, STEP],
  });
  assert.deepEqual(
    get('ANALYSIS')[0].curriculum_steps.map(({ step, title }) => [step, title]),
    [
      [1, '기초'],
      [2, '둘'],
    ],
  );
});

test('PUT rejects empty lists, nonpositive steps, blank title or desc, and unknown ids', async () => {
  const { call, get } = await setup();
  const path = `/api/v1/admin/curriculums/${get('ANALYSIS')[0].id}`;
  expectApiError(() => call('PUT', path, { curriculum_steps: [] }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(
    () => call('PUT', path, { curriculum_steps: [{ ...STEP, title: ' ' }] }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () => call('PUT', path, { curriculum_steps: [{ ...STEP, desc: '' }] }),
    400,
    'INVALID_INPUT_VALUE',
  );
  // 백엔드 CurriculumStepRequest.step은 @Positive라 0과 음수를 받지 않는다.
  for (const step of [0, -1]) {
    expectApiError(
      () => call('PUT', path, { curriculum_steps: [{ ...STEP, step }] }),
      400,
      'INVALID_INPUT_VALUE',
    );
  }
  expectApiError(
    () => call('PUT', '/api/v1/admin/curriculums/999', { curriculum_steps: [STEP] }),
    404,
    'CURRICULUM_NOT_FOUND',
  );
});

test('POST creates a curriculum only when the track has none', async () => {
  const { call, get } = await setup();
  const body = { track: 'ANALYSIS', curriculum_steps: [STEP] };
  expectApiError(() => call('POST', '/api/v1/admin/curriculums', body), 409, 'DUPLICATE_TRACK');
  expectApiError(
    () => call('POST', '/api/v1/admin/curriculums', { ...body, track: 'ALL' }),
    400,
    'INVALID_TRACK_SELECTION',
  );

  call('DELETE', `/api/v1/admin/curriculums/${get('ANALYSIS')[0].id}`);
  assert.deepEqual(get('ANALYSIS'), []);
  const created = call<{ status: number }>('POST', '/api/v1/admin/curriculums', body);
  assert.equal(created.status, 201);
  assert.deepEqual(get('ANALYSIS')[0].curriculum_steps, [STEP]);
});

test('writes need CONTENT_WRITE', async () => {
  const { call, get } = await setup();
  const { id } = get('ANALYSIS')[0];
  call('PUT', '/api/v1/mock/admin-session', { accountId: HOST_ID });
  expectApiError(
    () => call('PUT', `/api/v1/admin/curriculums/${id}`, { curriculum_steps: [STEP] }),
    403,
    'ACCESS_DENIED',
  );
});
