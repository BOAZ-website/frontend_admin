import assert from 'node:assert/strict';
import test from 'node:test';

import {
  memberCreateBody,
  memberUpdateChanges,
  type MemberWriteFields,
} from '../src/entities/club-member/model/memberRequest';

const member: MemberWriteFields = {
  name: '김민수',
  term: 26,
  track: 'ANALYSIS',
  status: 'COMPLETED',
  phone: '01000000000',
  email: 'name@example.com',
  birthDate: '1998-03-15',
  university: '',
  major: '통계학과',
};

test('등록 요청은 명세 이름(snake_case)으로 바꾸고 빈 선택 칸은 보내지 않는다', () => {
  assert.deepEqual(memberCreateBody(member), {
    name: '김민수',
    term: 26,
    track: 'ANALYSIS',
    status: 'COMPLETED',
    phone: '01000000000',
    email: 'name@example.com',
    birth_date: '1998-03-15',
    major: '통계학과',
  });
});

test('수정 요청은 바꾼 칸만 담고, 지운 선택 칸은 null, 바꾼 칸이 없으면 빈 객체다', () => {
  assert.deepEqual(memberUpdateChanges(member, member), {});
  assert.deepEqual(
    memberUpdateChanges(member, {
      ...member,
      status: 'WITHDRAWN',
      major: '',
      university: '예시대학교',
      birthDate: '1999-01-01',
    }),
    { status: 'WITHDRAWN', birth_date: '1999-01-01', university: '예시대학교', major: null },
  );
});
