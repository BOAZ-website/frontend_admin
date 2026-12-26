import assert from 'node:assert/strict';
import test from 'node:test';

import { BLANK_CELL } from '../src/shared/lib/csv';
import { buildAttendanceCsv } from '../src/pages/attendance-internal-category/model/attendanceCsv';

test('내부 카테고리 출결 CSV는 머리글도 인용하고 사용자 문자열만 수식을 막는다', () => {
  const csv = buildAttendanceCsv(
    [
      { label: '기수', exportValue: () => '28기' },
      { label: '이름,별칭', exportValue: (row: { name: string }) => row.name },
      { label: '총점', exportValue: () => -3 },
      { label: '출결', exportValue: () => BLANK_CELL },
    ],
    [{ name: '=1+1' }, { name: '김"철"수' }, { name: '\t탭' }],
  );
  assert.equal(
    csv,
    '\uFEFF"기수","이름,별칭","총점","출결"\n' +
      `"28기","'=1+1",-3,"-"\n` +
      '"28기","김""철""수",-3,"-"\n' +
      `"28기","'\t탭",-3,"-"\n`,
  );
});
