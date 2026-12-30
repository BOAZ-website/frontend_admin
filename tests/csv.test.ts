import assert from 'node:assert/strict';
import test from 'node:test';

import { BLANK_CELL, buildCsv, encodeCsvCell } from '../src/shared/lib/csv';

test('숫자는 그대로, 시스템 빈 값은 수식 방지 없이, 문자열은 수식을 막아 적는다', () => {
  assert.equal(encodeCsvCell(-3), '-3');
  assert.equal(encodeCsvCell(0.5), '0.5');
  assert.equal(encodeCsvCell(BLANK_CELL), '"-"');
  assert.equal(encodeCsvCell('-'), `"'-"`);
  assert.equal(encodeCsvCell('-3'), `"'-3"`);
  assert.equal(encodeCsvCell('일반 "글"'), '"일반 ""글"""');
});

test('원문 맨 앞의 탭·CR과 앞 공백 뒤의 수식 문자를 따로 막는다', () => {
  for (const value of ['\t', '\r', '\t일반', '\rA', '=1', '+1', '-1', '@a', '  =1', ' \t=1'])
    assert.equal(encodeCsvCell(value), `"'${value}"`, JSON.stringify(value));
  for (const value of ['', ' ', 'a=1', '1-1', '  일반  '])
    assert.equal(encodeCsvCell(value), `"${value}"`, JSON.stringify(value));
});

test('머리글도 같은 방식으로 인용하고 BOM은 한 번, 마지막 줄바꿈을 붙인다', () => {
  assert.equal(
    buildCsv([
      ['a,b', '=x'],
      [1, BLANK_CELL],
    ]),
    `\uFEFF"a,b","'=x"\n1,"-"\n`,
  );
  assert.equal(buildCsv([]), '\uFEFF');
});

test('유한하지 않은 숫자는 시스템 빈 값 -로 적는다', () => {
  for (const value of [NaN, Infinity, -Infinity]) assert.equal(encodeCsvCell(value), '"-"');
});

test('백엔드 모드의 앞 공백 판정은 Java stripLeading 기준이다', () => {
  const backend = { skipLeadingControlGuard: true };
  // U+00A0은 Java 공백이 아니라 막지 않고, U+001C는 공백이라 그 뒤 수식 문자를 막는다.
  assert.equal(encodeCsvCell('\u00A0-1', backend), '"\u00A0-1"');
  assert.equal(encodeCsvCell('\u001C=1', backend), `"'\u001C=1"`);
  assert.equal(encodeCsvCell('\t일반', backend), '"\t일반"');
  assert.equal(encodeCsvCell('\t=1', backend), `"'\t=1"`);
  // 기본 모드는 그대로다.
  assert.equal(encodeCsvCell('\t일반'), `"'\t일반"`);
  assert.equal(encodeCsvCell('\u00A0-1'), `"'\u00A0-1"`);
});

test("앞의 작은따옴표 뒤가 수식이면 기본 모드만 `'`를 하나 더 붙인다", () => {
  assert.equal(encodeCsvCell("'=x"), `"''=x"`);
  assert.equal(encodeCsvCell("'홍길동"), `"'홍길동"`);
  assert.equal(encodeCsvCell("'=x", { skipLeadingControlGuard: true }), `"'=x"`);
});
