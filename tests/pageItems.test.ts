import assert from 'node:assert/strict';
import test from 'node:test';

import { pageItems } from '../src/shared/ui/pageItems';

test('쪽이 5쪽 이하면 번호를 모두 보인다', () => {
  assert.deepEqual(pageItems(1, 1), [1]);
  assert.deepEqual(pageItems(3, 5), [1, 2, 3, 4, 5]);
});

test('앞쪽이면 1~3쪽, …, 마지막 쪽을 보인다', () => {
  assert.deepEqual(pageItems(1, 99), [1, 2, 3, 'gap', 99]);
  assert.deepEqual(pageItems(3, 99), [1, 2, 3, 'gap', 99]);
});

test('가운데면 첫 쪽, …, 지금 쪽, …, 마지막 쪽을 보인다', () => {
  assert.deepEqual(pageItems(4, 99), [1, 'gap', 4, 'gap', 99]);
  assert.deepEqual(pageItems(50, 99), [1, 'gap', 50, 'gap', 99]);
  assert.deepEqual(pageItems(96, 99), [1, 'gap', 96, 'gap', 99]);
});

test('뒤쪽이면 첫 쪽, …, 마지막 3쪽을 보인다', () => {
  assert.deepEqual(pageItems(97, 99), [1, 'gap', 97, 98, 99]);
  assert.deepEqual(pageItems(99, 99), [1, 'gap', 97, 98, 99]);
});

test('어느 쪽이든 5칸을 넘지 않고, 지금 쪽이 있고, …은 쪽을 둘 이상 가린다', () => {
  for (const last of [6, 7, 30]) {
    for (let current = 1; current <= last; current += 1) {
      const items = pageItems(current, last);
      const label = `${last}쪽 중 ${current}쪽: ${items.join(' ')}`;
      assert.ok(items.length <= 5, label);
      assert.ok(items.includes(current), label);
      assert.equal(items[0], 1, label);
      assert.equal(items.at(-1), last, label);
      items.forEach((item, index) => {
        if (item !== 'gap') return;
        const before = items[index - 1] as number;
        const after = items[index + 1] as number;
        assert.ok(after - before - 1 >= 2, label);
      });
    }
  }
});

test('쪽 수나 지금 쪽이 범위 밖이면 1~마지막 쪽으로 맞춰 보인다', () => {
  assert.deepEqual(pageItems(1, 0), [1]);
  assert.deepEqual(pageItems(0, 99), [1, 2, 3, 'gap', 99]);
  assert.deepEqual(pageItems(200, 99), [1, 'gap', 97, 98, 99]);
});
