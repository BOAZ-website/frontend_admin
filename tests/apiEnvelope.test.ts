import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test, { after, afterEach, before } from 'node:test';

import { createServer, type ViteDevServer } from 'vite';

// 서버 주소가 있는 실서버 모드로 API 함수를 읽어, fetch를 바꿔 응답 모양만 검사한다.
let server: ViteDevServer;
let accounts: typeof import('../src/entities/admin-account/api/adminAccountApi');
let seasons: typeof import('../src/entities/cohort/api/seasonApi');
let studies: typeof import('../src/entities/attendance/api/studyAttendanceApi');

before(async () => {
  server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.VITE_API_BASE_URL': JSON.stringify('https://api.example.test'),
    },
  });
  accounts = (await server.ssrLoadModule(
    '/src/entities/admin-account/api/adminAccountApi.ts',
  )) as typeof accounts;
  studies = (await server.ssrLoadModule(
    '/src/entities/attendance/api/studyAttendanceApi.ts',
  )) as typeof studies;
  seasons = (await server.ssrLoadModule('/src/entities/cohort/api/seasonApi.ts')) as typeof seasons;
});

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});
after(() => server.close());

function respond(body: unknown, status = 200) {
  globalThis.fetch = async () => Response.json(body, { status });
}

const lists = () =>
  [
    ['계정 목록', accounts.fetchAdminAccounts],
    ['반기 목록', seasons.fetchSeasons],
  ] as const;

test('목록은 봉투의 data를 돌려주고 빈 배열도 그대로다', async () => {
  respond({ status: 200, data: [] });
  for (const [name, fetchList] of lists()) assert.deepEqual(await fetchList(), [], name);
  respond({ status: 200, data: [{ admin_id: 1 }] });
  assert.deepEqual(await accounts.fetchAdminAccounts(), [{ admin_id: 1 }]);
});

test('오류 응답 401·500은 서버의 오류 코드로 거절한다', async () => {
  for (const [status, code] of [
    [401, 'TOKEN_NOT_FOUND'],
    [500, 'INTERNAL_SERVER_ERROR'],
  ] as const) {
    respond({ status, data: null, error_code: code, message: '실패' }, status);
    for (const [name, fetchList] of lists()) {
      await assert.rejects(fetchList(), { status, code }, name);
    }
  }
});

test('봉투가 없는 옛 모양은 조회면 INVALID_RESPONSE, 쓰기면 처리 확인 오류다', async () => {
  respond([]);
  for (const [name, fetchList] of lists()) {
    await assert.rejects(fetchList(), { code: 'INVALID_RESPONSE' }, name);
  }
  respond({ admin_id: 1 });
  await assert.rejects(accounts.updateAdminAccount(1, { is_leader: true }), { code: 'HTTP_ERROR' });
});

test('data가 null인 응답은 삭제에서는 성공이고 내 계정에서는 INVALID_RESPONSE다', async () => {
  respond({ status: 200, data: null });
  await accounts.deleteAdminAccount(1);
  await assert.rejects(accounts.fetchMyAccount(), { code: 'INVALID_RESPONSE' });
});

test('스터디 출결은 200 안의 칸별 실패를 오류 코드와 안내 문구로 거절한다', async () => {
  const request = { group_id: 1, round_no: 1, study_row: 'GENERAL' as const, cells: [] };
  for (const [result, code, message] of [
    ['CONFLICT', 'OPTIMISTIC_LOCK_CONFLICT', /먼저 출결을 변경/],
    ['INVALID', 'INVALID_INPUT_VALUE', /저장하지 못했습니다/],
  ] as const) {
    respond({ status: 200, data: { results: [{ result, error_code: code }] } });
    await assert.rejects(studies.saveStudyCell(request), {
      status: 0,
      code,
      message,
    });
  }
  respond({ status: 200, data: { results: [{ result: 'SAVED', error_code: null }] } });
  await studies.saveStudyCell(request);
});
