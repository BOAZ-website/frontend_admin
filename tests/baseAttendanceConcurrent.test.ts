import assert from 'node:assert/strict';
import test from 'node:test';

import { shouldShowConcurrentColumn } from '../src/pages/attendance-internal-category/model/baseAttendanceConcurrent';

test('병행 여부 컬럼은 BASE와 ADV 출결 매트릭스에 표시한다', () => {
  assert.equal(shouldShowConcurrentColumn('SESSION'), true);
  assert.equal(shouldShowConcurrentColumn('ADV'), true);
  assert.equal(shouldShowConcurrentColumn('STUDY'), false);
});
