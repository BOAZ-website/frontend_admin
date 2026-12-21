import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isValidReason,
  REASON_MAX_LENGTH,
  REASON_MIN_LETTERS,
  reasonLetterCount,
} from '../src/entities/attendance/model/reason';

test('사유는 공백·특수기호·이모지를 뺀 글자가 5자 이상이어야 한다', () => {
  assert.equal(isValidReason('가'.repeat(REASON_MIN_LETTERS - 1)), false);
  assert.equal(isValidReason('가'.repeat(REASON_MIN_LETTERS)), true);
  assert.equal(isValidReason('12345'), true);
  assert.equal(isValidReason('가 나 다 라 !!'), false);
  assert.equal(isValidReason('😀'.repeat(10)), false);
  assert.equal(isValidReason(' '.repeat(10)), false);
  assert.equal(isValidReason(null), false);
});

test('사유 글자 수는 문자·숫자만 센다', () => {
  assert.equal(reasonLetterCount('가 나!😀1'), 3);
});

test('사유 길이는 앞뒤 공백을 빼고 코드포인트로 200자까지다', () => {
  assert.equal(isValidReason('가'.repeat(REASON_MAX_LENGTH)), true);
  assert.equal(isValidReason('가'.repeat(REASON_MAX_LENGTH + 1)), false);
  assert.equal(isValidReason('가나다라마' + '😀'.repeat(REASON_MAX_LENGTH - 4)), false);
  assert.equal(isValidReason(`  ${'가'.repeat(REASON_MAX_LENGTH)}  `), true);
  assert.equal(isValidReason('가나다라마' + '😀'.repeat(REASON_MAX_LENGTH - 5)), true);
});
