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
