import assert from 'node:assert/strict';
import test from 'node:test';

import { memberWriteBlockReasonOf } from '../src/entities/club-member/model/memberWriteBlock';

const ACTIVE_ONLY = ['MEMBER_ACTIVE_WRITE'];
const ALL_ONLY = ['MEMBER_ALL_WRITE'];

test('활동기수가 걸리면 활동 기수 권한, 아니면 전체 기수 권한을 보고 서로 대신하지 않는다', () => {
  assert.equal(memberWriteBlockReasonOf(ACTIVE_ONLY, 'ACTIVE'), null);
  assert.equal(memberWriteBlockReasonOf(ACTIVE_ONLY, 'COMPLETED', 'ACTIVE'), null);
  assert.equal(memberWriteBlockReasonOf(ALL_ONLY, 'WITHDRAWN', 'COMPLETED'), null);

  assert.match(memberWriteBlockReasonOf(ACTIVE_ONLY, 'COMPLETED') ?? '', /전체 기수 목록 CUD/);
  assert.match(memberWriteBlockReasonOf(ALL_ONLY, 'ACTIVE', 'COMPLETED') ?? '', /활동 기수 목록/);
  assert.match(memberWriteBlockReasonOf(ALL_ONLY, 'COMPLETED', 'ACTIVE') ?? '', /활동 기수 목록/);
});

test('권한이 하나도 없으면 막고, 권한을 아직 읽지 못했으면 막지 않는다', () => {
  assert.notEqual(memberWriteBlockReasonOf([], 'ACTIVE'), null);
  assert.notEqual(memberWriteBlockReasonOf([], 'COMPLETED'), null);
  assert.equal(memberWriteBlockReasonOf(null, 'ACTIVE'), null);
  assert.equal(memberWriteBlockReasonOf(undefined, 'COMPLETED'), null);
});
