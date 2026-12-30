import assert from 'node:assert/strict';
import test from 'node:test';

import { scoreText } from '../src/entities/attendance/model/scoreText';

test('점수는 부호를 붙이고, 0은 부호 없이, 읽지 못한 점수는 -로 적는다', () => {
  assert.equal(scoreText(3), '+3');
  assert.equal(scoreText(2.5), '+2.5');
  assert.equal(scoreText(-1), '-1');
  assert.equal(scoreText(-0.25), '-0.25');
  assert.equal(scoreText(0), '0');
  assert.equal(scoreText(-0), '0');
  assert.equal(scoreText(null), '-');
});

test('단위는 숫자 뒤에만 붙인다', () => {
  assert.equal(scoreText(2.5, '점'), '+2.5점');
  assert.equal(scoreText(0, '점'), '0점');
  assert.equal(scoreText(null, '점'), '-');
});
