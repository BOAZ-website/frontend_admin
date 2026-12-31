import assert from 'node:assert/strict';
import test from 'node:test';

import { applyAttendeePatch, attendeePatchOf } from '../src/entities/event/model/attendeePatch';
import type { AttendeeRecord } from '../src/entities/event/model/types';

function attendee(overrides: Partial<AttendeeRecord> = {}): AttendeeRecord {
  return {
    id: 'a1',
    eventId: 'e1',
    isExternal: false,
    name: '김서하',
    affiliation: '',
    email: '',
    phone: '',
    status: 'unmarked',
    checkedInAt: '-',
    customAnswers: { 기수: '28기', '뒤풀이 비용': '' },
    ...overrides,
  };
}

test('바뀐 칸만 부분 저장 본문에 담는다', () => {
  const before = attendee();
  assert.deepEqual(
    attendeePatchOf(before, { ...before, status: 'present', checkedInAt: '14:00' }),
    {
      status: 'present',
      checkedInAt: '14:00',
    },
  );
  // 추가 컬럼은 바뀐 키만
  assert.deepEqual(
    attendeePatchOf(before, {
      ...before,
      customAnswers: { ...before.customAnswers, '뒤풀이 비용': 'O' },
    }),
    { customAnswers: { '뒤풀이 비용': 'O' } },
  );
  assert.deepEqual(attendeePatchOf(before, before), {});
});

test('부분 저장 본문을 적용하면 보낸 칸만 바뀐다', () => {
  const base = attendee({ memo: '메모' });
  const next = applyAttendeePatch(base, { status: 'late', customAnswers: { '뒤풀이 비용': 'X' } });
  assert.equal(next.status, 'late');
  assert.equal(next.memo, '메모');
  assert.deepEqual(next.customAnswers, { 기수: '28기', '뒤풀이 비용': 'X' });
});
