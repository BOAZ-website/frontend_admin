import assert from 'node:assert/strict';
import test from 'node:test';

import {
  NameSuffixConflict,
  resolveNameSuffix,
  suffixOf,
} from '../src/entities/club-member/model/nameSuffix';

const other = (id: string, birthDate: string | null, nameSuffix: string | null = null) => ({
  id,
  birthDate,
  nameSuffix,
});

test('구분값은 출생연도 끝 두 자리다', () => {
  assert.equal(suffixOf('1998-03-15'), '98');
  assert.equal(suffixOf('2001-01-01'), '01');
  assert.equal(suffixOf(null), null);
});

test('동명이인이 없으면 구분값을 붙이지 않는다', () => {
  const result = resolveNameSuffix(null, '1998-03-15', false, []);
  assert.equal(result.suffix, null);
  assert.equal(result.assign.size, 0);
});

test('동명이인이 생기면 대상과 구분값이 없던 회원 모두에게 붙인다', () => {
  const result = resolveNameSuffix(null, '1998-03-15', false, [other('u2', '1999-07-01')]);
  assert.equal(result.suffix, '98');
  assert.deepEqual([...result.assign], [['u2', '99']]);
});

test('대상의 생년월일이 없으면 거부한다', () => {
  assert.throws(
    () => resolveNameSuffix(null, null, false, [other('u2', '1999-07-01')]),
    NameSuffixConflict,
  );
});

test('구분값이 없는 동명이인의 생년월일이 없으면 거부한다', () => {
  assert.throws(
    () => resolveNameSuffix(null, '1998-03-15', false, [other('u2', null)]),
    NameSuffixConflict,
  );
});

test('구분값이 겹치면 거부한다', () => {
  assert.throws(
    () => resolveNameSuffix(null, '1998-03-15', false, [other('u2', '1998-11-30')]),
    NameSuffixConflict,
  );
  assert.throws(
    () => resolveNameSuffix(null, '1998-03-15', false, [other('u2', null, '98')]),
    NameSuffixConflict,
  );
});

test('생년월일을 고치지 않았으면 기존 구분값을 둔다', () => {
  const result = resolveNameSuffix('97', '1998-03-15', false, [other('u2', '1999-07-01', '99')]);
  assert.equal(result.suffix, '97');
  assert.equal(result.assign.size, 0);
  assert.equal(resolveNameSuffix('97', null, true, []).suffix, '97');
});

test('생년월일을 고치면 구분값도 고친다', () => {
  assert.equal(resolveNameSuffix('97', '1998-03-15', true, []).suffix, '98');
  const result = resolveNameSuffix('97', '1998-03-15', true, [other('u2', '1999-07-01', '99')]);
  assert.equal(result.suffix, '98');
});
