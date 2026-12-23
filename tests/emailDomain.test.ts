import assert from 'node:assert/strict';
import test from 'node:test';
import { emailDomainOf } from '../src/pages/recruiting-manage/model/emailDomain';

test('도메인은 대소문자를 가리지 않고 @ 뒤만 본다', () => {
  assert.equal(emailDomainOf('First.Last@Naver.COM'), 'naver.com');
  assert.equal(emailDomainOf('naver.com@gmail.com'), 'gmail.com');
});

test('한메일 주소는 다음으로 본다', () => {
  assert.equal(emailDomainOf('a@hanmail.net'), 'daum.net');
  assert.equal(emailDomainOf('a@daum.net'), 'daum.net');
});

test('@가 없거나 빈 문자열이면 빈 도메인이다', () => {
  assert.equal(emailDomainOf('naver.com'), '');
  assert.equal(emailDomainOf(''), '');
});

test('앞뒤 공백은 무시하고 도메인은 소문자로 본다', () => {
  assert.equal(emailDomainOf('  a@Gmail.COM  '), 'gmail.com');
  assert.equal(emailDomainOf('a@HANMAIL.NET'), 'daum.net');
});
