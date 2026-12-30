import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '../src/shared/api/apiError';
import {
  handleMockRequest,
  readRequestBody,
  waitForController,
} from '../src/shared/api/mock/requestHandler';

const url = 'http://localhost/api/v1/admin/archiving';

test('multipart 요청은 FormData 그대로 넘겨 임시 API가 파트를 읽게 한다', async () => {
  const form = new FormData();
  form.append('data', new Blob([JSON.stringify({ title: '제목' })], { type: 'application/json' }));
  form.append('image', new File(['x'], 'a.png', { type: 'image/png' }));
  const body = await readRequestBody(new Request(url, { method: 'POST', body: form }));
  assert.ok(body instanceof FormData);
  assert.deepEqual(JSON.parse(await (body.get('data') as Blob).text()), { title: '제목' });
  assert.equal((body.get('image') as File).name, 'a.png');
});

test('JSON 요청은 읽은 값을 넘긴다', async () => {
  const body = await readRequestBody(
    new Request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a: 1 }),
    }),
  );
  assert.deepEqual(body, { a: 1 });
});

test('본문이 없으면 undefined를 넘긴다', async () => {
  assert.equal(await readRequestBody(new Request(url)), undefined);
});

test('JSON이 아닌 본문은 400 INVALID_REQUEST로 거절한다', async () => {
  await assert.rejects(readRequestBody(new Request(url, { method: 'POST', body: '{bad' })), {
    status: 400,
    code: 'INVALID_REQUEST',
  });
});

test('정상 결과는 JSON 응답으로 돌려주고 요청 경로·본문을 넘긴다', async () => {
  let called: unknown[] = [];
  const response = await handleMockRequest(
    new Request(`${url}?page=1`, { method: 'POST', body: JSON.stringify({ a: 1 }) }),
    async (method, path, body) => {
      called = [method, path, body];
      return { ok: true };
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(called, ['POST', '/api/v1/admin/archiving?page=1', { a: 1 }]);
});

test('결과가 undefined면 204 응답을 돌려준다', async () => {
  const response = await handleMockRequest(
    new Request(url, { method: 'DELETE' }),
    async () => undefined,
  );
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
});

test('지원하지 않는 메서드는 405 METHOD_NOT_ALLOWED로 응답한다', async () => {
  const response = await handleMockRequest(new Request(url, { method: 'OPTIONS' }), async () => {
    throw new Error('호출하면 안 됨');
  });
  assert.equal(response.status, 405);
  assert.equal((await response.json()).error_code, 'METHOD_NOT_ALLOWED');
});

test('ApiError는 상태 코드와 { status, data, error_code, message }로 응답한다', async () => {
  const response = await handleMockRequest(new Request(url), async () => {
    throw new ApiError(403, 'ACCESS_DENIED', '거절');
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    status: 403,
    data: null,
    error_code: 'ACCESS_DENIED',
    message: '거절',
  });
});

test('알 수 없는 오류는 500 INTERNAL_SERVER_ERROR를 다른 오류와 같은 네 칸 형식으로 응답한다', async (t) => {
  t.mock.method(console, 'error', () => {});
  const response = await handleMockRequest(new Request(url), async () => {
    throw new Error('예상 못한 오류');
  });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    status: 500,
    data: null,
    error_code: 'INTERNAL_SERVER_ERROR',
    message: '임시 API 요청을 처리하지 못했습니다.',
  });
});

test('서비스 워커가 탭을 맡으면 true, 끝내 맡지 않으면 false', async () => {
  const container = Object.assign(new EventTarget(), { controller: null as ServiceWorker | null });
  assert.equal(await waitForController(container, 10), false);
  const waiting = waitForController(container, 1000);
  container.controller = {} as ServiceWorker;
  container.dispatchEvent(new Event('controllerchange'));
  assert.equal(await waiting, true);
});
