import assert from 'node:assert/strict';
import test from 'node:test';

import { formatDateInput, isValidIsoDate } from '../src/shared/lib/date';

test('날짜 형식 검사: 형식이 맞고 실제로 있는 날짜만 유효하다', () => {
  assert.equal(isValidIsoDate('2026-07-07'), true);
  assert.equal(isValidIsoDate('2028-02-29'), true);
  assert.equal(isValidIsoDate('2026-02-29'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('2026-7-7'), false);
  assert.equal(isValidIsoDate(''), false);
});

test('날짜 입력은 연도 4자리 뒤에 -, 월 2자리 뒤에 -가 자동으로 붙는다', () => {
  assert.equal(formatDateInput('2'), '2');
  assert.equal(formatDateInput('202', ''), '202');
  assert.equal(formatDateInput('2026', '202'), '2026-');
  assert.equal(formatDateInput('2026-0', '2026-'), '2026-0');
  assert.equal(formatDateInput('2026-08', '2026-0'), '2026-08-');
  assert.equal(formatDateInput('2026-08-0', '2026-08-'), '2026-08-0');
  assert.equal(formatDateInput('2026-08-04', '2026-08-0'), '2026-08-04');
});

test('숫자만 이어서 쳐도, 붙여넣어도 YYYY-MM-DD로 맞춰진다', () => {
  assert.equal(formatDateInput('20260804'), '2026-08-04');
  assert.equal(formatDateInput('2026/08/04'), '2026-08-04');
  assert.equal(formatDateInput('abc20260804999'), '2026-08-04');
  assert.equal(formatDateInput(''), '');
});

test('지우는 중에는 끝의 하이픈을 다시 붙이지 않는다', () => {
  assert.equal(formatDateInput('2026', '2026-'), '2026');
  assert.equal(formatDateInput('2026-08', '2026-08-'), '2026-08');
  assert.equal(formatDateInput('2026-0', '2026-08'), '2026-0');
  assert.equal(formatDateInput('202', '2026'), '202');
});
