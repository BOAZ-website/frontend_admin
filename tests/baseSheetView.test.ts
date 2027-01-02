import assert from 'node:assert/strict';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import type {
  BaseSheet,
  SaveBaseRecordsRequest,
  SaveBaseRecordsResponse,
} from '../src/entities/attendance/api/baseAttendanceApi';
import {
  baseCellRequest,
  baseSheetAttendees,
  baseSheetDates,
  baseSheetWeeks,
  buildBaseAttendance,
  canEditBaseCell,
  defaultBasePeriod,
} from '../src/pages/attendance-internal-category/model/baseSheetView';
import { saveFailureOf } from '../src/pages/attendance-internal-category/model/sheetRecords';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';
import { periodTabClass } from '@/entities/attendance/ui/periodTabClass';

// 26-2 반기(id 27)의 공통 21주차. 1~7주차가 방학이고 12주차는 휴강이다.
before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') }));
after(() => mock.timers.reset());

/** 26-2 엔지니어링 명단: 1주차 출석 기록이 있는 등록, 기록이 없는 등록, 병행 등록. */
const RECORDED = 26;
const UNRECORDED = 30;
const PARALLEL = 2;
const TEAM = { id: 'base_27_eng', name: '엔지니어링' };

async function setup(seasonId = 27) {
  const db = createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const read = () =>
    (
      router.dispatch(
        db,
        'GET',
        `/api/v1/admin/attendance/base/sheet?season_id=${seasonId}&track=ENGINEERING`,
      ) as { data: BaseSheet }
    ).data;
  const save = (request: SaveBaseRecordsRequest | null) =>
    (
      router.dispatch(db, 'PUT', '/api/v1/admin/attendance/base/records', request) as {
        data: SaveBaseRecordsResponse;
      }
    ).data.results;
  return { read, save };
}

const statusIn = (sheet: BaseSheet, enrollmentId: number, weekNo: number) =>
  buildBaseAttendance(sheet, TEAM.id)[`w${weekNo}|study|${TEAM.id}`].statuses[enrollmentId];

test('출석부의 공통 주차를 기간과 진행 상태가 있는 주차 탭으로 바꾼다', async () => {
  const sheet = (await setup()).read();
  const weeks = baseSheetWeeks(sheet);
  assert.equal(weeks.length, 22);
  assert.equal(weeks.filter((week) => week.period === '방학').length, 7);
  assert.deepEqual(
    [weeks[0], weeks[20], weeks[21]].map(({ label, status }) => [label, status]),
    [
      ['1주차', 'CLOSED'],
      ['21주차', 'OPEN'],
      ['22주차', 'UPCOMING'],
    ],
  );
  const dates = baseSheetDates(sheet);
  assert.equal(dates[1], '2026-07-08');
  assert.equal(dates[12], undefined);
});

test('처음 여는 기간은 진행 중인 주차의 기간이고, 없으면 마지막으로 끝난 주차를 따른다', async () => {
  const weeks = baseSheetWeeks((await setup()).read());
  assert.equal(defaultBasePeriod(weeks), 'SEMESTER');
  const at = (current: number) =>
    weeks.map((week) => ({
      ...week,
      status:
        week.weekNum < current
          ? ('CLOSED' as const)
          : week.weekNum === current
            ? ('OPEN' as const)
            : ('UPCOMING' as const),
    }));
  assert.equal(defaultBasePeriod(at(7)), 'VACATION');
  assert.equal(defaultBasePeriod(at(8)), 'SEMESTER');
  // 방학 마지막 주가 끝나고 학기가 시작하기 전이다.
  const between = at(8).map((week) =>
    week.weekNum === 8 ? { ...week, status: 'UPCOMING' as const } : week,
  );
  assert.equal(defaultBasePeriod(between), 'VACATION');
  assert.equal(defaultBasePeriod([]), null);
});

test('휴강 주차에는 휴강 표시가 붙는다', async () => {
  const weeks = baseSheetWeeks((await setup()).read());
  assert.deepEqual(
    weeks.filter((week) => week.isVoid).map((week) => week.weekNum),
    [12],
  );
});

test('회차·주차 탭은 휴강을 분홍, 승인 대기를 주황으로 보이고, 고르면 같은 색으로 바탕과 테두리가 진해진다', () => {
  const tab = (state: { isActive: boolean; isVoid?: boolean; isPending?: boolean }) =>
    periodTabClass({ unit: '주차', ...state });
  assert.match(tab({ isActive: false, isVoid: true }), /bg-pink-50 border border-pink-/);
  assert.match(tab({ isActive: true, isVoid: true }), /bg-pink-100 border border-pink-500/);
  assert.match(tab({ isActive: false, isPending: true }), /bg-orange-50 border border-orange-/);
  assert.match(tab({ isActive: true, isPending: true }), /bg-orange-100 border border-orange-500/);
});

test('명단은 서버 순서를 지키고 기록이 없는 칸은 미정이다', async () => {
  const sheet = (await setup()).read();
  assert.deepEqual(
    baseSheetAttendees(sheet, TEAM).map((attendee) => attendee.id),
    sheet.rows.map((row) => String(row.enrollment_id)),
  );
  assert.equal(statusIn(sheet, RECORDED, 1), 'present');
  assert.equal(statusIn(sheet, UNRECORDED, 1), 'unmarked');
  assert.equal(statusIn(sheet, PARALLEL, 12), 'unmarked');
});

test('고른 상태 7가지가 모두 저장되고 같은 상태로 다시 읽힌다', async () => {
  const { read, save } = await setup();
  const statuses = [
    'present',
    'late',
    'earlyLeave',
    'absent',
    'excusedAbsent',
    'unexcusedLate',
    'unexcusedAbsent',
  ] as const;
  statuses.forEach((status, index) => {
    const weekNo = index + 2;
    const results = save(baseCellRequest(read(), UNRECORDED, weekNo, status));
    assert.equal(saveFailureOf(results), null);
    assert.equal(statusIn(read(), UNRECORDED, weekNo), status);
  });
});

test('기존 기록은 사유와 함께 고치고, 미정을 고르면 기록을 지운다', async () => {
  const { read, save } = await setup();
  const reason = '증빙 확인 완료';
  const withoutReason = save(baseCellRequest(read(), RECORDED, 1, 'late'));
  assert.equal(saveFailureOf(withoutReason)?.code, 'INVALID_INPUT_VALUE');

  assert.equal(saveFailureOf(save(baseCellRequest(read(), RECORDED, 1, 'late', reason))), null);
  assert.equal(statusIn(read(), RECORDED, 1), 'late');
  assert.equal(saveFailureOf(save(baseCellRequest(read(), RECORDED, 1, 'unmarked', reason))), null);
  assert.equal(statusIn(read(), RECORDED, 1), 'unmarked');
});

test('옛 출석부로 저장하면 충돌로 알린다', async () => {
  const { read, save } = await setup();
  const stale = read();
  save(baseCellRequest(stale, UNRECORDED, 2, 'present'));
  const failure = saveFailureOf(save(baseCellRequest(stale, UNRECORDED, 2, 'late', '증빙 확인')));
  assert.equal(failure?.code, 'OPTIMISTIC_LOCK_CONFLICT');
});

test('바뀌는 것이 없거나 고칠 수 없는 칸은 요청을 만들지 않는다', async () => {
  const sheet = (await setup()).read();
  assert.equal(baseCellRequest(sheet, RECORDED, 1, 'present'), null);
  assert.equal(baseCellRequest(sheet, UNRECORDED, 1, 'unmarked'), null);
  // 비대면은 BASE에 없는 상태다. 기록 지움으로 보내면 안 된다.
  assert.equal(baseCellRequest(sheet, RECORDED, 1, 'remote'), null);
  assert.equal(baseCellRequest(sheet, UNRECORDED, 12, 'present'), null);
  const archived = (await setup(26)).read();
  assert.equal(baseCellRequest(archived, archived.rows[0].enrollment_id, 2, 'late'), null);
});

test('저장할 것이 없을 때 고칠 수 없는 칸과 이미 같은 상태인 칸을 가른다', async () => {
  const sheet = (await setup()).read();
  assert.equal(baseCellRequest(sheet, RECORDED, 1, 'present'), null);
  assert.equal(canEditBaseCell(sheet, RECORDED, 1), true);
  const closed = {
    ...sheet,
    weeks: sheet.weeks.map((week) => (week.week_no === 1 ? { ...week, can_edit: false } : week)),
  };
  assert.equal(baseCellRequest(closed, RECORDED, 1, 'late', '증빙 확인'), null);
  assert.equal(canEditBaseCell(closed, RECORDED, 1), false);
  assert.equal(canEditBaseCell({ ...sheet, rows: [] }, RECORDED, 1), false);
});

test('정정한 칸의 사유를 화면 줄로 잇고, 응답에 사유가 없으면 빈 값이다', async () => {
  const { read, save } = await setup();
  save(baseCellRequest(read(), RECORDED, 1, 'late', '지각으로 정정'));
  const sheet = read();
  const reasonIn = (source: BaseSheet, enrollmentId: number) =>
    buildBaseAttendance(source, TEAM.id)[`w1|study|${TEAM.id}`].memos?.[enrollmentId];
  assert.equal(reasonIn(sheet, RECORDED), '지각으로 정정');
  assert.equal(reasonIn(sheet, UNRECORDED), '');

  const withoutReason = {
    ...sheet,
    rows: sheet.rows.map((row) => ({
      ...row,
      cells: row.cells.map(({ week_id, record }) => ({ week_id, record })),
    })),
  };
  assert.equal(reasonIn(withoutReason, RECORDED), '');
});
