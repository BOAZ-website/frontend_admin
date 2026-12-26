import assert from 'node:assert/strict';
import test from 'node:test';

import type { AttendanceEvent, AttendeeRecord } from '../src/entities/event/model/types';
import { parseRosterText } from '../src/pages/attendance-events/model/rosterImport';
import { buildEventRosterCsv } from '../src/pages/attendance-events/model/rosterExport';

const event = {
  id: 'e1',
  title: '행사',
  allowExternal: true,
  attendanceFormat: 'GENERAL',
  customFields: [{ id: 'f1', label: '전화번호', type: 'PHONE', isRequired: false, target: 'ALL' }],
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

const names = (csv: string) => parseRosterText(csv, event).rows.map((row) => row.name);

// 내보낸 출석부를 다시 올렸을 때 읽히는 결과를 현재 동작 그대로 기록한다(가져오기 쪽은 이번 범위 밖이라 고치지 않는다).
test('다시 올리면 수식 방지용 작은따옴표는 지워지지 않고 이름에 남는다', () => {
  const csv = buildEventRosterCsv(event, [
    attendee({ name: '=SUM(1)', phone: '01011112222' }),
    attendee({ id: 'b', name: "'홍길동", phone: '01033334444' }),
  ]);
  assert.deepEqual(names(csv), ["'=SUM(1)", "'홍길동"]);
});

test('다시 올리면 두 줄 비고는 첫 줄만 비고가 되고 둘째 줄은 쓰레기 행이 된다', () => {
  const csv = buildEventRosterCsv(event, [
    attendee({ name: '두줄', memo: '첫 줄\n둘째 줄', phone: '01012345678' }),
  ]);
  const { rows, errors } = parseRosterText(csv, event);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    rows.map((row) => [row.name, row.memo]),
    [
      ['두줄', '첫 줄'],
      ['둘째 줄"', undefined],
    ],
  );
});

test('다시 올리면 값에 탭이 든 줄은 구분자가 탭으로 바뀌어 칸이 어긋난다', () => {
  const csv = buildEventRosterCsv(event, [attendee({ name: '\t탭', phone: '' })]);
  const { rows } = parseRosterText(csv, event);
  assert.deepEqual(
    rows.map((row) => row.name),
    ['탭","","1","출석","-"'],
  );
});
