import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ruleGroupOf,
  ruleTagOf,
  type UsedSeason,
} from '../src/pages/attendance-rules/model/ruleStatus';

const seasonsOf = (...statuses: UsedSeason['status'][]): UsedSeason[] =>
  statuses.map((status, index) => ({ id: index + 1, name: `반기 ${index + 1}`, status }));

test('진행 반기와 종료 반기가 함께 쓰는 규칙은 진행 묶음이고 진행 중이다', () => {
  const seasons = seasonsOf('ARCHIVED', 'ACTIVE');
  assert.equal(ruleGroupOf(seasons), 'ACTIVE');
  assert.equal(ruleTagOf(seasons), '진행 중');
});

test('예정 반기와 종료 반기가 함께 쓰는 규칙은 진행 예정 묶음이고 진행 완료다', () => {
  const seasons = seasonsOf('ARCHIVED', 'DRAFT');
  assert.equal(ruleGroupOf(seasons), 'DRAFT');
  assert.equal(ruleTagOf(seasons), '진행 완료');
});

test('예정 반기만 쓰는 규칙은 진행 예정 묶음이고 미진행이다', () => {
  const seasons = seasonsOf('DRAFT');
  assert.equal(ruleGroupOf(seasons), 'DRAFT');
  assert.equal(ruleTagOf(seasons), '미진행');
});

test('고른 반기가 없는 규칙은 묶음이 없고 미진행이다', () => {
  assert.equal(ruleGroupOf([]), null);
  assert.equal(ruleTagOf([]), '미진행');
});
