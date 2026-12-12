import assert from 'node:assert/strict';
import test from 'node:test';

import { readRequestBody } from '../src/shared/api/mock/requestBody';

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
