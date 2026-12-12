import assert from 'node:assert/strict';
import test from 'node:test';

import { parseRosterText } from '../src/pages/attendance-events/model/rosterImport';

const event = { customFields: [], allowExternal: false };

test('하이픈이 든 올바른 전화번호는 숫자만 남겨 받는다', () => {
  const { rows, errors } = parseRosterText('이름,전화번호\n홍길동,010-1234-5678', event);
  assert.deepEqual(errors, []);
  assert.equal(rows[0].phone, '01012345678');
  assert.equal(rows[0].customAnswers['전화번호'], '01012345678');
});

test('형식이 틀린 전화번호 행은 건너뛰고 원본 파일의 줄 번호와 이유를 돌려준다', () => {
  const text = '이름,전화번호\n홍길동,010-1234-5678\n\n김철수,010-12-34\n이영희,01099998888';
  const { rows, errors } = parseRosterText(text, event);
  assert.deepEqual(
    rows.map((row) => row.name),
    ['홍길동', '이영희'],
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0].row, 4);
  assert.equal(errors[0].reason, '전화번호 형식이 올바르지 않습니다 (전화번호: 010-12-34)');
});

test('머리글이 없어도 앞쪽 빈 줄을 포함한 줄 번호를 센다', () => {
  const { rows, errors } = parseRosterText('\n\n홍길동,abc', { ...event });
  // 머리글이 없으면 전화번호 열을 알 수 없어 오류가 없다.
  assert.equal(rows.length, 1);
  assert.deepEqual(errors, []);

  const withHeader = parseRosterText('\n이름,전화번호\n홍길동,123', event);
  assert.equal(withHeader.errors[0].row, 3);
});

test('전화번호가 비어 있으면 통과한다', () => {
  const { rows, errors } = parseRosterText('이름,전화번호\n홍길동,', event);
  assert.deepEqual(errors, []);
  assert.equal(rows[0].phone, '');
});

test('"연락 방법" 열은 전화번호로 보지 않아 정규화·검사하지 않고 전화번호를 덮어쓰지 않는다', () => {
  const { rows, errors } = parseRosterText(
    '이름,연락처,연락 방법\n홍길동,010-1234-5678,카톡-우선',
    event,
  );
  assert.deepEqual(errors, []);
  assert.equal(rows[0].phone, '01012345678');
  assert.equal(rows[0].customAnswers['연락 방법'], '카톡-우선');
  assert.equal(rows[0].customAnswers['연락처'], '01012345678');
});

test('전화번호 열은 이름이 정확히 같은 칸에만 쓰고 비슷한 이름의 칸은 건드리지 않는다', () => {
  const fields = [
    { id: 'f1', label: '연락처', type: 'TEXT' as const, isRequired: false, target: 'ALL' as const },
    {
      id: 'f2',
      label: '연락처 수신 동의',
      type: 'TEXT' as const,
      isRequired: false,
      target: 'ALL' as const,
    },
  ];
  const { rows } = parseRosterText('이름,연락처\n홍길동,010-1234-5678', {
    customFields: fields,
    allowExternal: false,
  });
  assert.equal(rows[0].customAnswers.f1, '01012345678');
  assert.equal(rows[0].customAnswers['연락처'], '01012345678');
  assert.equal(rows[0].customAnswers.f2, undefined);
  assert.equal(rows[0].customAnswers['연락처 수신 동의'], undefined);
});

test('따옴표로 감싼 칸 안의 쉼표는 나누지 않는다', () => {
  const { rows, errors } = parseRosterText(
    '이름,소속,전화번호\n홍길동,"회사 A, 개발팀",010-1234-5678',
    event,
  );
  assert.deepEqual(errors, []);
  assert.equal(rows[0].affiliation, '회사 A, 개발팀');
  assert.equal(rows[0].phone, '01012345678');
});

test('따옴표 안의 두 따옴표는 따옴표 하나로 읽고, 따옴표 머리글도 같은 방식으로 읽는다', () => {
  const { rows, errors } = parseRosterText(
    '"이름","소속, 팀","전화번호"\n홍길동,"회사 ""A""",010-1234-5678',
    event,
  );
  assert.deepEqual(errors, []);
  assert.equal(rows[0].affiliation, '회사 "A"');
  assert.equal(rows[0].customAnswers['소속, 팀'], '회사 "A"');
});

test('전화번호 열이 둘 이상이면 앞쪽 열이 틀려도 행을 건너뛰고 그 열 이름과 값을 알린다', () => {
  const { rows, errors } = parseRosterText(
    '이름,비상연락처,전화번호\n홍길동,010-12,010-1234-5678\n김철수,010-1111-2222,010-3333-4444',
    event,
  );
  assert.deepEqual(
    rows.map((row) => row.name),
    ['김철수'],
  );
  assert.deepEqual(errors, [
    { row: 2, reason: '전화번호 형식이 올바르지 않습니다 (비상연락처: 010-12)' },
  ]);
});

test('하이픈만 있어 비게 되는 전화번호는 오류다', () => {
  const { rows, errors } = parseRosterText('이름,전화번호\n홍길동,---', event);
  assert.equal(rows.length, 0);
  assert.equal(errors[0].reason, '전화번호 형식이 올바르지 않습니다 (전화번호: ---)');
});
