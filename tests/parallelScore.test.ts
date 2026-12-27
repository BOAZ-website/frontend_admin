import assert from 'node:assert/strict';
import test from 'node:test';

import { parallelRuleKey } from '../src/entities/score-rule/model/parallelScore';

const A = true;
const P = false;

test('병행 결석 초과는 연속 4주 또는 총 6회부터이고 포기보다 먼저 적용한다', () => {
  assert.equal(parallelRuleKey([A, A, A, P, A, A], null, false), null);
  assert.equal(parallelRuleKey([A, A, A, A], null, false), 'PARALLEL_ABSENCE');
  assert.equal(parallelRuleKey([A, A, P, A, A, P, A, A], null, false), 'PARALLEL_ABSENCE');
  assert.equal(parallelRuleKey([A, A, A, A], 'GIVE_UP', true), 'PARALLEL_ABSENCE');
});

test('포기는 감점, 불가항력 포기는 0점, 완료 가점은 반기를 마감한 뒤에만 준다', () => {
  assert.equal(parallelRuleKey([P, A], 'GIVE_UP', false), 'PARALLEL_QUIT');
  assert.equal(parallelRuleKey([A, A, A, A, A, A], 'FORCE_MAJEURE', true), null);
  assert.equal(parallelRuleKey([P, P], null, false), null);
  assert.equal(parallelRuleKey([P, P], null, true), 'PARALLEL_COMPLETE');
});
