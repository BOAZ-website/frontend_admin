import assert from 'node:assert/strict';
import test from 'node:test';

import { buildAttendanceCsv } from '../src/pages/attendance-internal-category/model/attendanceCsv';

test('내부 카테고리 출결 CSV는 머리글을 감싸지 않고 값만 따옴표로 감싼다', () => {
  const csv = buildAttendanceCsv(
    [
      { label: '기수', exportValue: () => '28기' },
      { label: '이름,별칭', exportValue: (row: { name: string }) => row.name },
      { label: '총점', exportValue: () => '-3' },
    ],
    [{ name: '=1+1' }, { name: '김"철"수' }],
  );
  assert.equal(csv, '\uFEFF기수,이름,별칭,총점\n"28기","=1+1","-3"\n"28기","김""철""수","-3"');
});
