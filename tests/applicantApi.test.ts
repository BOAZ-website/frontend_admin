import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';

import { createServer, type ViteDevServer } from 'vite';

type ApplicantApi = typeof import('../src/entities/recruitment/api/applicantApi');

let server: ViteDevServer;
let api: ApplicantApi;

before(async () => {
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { '@': new URL('../src', import.meta.url).pathname } },
    server: { middlewareMode: true, hmr: false },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('https://api.example.test') },
  });
  api = (await server.ssrLoadModule(
    '/src/entities/recruitment/api/applicantApi.ts',
  )) as ApplicantApi;
});
after(() => server.close());

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function respondWith(data: unknown) {
  globalThis.fetch = async () => Response.json({ status: 200, data });
}

const isInvalidResponse = { code: 'INVALID_RESPONSE' };

test('지원자 목록이 배열이 아니거나 숫자 id가 없는 항목이 있으면 읽기 실패다', async () => {
  for (const read of [api.fetchApplicants, api.fetchApplicantEvaluations]) {
    for (const data of [null, {}, [null], [{ id: 1 }, { id: '2' }]]) {
      respondWith(data);
      await assert.rejects(read(28), isInvalidResponse);
    }
    respondWith([{ id: 1 }]);
    assert.deepEqual(await read(28), [{ id: 1 }]);
    respondWith([]);
    assert.deepEqual(await read(28), []);
  }
});

test('상세 목록도 구조가 다르면 읽기 실패다', async () => {
  const cases = [
    { read: api.fetchEvaluators, key: 'evaluations', idKey: 'admin_id' },
    { read: api.fetchInterviewQuestions, key: 'interview_questions', idKey: 'admin_id' },
    { read: api.fetchAnswers, key: 'answers', idKey: 'question_id' },
  ];
  for (const { read, key, idKey } of cases) {
    for (const data of [null, {}, { [key]: [{}] }]) {
      respondWith(data);
      await assert.rejects(read(1), isInvalidResponse);
    }
    respondWith({ [key]: [{ [idKey]: 1 }] });
    assert.deepEqual(await read(1), [{ [idKey]: 1 }]);
  }
});
