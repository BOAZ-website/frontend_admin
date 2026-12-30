import assert from 'node:assert/strict';
import test from 'node:test';

import { formatFileSize, readPdf } from '../src/shared/lib/file';

test('파일 크기는 1MB 초과면 MB, 그 외에는 KB로 보여준다', () => {
  assert.equal(formatFileSize(512 * 1024), '512 KB');
  assert.equal(formatFileSize(1024 * 1024), '1024 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.5 MB');
});

const PAGE_URL = 'https://admin.example.com/attendance';
const PDF_BYTES = '%PDF-1.4 sample';

test('PDF 내용은 원래 형식과 관계없이 application/pdf로 고정해 돌려준다', async () => {
  for (const type of ['application/pdf', 'text/html', 'image/svg+xml']) {
    const pdf = await readPdf(`data:${type};base64,${btoa(PDF_BYTES)}`, PAGE_URL);
    assert.equal(pdf.type, 'application/pdf');
    assert.equal(await pdf.text(), PDF_BYTES);
  }
});

test('내용이 PDF가 아니면 형식이 PDF라고 적혀 있어도 거부한다', async () => {
  for (const content of [
    '<script>1</script>',
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
    '%PD',
  ]) {
    await assert.rejects(readPdf(`data:application/pdf;base64,${btoa(content)}`, PAGE_URL));
  }
});

test('같은 출처의 경로와 blob 주소만 읽고, 오류 응답과 PDF가 아닌 응답은 거부한다', async (t) => {
  let response = () => new Response(PDF_BYTES);
  const fetchMock = t.mock.method(
    globalThis,
    'fetch',
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      assert.equal(init?.mode, 'same-origin'); // 다른 출처로 넘어가는 리디렉션을 막는다.
      return response();
    },
  );

  assert.equal((await readPdf('/files/a.pdf', PAGE_URL)).type, 'application/pdf');
  assert.equal(
    (await readPdf('blob:https://admin.example.com/1', PAGE_URL)).type,
    'application/pdf',
  );

  response = () => new Response(PDF_BYTES, { status: 404 });
  await assert.rejects(readPdf('/files/a.pdf', PAGE_URL));
  response = () => new Response('<!doctype html>');
  await assert.rejects(readPdf('blob:https://admin.example.com/1', PAGE_URL));

  assert.equal(fetchMock.mock.callCount(), 4);
});

test('다른 출처와 스크립트 주소는 읽지 않고 거부한다', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(PDF_BYTES));
  for (const url of [
    'javascript:alert(1)',
    'https://evil.example.com/a.pdf',
    '//evil.example.com/a.pdf',
    'http://admin.example.com/a.pdf',
    'blob:https://evil.example.com/1',
    'blob:null/1',
  ]) {
    await assert.rejects(readPdf(url, PAGE_URL), url);
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});
