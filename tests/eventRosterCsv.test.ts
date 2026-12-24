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

test('행사 출석부 CSV는 머리글을 인용하고 이름·비고 수식을 막으며 전화번호는 표시 형식으로 적는다', () => {
  const csv = buildEventRosterCsv(event, [
    attendee({ phone: '01012345678', affiliation: '보아즈', memo: '첫 줄\n둘째 줄' }),
    attendee({
      id: 'b',
      name: '=cmd',
      status: 'absent',
      memo: '+1',
      customAnswers: { 전화번호: '1012345678' },
    }),
    attendee({ id: 'c', name: "'홍", phone: '', affiliation: '\t탭' }),
    attendee({ id: 'd', name: '김', customAnswers: { 전화번호: '01099998888' } }),
  ]);
  assert.equal(
    csv,
    '\uFEFF"번호","이름","전화번호","소속","출석 코드","출석 상태","비고"\n' +
      '1,"홍길동","010-1234-5678","보아즈","1","출석","첫 줄\n둘째 줄"\n' +
      `2,"'=cmd","1012345678","-","4","결석","'+1"\n` +
      `3,"'홍","","'\t탭","1","출석","-"\n` +
      '4,"김","010-9999-8888","-","1","출석","-"\n',
  );
});
