import assert from 'node:assert/strict';
import test from 'node:test';

import { ApiError } from '../src/shared/api/apiError';
import { alertApiError } from '../src/shared/lib/alertApiError';
import { formatApiError } from '../src/shared/lib/formatApiError';

test('alertApiError는 formatApiError 결과를 window.alert로 보인다', () => {
  const alerts: string[] = [];
  globalThis.window = { alert: (message: string) => alerts.push(message) } as unknown as Window &
    typeof globalThis;
  const error = new ApiError(409, 'SEMESTER_LOCKED', '이미 확정된 반기입니다.');

  alertApiError(error);

  assert.deepEqual(alerts, [formatApiError(error)]);
});
