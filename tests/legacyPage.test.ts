import assert from 'node:assert/strict';
import test from 'node:test';

import { currentHash } from '../src/app/legacyPage';

test('예전 화면 이름을 지금 이름으로 바꾸고 화면 안 위치는 그대로 둔다', () => {
  assert.equal(currentHash('#content-archive'), 'content-archive-project');
  assert.equal(currentHash('#evaluation-my'), 'evaluation-analysis');
  assert.equal(currentHash('#system-permissions/22'), 'system-accounts/22');
  assert.equal(currentHash('#system-members/member/71'), 'system-members/member/71');
  assert.equal(currentHash('#content-archive-blog'), 'content-archive-blog');
  assert.equal(currentHash('#constructor'), 'constructor');
  assert.equal(currentHash(''), '');
});
