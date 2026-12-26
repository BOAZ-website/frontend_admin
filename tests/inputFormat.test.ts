import assert from 'node:assert/strict';
import test from 'node:test';

import {
  COHORT_ERROR,
  EMAIL_ERROR,
  EMAIL_MAX_LENGTH,
  formatPhone,
  PASSWORD_ERROR,
  PHONE_ERROR,
  phoneMatches,
  positiveIntOf,
  stripHyphens,
  validateCohort,
  validateEmail,
  validatePassword,
  validatePhone,
} from '../src/shared/lib/inputFormat';
import { isPhoneLabel, normalizeAnswer } from '../src/pages/attendance-events/model/phoneColumn';

test('비밀번호: 8자 이상이고 영문·숫자·!@#$%^&* 각 1개 이상이면 통과한다', () => {
  assert.equal(validatePassword('abcd123!'), null);
  assert.equal(validatePassword('a1!aaaaaaaaaaaaaaaaaaaaaaaaaaaa'), null);
  // 허용 목록 밖의 다른 특수문자·공백은 함께 있어도 된다(백엔드와 같다).
  assert.equal(validatePassword('abc 123!~'), null);
  assert.equal(validatePassword(' abcd12!'), null);
});

test('비밀번호: 경계와 빠진 종류는 같은 문구로 거절한다', () => {
  for (const value of [
    '',
    'abc123!', // 7자
    'abcdefg1', // 특수문자 없음
    'abcdefg!', // 숫자 없음
    '1234567!', // 영문 없음
    'abcd123~', // 허용 목록 밖의 특수문자뿐
  ]) {
    assert.equal(validatePassword(value), PASSWORD_ERROR, value);
  }
});

test('이메일: 백엔드 정규식과 255자 제한', () => {
  assert.equal(validateEmail('boaz@example.com'), null);
  assert.equal(validateEmail('a+b_c.d-e@sub.example.co.kr'), null);
  // 백엔드는 @ 뒤 점을 요구하지 않는다.
  assert.equal(validateEmail('boaz@localhost'), null);
  for (const value of ['', 'boaz', 'boaz@', '@example.com', 'bo az@example.com', 'a@b@c.com']) {
    assert.equal(validateEmail(value), EMAIL_ERROR, value);
  }
  const local = 'a'.repeat(EMAIL_MAX_LENGTH - '@b.c'.length);
  assert.equal(validateEmail(`${local}@b.c`), null);
  assert.equal(validateEmail(`${local}a@b.c`), EMAIL_ERROR);
});

test('전화번호: 01로 시작하는 숫자 10~11자리만, 하이픈은 거절한다', () => {
  assert.equal(validatePhone('01012345678'), null);
  assert.equal(validatePhone('0101234567'), null);
  for (const value of [
    '',
    '010-1234-5678',
    '010123456',
    '010123456789',
    '02012345678',
    '0101234567a',
  ]) {
    assert.equal(validatePhone(value), PHONE_ERROR, value);
  }
});

test('기수: 1 이상의 안전한 정수', () => {
  assert.equal(validateCohort('1'), null);
  assert.equal(validateCohort('28'), null);
  assert.equal(validateCohort('9007199254740991'), null);
  for (const value of [
    '',
    '0',
    '-1',
    '1.5',
    '2a',
    ' 2',
    '99999999999999999999',
    '9007199254740993',
  ]) {
    assert.equal(validateCohort(value), COHORT_ERROR, value);
  }
});

test('formatPhone: 11자리 3-4-4, 10자리 3-3-4, 형식 밖은 그대로', () => {
  assert.equal(formatPhone('01012345678'), '010-1234-5678');
  assert.equal(formatPhone('0101234567'), '010-123-4567');
  assert.equal(formatPhone('010-1234-5678'), '010-1234-5678');
  assert.equal(formatPhone(' 01012345678 '), '010-1234-5678');
  assert.equal(formatPhone('02-123-4567'), '02-123-4567');
  assert.equal(formatPhone(''), '');
});

test('phoneMatches: 하이픈이 있든 없든 찾고, 빈 검색어는 찾지 않는다', () => {
  assert.equal(stripHyphens('010-1234-5678'), '01012345678');
  assert.equal(stripHyphens('010 1234.5678'), '01012345678');
  assert.equal(phoneMatches('01012345678', '010-1234'), true);
  assert.equal(phoneMatches('01012345678', '12345678'), true);
  assert.equal(phoneMatches('010-1234-5678', '1234-5678'), true);
  assert.equal(phoneMatches('01012345678', '9999'), false);
  assert.equal(phoneMatches('01012345678', ' '), false);
});

test('isPhoneLabel: 전화번호를 뜻하는 말로 끝나는 열 이름만 참이고 "연락 방법" 같은 열은 아니다', () => {
  for (const label of [
    '연락처',
    '전화번호',
    ' 연락처 ',
    '연락처(필수)',
    '휴대폰 번호',
    'Phone',
    '비상연락처',
    '보호자 연락처',
    '참석자 전화번호',
    '전화번호1',
    '연락처 2',
    '휴대전화(본인)',
    'Mobile',
    'Tel',
  ]) {
    assert.equal(isPhoneLabel(label), true, label);
  }
  for (const label of [
    '연락 방법',
    '연락 가능 시간',
    '사전 연락',
    '연락처 수신 동의',
    '전화 수신 여부',
    '이메일',
    'Hotel',
    '',
  ]) {
    assert.equal(isPhoneLabel(label), false, label);
  }
});

test('normalizeAnswer: 열 순서와 관계없이 전화번호 열만 하이픈을 지우고 "연락 방법" 답은 그대로 둔다', () => {
  const rows = [
    { headers: ['연락처', '연락 방법'], values: ['010-0000-0001', '카카오톡-오픈채팅'] },
    { headers: ['연락 방법', '연락처'], values: ['카카오톡-오픈채팅', '010-0000-0001'] },
  ];
  for (const { headers, values } of rows) {
    const stored = Object.fromEntries(headers.map((h, i) => [h, normalizeAnswer(h, values[i])]));
    assert.deepEqual(stored, { 연락처: '01000000001', '연락 방법': '카카오톡-오픈채팅' });
  }
});

test('주소·쿼리의 양의 정수는 숫자 글자만 받는다', () => {
  assert.equal(positiveIntOf('1'), 1);
  assert.equal(positiveIntOf('120'), 120);
  for (const value of ['', '0', '-1', '01', '1.0', '1e2', '0x10', ' 1', '99999999999999999999']) {
    assert.equal(positiveIntOf(value), null, `'${value}'`);
  }
  assert.equal(positiveIntOf(null), null);
  assert.equal(positiveIntOf(undefined), null);
});
