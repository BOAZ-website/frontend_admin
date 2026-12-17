import assert from 'node:assert/strict';
import test from 'node:test';

import { waitForStartup } from '../src/app/startup';

test('초기화가 끝나지 않으면 제한 시간 뒤에 reject한다', async () => {
  await assert.rejects(
    waitForStartup(() => new Promise<void>(() => {}), 10),
    /대기 시간을 초과/,
  );
});

test('초기화 성공과 실패를 호출자에게 전달한다', async () => {
  await waitForStartup(async () => {}, 100);
  await assert.rejects(
    waitForStartup(async () => {
      throw new Error('시작 실패');
    }, 100),
    /시작 실패/,
  );
});
