import assert from 'node:assert/strict';
import test from 'node:test';

import { fetchMyAccountDetail } from '../src/entities/admin-account/api/adminAccountApi';
import { ApiError } from '../src/shared/api/apiError';
import { api } from '../src/shared/api/client';

test('본인 계정 상세는 403만 null이고 그 밖의 실패는 던진다', async (t) => {
  let status = 403;
  t.mock.method(api, 'get', () => Promise.reject(new ApiError(status, 'X', '읽기 실패')));
  assert.equal(await fetchMyAccountDetail(1), null);
  status = 500;
  await assert.rejects(fetchMyAccountDetail(1), { status: 500 });
});
