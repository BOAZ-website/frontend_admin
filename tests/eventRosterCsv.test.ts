import assert from 'node:assert/strict';
import test from 'node:test';

import type { AttendanceEvent, AttendeeRecord } from '../src/entities/event/model/types';
import {
  buildEventRosterCsv,
  exportPhone,
} from '../src/pages/attendance-events/model/rosterExport';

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

test('내보내는 전화번호는 지역번호에도 하이픈을 넣어 앞자리 0을 지키고 그 밖의 값은 그대로 둔다', () => {
  assert.equal(exportPhone('01012345678'), '010-1234-5678');
  assert.equal(exportPhone('0212345678'), '02-1234-5678');
  assert.equal(exportPhone('021234567'), '02-123-4567');
  assert.equal(exportPhone('0312345678'), '031-234-5678');
  assert.equal(exportPhone('03112345678'), '031-1234-5678');
  assert.equal(exportPhone('02-1234-5678'), '02-1234-5678');
  assert.equal(exportPhone('+82 10 1234 5678'), '+82 10 1234 5678');
  assert.equal(exportPhone(''), '');
});

test('미정 상태의 코드 -는 수식 방지 없이 적는다', () => {
  const csv = buildEventRosterCsv(event, [attendee({ status: 'unmarked' })]);
  assert.ok(csv.includes(',"-","미정","-"\n'), csv);
  const conference = { ...event, attendanceFormat: 'CONFERENCE' } as unknown as AttendanceEvent;
  const text = buildEventRosterCsv(conference, [attendee({ status: 'unmarked' })]);
  assert.ok(!text.includes("'-"), text);
});

test('연락처 열이 둘일 때 빈 보조 연락처에 주 연락처를 채우지 않는다', () => {
  const two = {
    ...event,
    customFields: [
      { id: 'f1', label: '전화번호', type: 'PHONE', isRequired: false, target: 'ALL' },
      { id: 'f2', label: '비상연락처', type: 'PHONE', isRequired: false, target: 'ALL' },
    ],
  } as unknown as AttendanceEvent;
  const csv = buildEventRosterCsv(two, [
    attendee({ phone: '01012345678', customAnswers: { 전화번호: '01012345678', 비상연락처: '' } }),
    attendee({ id: 'b', phone: '01099998888' }),
  ]);
  const lines = csv.split('\n');
  assert.ok(lines[1].startsWith('1,"홍길동","010-1234-5678","",'), lines[1]);
  assert.ok(lines[2].startsWith('2,"홍길동","010-9999-8888","010-9999-8888",'), lines[2]);
});

test('응답이 빈 열의 대체값은 소속, 구분, 전화번호, 메일 순서로 고른다', () => {
  const ev = {
    ...event,
    customFields: [
      { id: 'f1', label: '소속 연락처', type: 'TEXT', isRequired: false, target: 'ALL' },
      { id: 'f2', label: '구분 연락처', type: 'TEXT', isRequired: false, target: 'ALL' },
      { id: 'f3', label: '메일 연락처', type: 'TEXT', isRequired: false, target: 'ALL' },
    ],
  } as unknown as AttendanceEvent;
  const csv = buildEventRosterCsv(ev, [
    attendee({ phone: '01012345678', affiliation: '보아즈', email: 'a@b.c' }),
  ]);
  // 소속 -> 소속, 구분 -> 구분, 연락처로 끝나는 메일 열은 전화번호가 메일보다 앞선다.
  assert.ok(csv.split('\n')[1].startsWith('1,"홍길동","보아즈","외부인","010-1234-5678",'), csv);
});
