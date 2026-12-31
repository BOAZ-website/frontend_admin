import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CONFERENCE_COLUMNS,
  generalColumns,
  newcomerColumns,
  TOTAL_COLUMNS,
  type ScoreTableColumn,
} from '../src/pages/attendance-events/model/scoreTableColumns';

const member = { key: '1', name: '홍길동', term: 27, track: null, trackLabel: '분석' };

/** 머리글 이름과 본문 값을 열 순서대로 짝짓는다. */
const read = <Row>(columns: ScoreTableColumn<Row>[], row: Row) =>
  columns.map((column) => {
    const cell = column.cell(row, 0);
    const value = 'text' in cell ? cell.text : cell.kind === 'score' ? cell.value : cell.status;
    return [column.label, value];
  });
const INDEX = ['#', '1'];
const MEMBER = [
  ['기수', '27기'],
  ['부문', '분석'],
  ['이름', '홍길동'],
];

test('최종 집계와 컨퍼런스는 머리글 순서대로 값을 낸다', () => {
  const total = {
    ...member,
    general: -1,
    newcomer: null,
    isExpelled: true,
    conference: 2,
    total: 1,
  };
  assert.deepEqual(read(TOTAL_COLUMNS, total), [
    INDEX,
    ...MEMBER,
    ['일반 행사', -1],
    ['신입 행사', '제명 대상'],
    ['컨퍼런스', 2],
    ['행사 최종 점수', 1],
  ]);
  const conference = {
    ...member,
    eventTitle: 'BASE',
    first: 'present' as const,
    second: 'absent' as const,
    firstBonus: 1,
    secondBonus: 0,
    bonus: 1,
    memo: '메모',
  };
  assert.deepEqual(read(CONFERENCE_COLUMNS, conference), [
    INDEX,
    ['행사', 'BASE'],
    ...MEMBER,
    ['1차', 'present'],
    ['2차', 'absent'],
    ['1차 가점', 1],
    ['2차 가점', 0],
    ['컨퍼런스 가점', 1],
    ['비고', '메모'],
  ]);
});

test('일반 행사는 이름이 같은 행사도 열 id와 값이 갈린다', () => {
  const columns = generalColumns(['MT', 'MT']);
  assert.equal(new Set(columns.map((c) => c.id)).size, columns.length);
  const row = {
    ...member,
    activity: 'ADV' as const,
    statuses: ['present' as const, 'late' as const],
    lateCount: 1,
    earlyLeaveCount: 2,
    absentCount: 3,
    unexcusedLateCount: 4,
    unexcusedAbsentCount: 5,
    deduction: -6,
    attendedCount: 0,
  };
  assert.deepEqual(read(columns, row), [
    INDEX,
    ['활동', 'ADV'],
    ...MEMBER,
    ['MT', 'present'],
    ['MT', 'late'],
    ['지각', '1'],
    ['조퇴', '2'],
    ['사유결석', '3'],
    ['무단지각', '4'],
    ['무단결석', '5'],
    ['일반 행사 감점', -6],
    ['참석 행사 수', '0'],
    ['ADV 이수', '불가'],
  ]);
});

test('신입 행사는 행사마다 출결·감점 두 열을 행사 id로 만든다', () => {
  const columns = newcomerColumns([{ id: '7', title: 'OT' }]);
  assert.deepEqual(
    columns.slice(4, 6).map((c) => c.id),
    ['event:7:status', 'event:7:points'],
  );
  const row = {
    ...member,
    results: [{ status: 'absent' as const, points: null }],
    deduction: null,
  };
  assert.deepEqual(read(columns, row), [
    INDEX,
    ...MEMBER,
    ['출결', 'absent'],
    ['감점', null],
    ['신입 특칙 감점', null],
    ['판정', '제명 대상'],
  ]);
});
