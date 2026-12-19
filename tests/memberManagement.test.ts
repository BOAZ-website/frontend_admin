import assert from 'node:assert/strict';
import test from 'node:test';

import type { ClubMember } from '../src/entities/club-member/model/types';
import {
  filterClubMembers,
  isInSheet,
  NOT_OPERATOR,
  termScopeOfSheet,
} from '../src/pages/member-management/model/memberManagement';

const ALL_FILTER = { query: '', term: 'ALL', track: 'ALL', status: 'ALL' } as const;

const MEMBERS: ClubMember[] = [
  {
    id: 'member-1',
    name: '김보아',
    email: 'boa@example.com',
    phone: '010-1111-1111',
    university: '서울대학교',
    major: '통계학과',
    term: 30,
    track: 'ANALYSIS',
    status: 'ACTIVE',
    role: 'MEMBER',
  },
  {
    id: 'member-2',
    name: '이즈',
    email: 'viz@example.com',
    phone: '010-2222-2222',
    university: '',
    major: '',
    term: 29,
    track: 'VISUALIZATION',
    status: 'COMPLETED',
    role: 'MEMBER',
  },
  {
    id: 'member-3',
    name: '박엔지',
    email: 'engineer@example.com',
    phone: '010-3333-3333',
    university: '연세대학교',
    major: '컴퓨터과학과',
    term: 30,
    track: 'ENGINEERING',
    status: 'ACTIVE',
    role: 'OPERATOR',
  },
];

test('이름과 이메일을 검색하고 기수·부문·상태 필터를 함께 적용한다', () => {
  assert.deepEqual(
    filterClubMembers(MEMBERS, {
      query: 'engineer',
      term: 30,
      track: 'ENGINEERING',
      status: 'ACTIVE',
    }).map((member) => member.id),
    ['member-3'],
  );

  assert.deepEqual(
    filterClubMembers(MEMBERS, {
      query: '김보아',
      term: 'ALL',
      track: 'ALL',
      status: 'ALL',
    }).map((member) => member.id),
    ['member-1'],
  );
});

test('동명이인은 화면에 보이는 이름(이름+구분값)으로도 찾고, 원래 이름으로도 찾는다', () => {
  const twins = [
    { ...MEMBERS[0], id: 'twin-98', nameSuffix: '98' },
    { ...MEMBERS[0], id: 'twin-99', nameSuffix: '99' },
  ];
  const ids = (query: string) =>
    filterClubMembers(twins, { ...ALL_FILTER, query }).map((member) => member.id);

  assert.deepEqual(ids('김보아98'), ['twin-98']);
  assert.deepEqual(ids('김보아'), ['twin-98', 'twin-99']);
});

test('필터 결과는 원본을 바꾸지 않고, 정렬하지 않아 서버가 준 순서를 그대로 둔다', () => {
  const originalIds = MEMBERS.map((member) => member.id);
  const result = filterClubMembers(MEMBERS, {
    query: '',
    term: 'ALL',
    track: 'ALL',
    status: 'ALL',
  });

  assert.deepEqual(
    result.map((member) => member.id),
    ['member-1', 'member-2', 'member-3'],
  );
  assert.deepEqual(
    MEMBERS.map((member) => member.id),
    originalIds,
  );
});

test('운영진 필터로 팀별 운영진이나 운영진이 아닌 동아리원을 고르고, 없으면 전체로 본다', () => {
  const members = MEMBERS.map((member) => ({
    ...member,
    operatorTeam: member.id === 'member-3' ? '운영지원팀' : null,
    leaderTeams: null,
    hostUsernames: null,
  }));
  const base = { query: '', term: 'ALL', track: 'ALL', status: 'ALL' } as const;

  assert.deepEqual(
    filterClubMembers(members, { ...base, operator: '운영지원팀' }).map((member) => member.id),
    ['member-3'],
  );
  assert.deepEqual(
    filterClubMembers(members, { ...base, operator: NOT_OPERATOR }).map((member) => member.id),
    ['member-1', 'member-2'],
  );
  assert.equal(filterClubMembers(members, base).length, members.length);
});

test('부문 명단은 그 부문에서 탈동하지 않은 사람, 탈동 명단은 부문과 관계없이 탈동한 사람이다', () => {
  const withdrawn: ClubMember = { ...MEMBERS[0], id: 'member-4', status: 'WITHDRAWN' };
  const members = [...MEMBERS, withdrawn];
  const idsOf = (sheet: 'active' | 'completed' | 'analysis' | 'engineering' | 'withdrawn') =>
    filterClubMembers(members, { ...ALL_FILTER, sheet }).map((member) => member.id);

  assert.deepEqual(idsOf('analysis'), ['member-1']);
  assert.deepEqual(idsOf('engineering'), ['member-3']);
  assert.deepEqual(idsOf('withdrawn'), ['member-4']);
  // 활동기수·수료기수 목록은 부문과 관계없이 그 활동 상태인 사람이다.
  assert.deepEqual(idsOf('active'), ['member-1', 'member-3']);
  assert.deepEqual(idsOf('completed'), ['member-2']);
});

test('기수 페이지 읽기 조건: 활동·수료 목록은 status, 부문 명단은 track, 탈동 명단과 닫힌 상태는 null이다', () => {
  assert.deepEqual(termScopeOfSheet('active'), { status: 'ACTIVE' });
  assert.deepEqual(termScopeOfSheet('completed'), { status: 'COMPLETED' });
  assert.deepEqual(termScopeOfSheet('analysis'), { track: 'ANALYSIS' });
  assert.deepEqual(termScopeOfSheet('visualization'), { track: 'VISUALIZATION' });
  assert.deepEqual(termScopeOfSheet('engineering'), { track: 'ENGINEERING' });
  assert.equal(termScopeOfSheet('withdrawn'), null);
  assert.equal(termScopeOfSheet(null), null);
});

test('미수료는 탈동 명단에 함께 나오고, 부문 명단에는 나오지 않는다', () => {
  const member = { ...MEMBERS[0], status: 'NOT_COMPLETED' } as const;

  assert.ok(isInSheet(member, 'withdrawn'));
  assert.ok(!isInSheet(member, 'analysis'));
});

test('검색어에 전화번호를 하이픈을 넣어도 빼도 쓸 수 있다(저장은 숫자만)', () => {
  const stored = MEMBERS.map((member) => ({ ...member, phone: member.phone.replace(/-/g, '') }));
  const byQuery = (query: string) =>
    filterClubMembers(stored, { ...ALL_FILTER, query }).map((member) => member.id);

  assert.deepEqual(byQuery('010-1111-1111'), ['member-1']);
  assert.deepEqual(byQuery('01011111111'), ['member-1']);
  assert.deepEqual(byQuery('1111-1111'), ['member-1']);
});
