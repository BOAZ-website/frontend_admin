import assert from 'node:assert/strict';
import test from 'node:test';

import type { AttendanceEvent, AttendeeRecord } from '../src/entities/event/model/types';
import { buildEventRosterCsv } from '../src/pages/attendance-events/model/rosterExport';

const event = {
  id: 'e1',
  title: '행사',
  attendanceFormat: 'GENERAL',
  customFields: [
    { id: 'f1', label: '전화번호', type: 'PHONE', isRequired: false, target: 'ALL' },
    { id: 'f2', label: '소속', type: 'TEXT', isRequired: false, target: 'ALL' },
  ],
} as unknown as AttendanceEvent;

const attendee = (overrides: Partial<AttendeeRecord>): AttendeeRecord => ({
  id: 'a',
  eventId: 'e1',
  isExternal: true,
  name: '홍길동',
  affiliation: '',
  email: '',
  phone: '',
  status: 'present',
  checkedInAt: '',
  ...overrides,
});

test('행사 출석부 CSV는 머리글을 감싸지 않고 모든 값을 따옴표로 감싼다', () => {
  const csv = buildEventRosterCsv(event, [
    attendee({ phone: '01012345678', affiliation: '보아즈', memo: '첫 줄\n둘째 줄' }),
    attendee({
      id: 'b',
      name: '=cmd',
      phone: '',
      status: 'absent',
      customAnswers: { 전화번호: '1012345678' },
    }),
  ]);
  assert.equal(
    csv,
    '\uFEFF번호,이름,전화번호,소속,출석 코드,출석 상태,비고\n' +
      '"1","홍길동","010-1234-5678","보아즈","1","출석","첫 줄\n둘째 줄"\n' +
      '"2","=cmd","1012345678","-","4","결석","-"',
  );
});
