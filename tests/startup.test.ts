import assert from 'node:assert/strict';
import test from 'node:test';

import { waitForStartup } from '../src/app/startup';

test('초기화가 끝나지 않아도 제한 시간이 지나면 화면 렌더링 단계로 진행한다', async () => {
  let rendered = false;
  await waitForStartup(() => new Promise<void>(() => {}), 10)
    .catch((error: unknown) => {
      assert.match(String(error), /대기 시간을 초과/);
    })
    .finally(() => {
      rendered = true;
    });
  assert.equal(rendered, true);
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
