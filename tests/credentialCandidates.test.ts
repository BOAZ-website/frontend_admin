import assert from 'node:assert/strict';
import test from 'node:test';

import type { ClubMember } from '../src/entities/club-member/model/types';
import { matchesFilter, parseTerm } from '../src/pages/system-accounts/model/credentialCandidates';

const member = (id: string, name: string, term: number, status: ClubMember['status']) =>
  ({ id, name, term, track: 'ANALYSIS', status }) as ClubMember;

test('기수 칸은 "27"·"27기"를 숫자로 읽고, 비면 null, 숫자가 아니면 NaN이다', () => {
  assert.equal(parseTerm('27기'), 27);
  assert.equal(parseTerm(' 27 '), 27);
  assert.equal(parseTerm(''), null);
  assert.ok(Number.isNaN(parseTerm('스물')));
});

test('이름·부문은 일부만 맞아도 되고 기수는 같아야 한다', () => {
  const target = member('a', '홍길동', 27, 'ACTIVE');

  assert.ok(matchesFilter(target, { name: '길', term: null, track: '분' }));
  assert.ok(!matchesFilter(target, { name: '', term: 26, track: '' }));
});

test('28기 분석 회원은 부문 칸에 분석과 AI 어느 쪽을 적어도 찾힌다', () => {
  const target = member('b', '김철수', 28, 'ACTIVE');

  assert.ok(matchesFilter(target, { name: '', term: null, track: '분석' }));
  assert.ok(matchesFilter(target, { name: '', term: null, track: 'AI' }));
  assert.ok(matchesFilter(target, { name: '', term: null, track: 'ai' }));
  assert.ok(!matchesFilter(target, { name: '', term: null, track: '시각화' }));
});

test('27기 분석 회원도 같은 부문이라 AI로 찾힌다', () => {
  const target = member('c', '이영희', 27, 'ACTIVE');

  assert.ok(matchesFilter(target, { name: '', term: null, track: 'AI' }));
});
