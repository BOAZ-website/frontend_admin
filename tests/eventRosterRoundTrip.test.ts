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

/** 다시 읽은 명단에서 이름, 비고, 전화번호를 뽑는다. 전화번호 열 응답은 공용 번호와 함께 본다. */
const reread = (csv: string, target = event) => {
  const { rows, errors } = parseRosterText(csv, target);
  assert.deepEqual(errors, []);
  return rows.map((row) => [row.name, row.memo, row.phone, row.customAnswers['전화번호']]);
};

// 내보낸 출석부를 다시 올리면 같은 명단이어야 한다(#400).
test('수식 방지용 작은따옴표는 지우고, 원래 작은따옴표로 시작하던 값은 그대로 읽는다', () => {
  const originals = ['=SUM(1)', "'=x", "''+1", "'홍길동", '-1', '@a'];
  const csv = buildEventRosterCsv(
    event,
    originals.map((name, idx) => attendee({ id: `a${idx}`, name, memo: name })),
  );
  assert.deepEqual(
    reread(csv).map(([name, memo]) => [name, memo]),
    originals.map((name) => [name, name]),
  );
});

test('따옴표 안의 줄바꿈, 쉼표, 탭, 따옴표는 한 칸으로 읽는다', () => {
  const memo = '첫 줄\n둘째 줄, "인용"\t끝';
  const csv = buildEventRosterCsv(event, [
    attendee({ name: '두\t줄', memo, phone: '01012345678' }),
    attendee({ id: 'b', name: '다음', phone: '01033334444' }),
  ]);
  const expected = [
    ['두\t줄', memo, '01012345678', '01012345678'],
    ['다음', undefined, '01033334444', '01033334444'],
  ];
  assert.deepEqual(reread(csv), expected);
  // 스프레드시트에서 CRLF로 다시 저장하고 마지막 줄바꿈이 없어도 같다.
  assert.deepEqual(reread(csv.trimEnd().replace(/\n/g, '\r\n')), expected);
});

test('전화번호가 빈 줄은 순번 열의 값을 전화번호로 읽지 않는다', () => {
  const csv = buildEventRosterCsv(event, [attendee({ name: '빈번호' })]);
  assert.deepEqual(reread(csv), [['빈번호', undefined, '', undefined]]);
});

test('파일에 제 열이 있는 필드는 이름이 비슷한 다른 열의 값으로 채우지 않는다', () => {
  const fields = [
    { id: 'f1', label: '희망 소속', type: 'TEXT', isRequired: false, target: 'ALL' },
    { id: 'f2', label: '소속', type: 'TEXT', isRequired: false, target: 'ALL' },
  ];
  const { rows } = parseRosterText('이름,희망 소속,소속\n홍길동,,28기', {
    ...event,
    customFields: fields,
  } as unknown as AttendanceEvent);
  assert.equal(rows[0].customAnswers.f1, undefined);
  assert.equal(rows[0].customAnswers.f2, '28기');

  // 이름이 정확히 같은 필드가 뒤에 있어도, 앞의 비슷한 필드보다 먼저 고른다.
  const reversed = parseRosterText('이름,희망 소속\n홍길동,28기', {
    ...event,
    customFields: [fields[1], fields[0]],
  } as unknown as AttendanceEvent);
  assert.equal(reversed.rows[0].customAnswers.f1, '28기');
  assert.equal(reversed.rows[0].customAnswers.f2, undefined);
});

test('손으로 만든 CSV와 탭 구분 파일을 읽고, 구분자는 따옴표 밖의 첫 줄로 정한다', () => {
  const expected = [
    ['홍길동', 'a, b', '01012345678', '01012345678'],
    ['김철수', '탭\t포함', '', undefined],
  ];
  assert.deepEqual(
    reread('이름,비고,전화번호\n홍길동,"a, b",010-1234-5678\n김철수,탭\t포함,\n'),
    expected,
  );
  assert.deepEqual(
    reread('\uFEFF이름\t비고\t전화번호\r\n홍길동\ta, b\t010-1234-5678\r\n김철수\t"탭\t포함"\t\r\n'),
    expected,
  );
});

test('모든 칸을 따옴표로 감싼 탭 구분 파일도 탭으로 나눈다', () => {
  assert.deepEqual(reread('"이름"\t"전화번호"\n"홍길동"\t"01012345678"'), [
    ['홍길동', undefined, '01012345678', '01012345678'],
  ]);
});

test('닫히지 않거나 잘못 놓인 따옴표는 그 줄부터 가져오지 않고 알린다', () => {
  for (const broken of ['김철수,"메모\n이영희,x', '김철수,"메모\n이영희,"x"']) {
    const { rows, errors } = parseRosterText(`이름,비고\n홍길동,ok\n${broken}`, event);
    assert.deepEqual(
      rows.map((row) => row.name),
      ['홍길동'],
    );
    assert.deepEqual(errors, [
      {
        row: 3,
        reason: '따옴표가 닫히지 않았거나 잘못 놓였습니다. 이 줄부터는 가져오지 않았습니다.',
        skipsRest: true,
      },
    ]);
  }
});

test('여러 줄 칸 뒤의 오류 행 번호는 파일의 줄 번호다', () => {
  const { errors } = parseRosterText('이름,비고,전화번호\n홍길동,"a\nb",\n김철수,,123', event);
  assert.equal(errors[0].row, 4);
});

test("'이름' 열이 있으면 '팀 이름' 같은 다른 열이 이름을 덮어쓰지 않는다", () => {
  const target = {
    ...event,
    customFields: [{ id: 'f1', label: '팀 이름', type: 'TEXT', isRequired: false, target: 'ALL' }],
  } as unknown as AttendanceEvent;
  const csv = buildEventRosterCsv(target, [attendee({ customAnswers: { '팀 이름': 'A팀' } })]);
  const { rows } = parseRosterText(csv, target);
  assert.equal(rows[0].name, '홍길동');
  assert.equal(rows[0].customAnswers['팀 이름'], 'A팀');
  // '이름' 열이 없으면 '참가자 이름'처럼 이름이 든 열을 이름으로 읽는다.
  assert.equal(parseRosterText('번호,참가자 이름\n1,김철수', event).rows[0].name, '김철수');
});

test('빈 값 표시 `-`는 빈 값으로, 사용자가 적은 글자 `-`는 그대로 읽고, 다시 내보내도 같다', () => {
  const target = {
    ...event,
    customFields: [{ id: 'f1', label: '메모', type: 'TEXT', isRequired: false, target: 'ALL' }],
  } as unknown as AttendanceEvent;
  const csv = buildEventRosterCsv(target, [
    attendee({ name: '빈칸' }),
    attendee({ id: 'b', name: '하이픈', memo: '-', customAnswers: { 메모: '-' } }),
  ]);
  const { rows } = parseRosterText(csv, target);
  assert.deepEqual(
    rows.map((row) => [row.memo, row.customAnswers['메모']]),
    [
      [undefined, undefined],
      ['-', '-'],
    ],
  );
  const again = rows.map((row, idx) => attendee({ ...row, id: `r${idx}` }));
  assert.equal(buildEventRosterCsv(target, again), csv);
});

test('다른 전화번호 열이 본인 번호를 덮어쓰지 않는다', () => {
  const phoneOf = (csv: string) => parseRosterText(csv, event).rows[0].phone;
  assert.equal(
    phoneOf('이름,전화번호,비상연락처\n홍길동,010-1111-1111,010-2222-2222'),
    '01011111111',
  );
  assert.equal(phoneOf('이름,전화번호,비상연락처\n홍길동,,010-2222-2222'), '');
  assert.equal(phoneOf('이름,연락처\n홍길동,010-2222-2222'), '01022222222');
  assert.equal(phoneOf('이름,Guardian Phone,Phone\n홍길동,010-2222-2222,'), '');
  assert.equal(phoneOf('이름,비상연락처,연락처\n홍길동,010-2222-2222,'), '');
  // 열 순서와 관계없이 본인 번호 열을 고른다. 본인 번호가 비면 빈 값이다.
  const own = [
    '전화번호',
    '연락처',
    '휴대폰 번호',
    '전화번호(본인)',
    '본인 연락처',
    '개인 연락처',
    'Phone',
  ];
  const others = ['비상연락처(본인 제외)', '연락처(보호자)', '추천인 전화번호', '회사 전화번호'];
  for (const mine of own) {
    for (const other of others) {
      for (const number of ['010-1111-1111', '']) {
        const expected = number.replaceAll('-', '');
        const label = `${mine}/${other}/${number}`;
        assert.equal(
          phoneOf(`이름,${mine},${other}\n홍길동,${number},010-2222-2222`),
          expected,
          label,
        );
        assert.equal(
          phoneOf(`이름,${other},${mine}\n홍길동,010-2222-2222,${number}`),
          expected,
          label,
        );
      }
    }
  }
});
