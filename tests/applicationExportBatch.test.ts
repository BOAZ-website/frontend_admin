import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createApplicationExportBatch,
  validateApplicationExportFiles,
} from '../src/entities/recruitment/model/applicationExportBatch';
import type { ApplicationExportResponse } from '../src/entities/recruitment/model/applicationExport';

const now = Date.parse('2026-12-20T01:00:00Z');
function files(): ApplicationExportResponse {
  return {
    status: 200,
    data: (['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'] as const).map((track) => ({
      track,
      key: `28/applicants_${track}_PASS_20261220_100000.csv`,
      url: `https://example.com/${track}.csv?temporary=example`,
      expires_at: '2026-12-20T10:05:00+09:00',
    })),
  };
}

test('세 부문의 동시·후속 클릭은 같은 생성 요청 하나를 공유한다', async () => {
  let count = 0;
  const response = files();
  const batch = createApplicationExportBatch(async (term) => {
    assert.equal(term, 28);
    count++;
    return response;
  });
  const results = await Promise.all([batch.prepare(28), batch.prepare(28), batch.prepare(28)]);
  assert.equal(count, 1);
  assert.ok(results.every((result) => result === response));
  await batch.prepare(28);
  assert.equal(count, 1);
  batch.reset(28);
  await batch.prepare(28);
  assert.equal(count, 2);
});

test('기수별 결과를 분리하고 실패한 생성 요청도 자동 반복하지 않는다', async () => {
  let count = 0;
  const batch = createApplicationExportBatch(async () => {
    count++;
    throw new Error('생성 결과 미확인');
  });
  await assert.rejects(batch.prepare(28));
  await assert.rejects(batch.prepare(28));
  assert.equal(count, 1);
  await assert.rejects(batch.prepare(27));
  assert.equal(count, 2);
});

test('기존 서버의 data null은 다운로드 파일이 없는 상태로 유지한다', async () => {
  let count = 0;
  const batch = createApplicationExportBatch(async () => {
    count++;
    return { status: 200, data: null };
  });
  assert.equal(validateApplicationExportFiles(await batch.prepare(28), now), null);
  await batch.prepare(28);
  assert.equal(count, 1);
});

test('291의 부문·키·URL·만료 일시를 읽고 시간대 없는 한국 시각도 처리한다', () => {
  const response = files();
  assert.equal(validateApplicationExportFiles(response, now)?.length, 3);
  response.data![0].expires_at = '2026-12-20T10:05:00';
  assert.equal(validateApplicationExportFiles(response, now)?.length, 3);
});

test('부문 누락·중복과 만료된 링크를 다운로드하지 않는다', () => {
  const missing = files();
  missing.data!.pop();
  assert.throws(() => validateApplicationExportFiles(missing, now));
  const duplicate = files();
  duplicate.data![1].track = 'ANALYSIS';
  assert.throws(() => validateApplicationExportFiles(duplicate, now));
  const expired = files();
  expired.data![0].expires_at = '2026-12-20T01:00:00Z';
  assert.throws(() => validateApplicationExportFiles(expired, now), /만료/);
});

test('HTTPS 이외 주소와 잘못된 만료·파일명을 거절한다', () => {
  for (const url of [
    'http://example.com/file.csv',
    'javascript:alert(1)',
    'https://user:pass@example.com/file.csv',
  ]) {
    const response = files();
    response.data![0].url = url;
    assert.throws(() => validateApplicationExportFiles(response, now));
  }
  const badDate = files();
  badDate.data![0].expires_at = 'invalid';
  assert.throws(() => validateApplicationExportFiles(badDate, now));
  const badFile = files();
  badFile.data![0].key = '28/file.html';
  assert.throws(() => validateApplicationExportFiles(badFile, now));
});
