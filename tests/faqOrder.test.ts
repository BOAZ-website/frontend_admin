import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyStep,
  changesOf,
  confirmBase,
  dropIndexOf,
  moveToIndex,
  saveStepsOf,
} from '../src/pages/content-faq/model/faqOrder';

const items = ['a', 'b', 'c', 'd'].map((id, index) => ({ id, orderNum: index + 1 }));
const order = (list: { id: string; orderNum: number }[]) =>
  list.map((item) => `${item.id}${item.orderNum}`).join(' ');

test('moves an item down to the given index and renumbers from 1', () => {
  assert.equal(order(moveToIndex(items, 'a', 2)), 'b1 c2 a3 d4');
});

test('moves an item up to the given index and renumbers from 1', () => {
  assert.equal(order(moveToIndex(items, 'd', 1)), 'a1 d2 b3 c4');
});

test('clamps the index to the top and bottom of the list', () => {
  assert.equal(order(moveToIndex(items, 'b', -1)), 'b1 a2 c3 d4');
  assert.equal(order(moveToIndex(items, 'b', 9)), 'a1 c2 d3 b4');
});

test('keeps the list when the id is missing', () => {
  assert.equal(order(moveToIndex(items, 'x', 0)), 'a1 b2 c3 d4');
});

test('drop index moves once the dragged row overlaps 30% of a neighbour', () => {
  // 나머지 줄 셋(높이 100), 끄는 줄은 원래 1번 자리(0부터)였고 높이 100.
  const rows = [
    { top: 0, height: 100 },
    { top: 200, height: 100 },
    { top: 300, height: 100 },
  ];
  assert.equal(dropIndexOf(rows, 1, 100, 200), 1);
  assert.equal(dropIndexOf(rows, 1, 125, 225), 1);
  assert.equal(dropIndexOf(rows, 1, 135, 235), 2);
  assert.equal(dropIndexOf(rows, 1, 75, 175), 1);
  assert.equal(dropIndexOf(rows, 1, 65, 165), 0);
});

const faq = (id: string, orderNum: number, question = id) => ({
  id,
  category: 'RECRUITMENT',
  question,
  answer: 'a',
  orderNum,
});
const counts = (c: ReturnType<typeof changesOf>) =>
  `+${c.created.length} ~${c.updated.length} -${c.deleted.length}`;

test('counts only the end result: rows shifted up by a deletion are not updates', () => {
  const saved = [faq('a', 1), faq('b', 2), faq('c', 3)];
  assert.equal(counts(changesOf(saved, [faq('b', 1), faq('c', 2)])), '+0 ~0 -1');
});

test('moving a row and moving it back is no change', () => {
  const saved = [faq('a', 1), faq('b', 2)];
  assert.equal(counts(changesOf(saved, [faq('a', 1), faq('b', 2)])), '+0 ~0 -0');
});

test('a real reorder or text edit counts as an update', () => {
  const saved = [faq('a', 1), faq('b', 2)];
  assert.equal(counts(changesOf(saved, [faq('b', 1), faq('a', 2)])), '+0 ~2 -0');
  assert.equal(counts(changesOf(saved, [faq('a', 1, 'new'), faq('b', 2)])), '+0 ~1 -0');
});

test('confirmBase는 다른 관리자가 추가·수정·삭제한 목록을 기준으로 받지 않는다', () => {
  const base = [faq('1', 1), faq('2', 2)];
  assert.deepEqual(confirmBase(base, null, [faq('2', 2), faq('1', 1)]), { base });
  assert.equal(confirmBase(base, null, [...base, faq('9', 3)]), null);
  assert.equal(confirmBase(base, null, [faq('1', 1, '고침'), faq('2', 2)]), null);
  assert.equal(confirmBase(base, null, [faq('1', 1)]), null);
});

test('confirmBase는 실패한 줄 알았지만 반영된 요청을 기준에 넣는다', () => {
  const base = [faq('1', 1)];
  const create = { kind: 'create', item: faq('new_1', 2, '새 질문') } as const;
  const applied = [faq('1', 1), faq('7', 2, '새 질문')];
  assert.deepEqual(confirmBase(base, create, applied), { base: applied, createdId: '7' });
  assert.deepEqual(confirmBase(base, create, base), { base });
  // 같은 자리에 다른 관리자가 등록한 FAQ를 내 것으로 보지 않는다.
  assert.equal(confirmBase(base, create, [faq('1', 1), faq('7', 2, '다른 질문')]), null);
  assert.deepEqual(confirmBase(base, { kind: 'delete', id: '1' }, []), {
    base: [],
    createdId: undefined,
  });
});

test('요청을 모두 반영하면 저장할 목록과 같아진다', () => {
  const base = [faq('1', 1), faq('2', 2), faq('3', 3)];
  const next = [faq('3', 1), faq('1', 2, '고침'), faq('new_1', 3)];
  const result = saveStepsOf(base, next).reduce<ReturnType<typeof faq>[]>(
    (items, step) => applyStep(items, step),
    base,
  );
  assert.ok(confirmBase(next, null, result));
});
