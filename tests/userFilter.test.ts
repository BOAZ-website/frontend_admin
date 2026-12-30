import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addMembers,
  applyMemberSelectionChanges,
  diffMemberSelection,
  filterUsers,
  findLeader,
  toggleLeader,
  toggleMember,
  type MemberSelection,
} from '../src/entities/user/model/lib';
import type { UserProfile } from '../src/entities/user/model/types';

const users: UserProfile[] = [
  { id: 1, name: '남민서', term: 26, track: 'ANALYSIS' },
  { id: 2, name: '문지훈', term: 27, track: 'VISUALIZATION' },
  { id: 3, name: '고준서', term: 27, track: 'ANALYSIS' },
];

test('필터가 모두 비어 있으면 전체를 기수·부문·이름 순으로 반환한다', () => {
  const result = filterUsers(users, { terms: [], tracks: [], keyword: '' });
  assert.deepEqual(
    result.map((u) => u.id),
    [1, 3, 2],
  );
});

test('기수와 부문을 함께 지정하면 교집합만 반환한다', () => {
  const result = filterUsers(users, { terms: [27], tracks: ['ANALYSIS'], keyword: '' });
  assert.deepEqual(
    result.map((u) => u.id),
    [3],
  );
});

test('이름 키워드로 추가로 좁힌다', () => {
  const result = filterUsers(users, { terms: [], tracks: [], keyword: '문지' });
  assert.deepEqual(
    result.map((u) => u.id),
    [2],
  );
});

test('원본 배열을 변경하지 않는다', () => {
  const copy = [...users];
  filterUsers(users, { terms: [], tracks: [], keyword: '' });
  assert.deepEqual(users, copy);
});

const [a, b] = users;
const empty: MemberSelection = { members: [], leaderId: null };

test('스터디장으로 지정하면 스터디원에도 자동 포함된다', () => {
  const next = toggleLeader(empty, a);
  assert.deepEqual(
    next.members.map((m) => m.id),
    [1],
  );
  assert.equal(next.leaderId, 1);
});

test('스터디장은 1명만 지정된다', () => {
  const next = toggleLeader(toggleLeader(empty, a), b);
  assert.equal(next.leaderId, 2);
  assert.deepEqual(
    next.members.map((m) => m.id),
    [1, 2],
  );
});

test('스터디장을 스터디원에서 빼면 스터디장 지정도 해제된다', () => {
  const next = toggleMember(toggleLeader(empty, a), a);
  assert.deepEqual(next, { members: [], leaderId: null });
});

test('결과 전체 선택은 이미 선택된 회원을 중복 추가하지 않는다', () => {
  const next = addMembers(toggleMember(empty, a), users);
  assert.equal(next.members.length, 3);
  assert.equal(findLeader(toggleLeader(next, b))?.id, 2);
});

test('같은 기수 안에서 부문은 분석 → 시각화 → 엔지니어링 순이다(코드 글자순이 아님)', () => {
  const sameTerm: UserProfile[] = [
    { id: 5, name: '가', term: 27, track: 'ENGINEERING' },
    { id: 6, name: '가', term: 27, track: 'VISUALIZATION' },
    { id: 4, name: '가', term: 27, track: 'ANALYSIS' },
  ];
  assert.deepEqual(
    filterUsers(sameTerm, { terms: [], tracks: [], keyword: '' }).map((user) => user.id),
    [4, 6, 5],
  );
});

test('바꾼 내용만 최신 명단에 적용해 그사이 다른 관리자가 바꾼 스터디원을 되돌리지 않는다', () => {
  const user = (id: number): UserProfile => ({
    id,
    name: `회원${id}`,
    term: 27,
    track: 'ANALYSIS',
  });
  const selection = (ids: number[], leaderId: number | null): MemberSelection => ({
    members: ids.map(user),
    leaderId,
  });
  const apply = (saved: MemberSelection, next: MemberSelection, latest: MemberSelection) => {
    const changes = diffMemberSelection(saved, next);
    const result = applyMemberSelectionChanges(latest, changes);
    return { ids: result.members.map((m) => m.id), leaderId: result.leaderId };
  };
  const saved = selection([1, 2, 3], 1);

  // 나는 3을 빼고 4를 넣었고, 다른 관리자는 2를 빼고 5를 넣고 스터디장을 5로 바꿨다.
  assert.deepEqual(apply(saved, selection([1, 2, 4], 1), selection([1, 3, 5], 5)), {
    ids: [1, 5, 4],
    leaderId: 5,
  });
  // 같은 회원을 둘 다 넣어도 한 번만 들어간다.
  assert.deepEqual(apply(saved, selection([1, 2, 3, 4], 1), selection([1, 2, 3, 4], 1)), {
    ids: [1, 2, 3, 4],
    leaderId: 1,
  });
  // 내가 고른 스터디장은 유지하고, 그 회원이 명단에서 빠졌으면 다시 고르게 비운다.
  assert.equal(apply(saved, selection([1, 2, 3], 2), selection([1, 2, 5], 1)).leaderId, 2);
  assert.equal(apply(saved, selection([1, 2, 3], 2), selection([1, 3], 1)).leaderId, null);
  // 다른 관리자가 새로 정한 스터디장을 내가 뺐으면 지정을 비운다.
  assert.equal(apply(saved, selection([1, 2], 1), selection([1, 2, 3], 3)).leaderId, null);
  // 스터디장이 회원 목록에 없어도 다른 스터디원을 바꿀 때 지정이 풀리지 않는다.
  assert.equal(apply(selection([1], 9), selection([1, 2], 9), selection([1], 9)).leaderId, 9);

  // 저장이 일부만 성공했으면 이미 반영된 변경은 빠지고 남은 변경만 남는다.
  const changes = diffMemberSelection(saved, selection([1, 2, 4], 2));
  const latest = selection([1, 2, 3, 4], 2);
  assert.deepEqual(diffMemberSelection(latest, applyMemberSelectionChanges(latest, changes)), {
    added: [],
    removedIds: [3],
    leaderId: undefined,
  });
});
