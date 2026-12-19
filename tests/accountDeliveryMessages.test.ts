import assert from 'node:assert/strict';
import test from 'node:test';

import { buildAccountDelivery } from '../src/features/account-delivery/model/accountDeliveryMessages';

const BASE = { name: '홍길동', username: 'boaz_hong', password: 'Boaz!2027' };

const HOST = { ...BASE, generation: '27기', track: '분석', groupType: 'BASE' };

test('전달문은 자리에 값을 채운다', () => {
  const { title, text } = buildAccountDelivery('hostIssue', { ...HOST, teamName: 'A조' });
  assert.equal(title, '27기 분석 홍길동');
  assert.ok(text.includes('• 담당 구분: [BASE] A조'));
  assert.ok(text.includes('• 로그인 아이디: boaz_hong'));
  assert.ok(text.includes('• 초기 비밀번호: Boaz!2027'));
  assert.ok(!text.includes('{'));
});

test('값이 null이거나 빈 문자열인 자리가 든 줄은 통째로 빠진다', () => {
  for (const empty of [null, undefined, '', '  ']) {
    const { text } = buildAccountDelivery('hostIssue', { ...HOST, teamName: empty });
    assert.ok(!text.includes('• 담당 구분:'), `teamName=${JSON.stringify(empty)}`);
    // 다른 줄은 그대로 남는다.
    assert.ok(text.includes('• 로그인 아이디: boaz_hong'));
    assert.ok(text.includes('• 초기 비밀번호: Boaz!2027'));
  }
});

test('계정 발급 전달문의 아이디 줄은 아이디로 끝난다', () => {
  const { text } = buildAccountDelivery('issue', BASE);

  assert.ok(text.split('\n').includes('• 로그인 아이디: boaz_hong'));
});
