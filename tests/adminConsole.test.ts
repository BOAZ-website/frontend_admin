import assert from 'node:assert/strict';
import test from 'node:test';

import {
  keepUnread,
  type AdminConsoleData,
} from '../src/pages/system-accounts/model/useAdminConsole';

const dataOf = (patch: object) =>
  ({
    me: {},
    myDetail: null,
    catalog: null,
    accounts: [],
    holders: null,
    auxiliaryError: null,
    ...patch,
  }) as unknown as AdminConsoleData;

test('보조 값을 다시 읽지 못하면 전에 읽은 값을 두고, 새로 읽은 값은 바꾼다', () => {
  const previous = dataOf({ catalog: 'old', holders: ['old'] });
  const failed = dataOf({ catalog: 'new', auxiliaryError: new Error('x') });

  assert.equal(keepUnread(failed, null), failed);
  const kept = keepUnread(failed, previous);
  assert.equal(kept.catalog, 'new');
  assert.deepEqual(kept.holders, ['old']);
  assert.equal(kept.auxiliaryError, failed.auxiliaryError);
  // 목록을 볼 권한이 없어졌으면 전에 읽은 보유자를 남기지 않는다.
  assert.equal(keepUnread({ ...failed, accounts: null }, previous).holders, null);
  // 모두 읽었으면 전 값을 섞지 않는다.
  const complete = dataOf({});
  assert.equal(keepUnread(complete, previous), complete);
});
