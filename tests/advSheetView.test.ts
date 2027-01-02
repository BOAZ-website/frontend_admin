/** ADV 출결 관리 화면: 출석부(ATT-41)를 표로 바꾸는 함수와 칸 저장 요청(ATT-42). */
import assert from 'node:assert/strict';
import test, { mock, type TestContext } from 'node:test';

import initSqlJs from 'sql.js';

import type {
  AdvDashboard,
  AdvSheetMember,
  AdvWeekSheet,
  SaveAdvRecordsRequest,
  SaveAdvRecordsResponse,
} from '../src/entities/attendance/api/advAttendanceApi';
import {
  advCellRequest,
  advEditModeOf,
  advMissingCells,
  advSheetAttendees,
  advSheetDates,
  advSheetWeeks,
  advTeamOf,
  buildAdvAttendance,
  editableAdvMember,
  isAdvInactive,
  missingCellKey,
  recordedStatusOf,
} from '../src/pages/attendance-internal-category/model/advSheetView';
import { saveFailureOf } from '../src/pages/attendance-internal-category/model/sheetRecords';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';
import { clearAdvLeaderWeeks, devSeedSql, schemaSql, seedSql } from './dbSql';

const BASE = '/api/v1/admin/attendance';
const TEAM = '101';
const WEEK_1 = 101;
const WEEK_4 = 104;

async function setup(t: TestContext, today = '2026-07-30') {
  mock.timers.enable({ apis: ['Date'], now: new Date(`${today}T12:00:00+09:00`) });
  t.after(() => mock.timers.reset());
  const db = createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);
  clearAdvLeaderWeeks(db);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: 'GET' | 'PUT', path: string, body?: unknown) =>
    (router.dispatch(db, method, path, body) as { data: T }).data;
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  return {
    dashboard: () => call<AdvDashboard>('GET', `${BASE}/adv/sheet?season_id=27`),
    weekSheet: (weekId: number) => call<AdvWeekSheet>('GET', `${BASE}/adv/sheet?week_id=${weekId}`),
    save: (body: SaveAdvRecordsRequest) =>
      call<SaveAdvRecordsResponse>('PUT', `${BASE}/adv/records`, body),
  };
}

const withMember = (sheet: AdvWeekSheet, over: Partial<AdvSheetMember>): AdvWeekSheet => ({
  ...sheet,
  teams: sheet.teams.map((team) => ({
    ...team,
    members: team.members.map((member, index) => (index === 0 ? { ...member, ...over } : member)),
  })),
});
const firstMemberOf = (sheet: AdvWeekSheet): AdvSheetMember => {
  const member = advTeamOf(sheet, TEAM)?.members[0];
  assert.ok(member);
  return member;
};

test('주차 탭은 공통 주차 번호를 쓰고 휴강 주차는 날짜 없이 표시한다', async (t) => {
  const dashboard = (await setup(t)).dashboard();
  const weeks = advSheetWeeks(dashboard);
  assert.deepEqual(
    weeks.map((week) => week.weekNum),
    dashboard.weeks.map((week) => week.week_no),
  );
  assert.deepEqual(
    [weeks[0].status, weeks[3].status, weeks[4].status],
    ['CLOSED', 'OPEN', 'UPCOMING'],
  );
  const dates = advSheetDates(dashboard);
  const voidWeek = dashboard.weeks.find((week) => week.is_void);
  assert.ok(voidWeek);
  assert.equal(dates[voidWeek.week_no], undefined);
  assert.equal(dates[1], dashboard.weeks[0].start_date);
});

test('승인 대기 주차는 고른 팀의 것만 표시한다', async (t) => {
  const dashboard = (await setup(t)).dashboard();
  const pendingRow = dashboard.rows.find((row) =>
    row.cells.some((cell) => cell.submission_status === 'PENDING'),
  );
  assert.ok(pendingRow);
  const pendingWeeks = (teamId?: string) =>
    advSheetWeeks(dashboard, teamId)
      .filter((week) => week.isPendingReview)
      .map((week) => week.weekNum);
  assert.deepEqual(pendingWeeks(String(pendingRow.group_id)), [4]);
  assert.deepEqual(pendingWeeks(), []);
});

test('마감 뒤 미제출은 서버가 준 상태와 상관없이 무단결석으로 보이고 센다', async (t) => {
  const { dashboard: read, weekSheet } = await setup(t, '2026-08-05');
  const dashboard = read();
  const sheet = weekSheet(WEEK_4);
  const team = sheet.teams.find((item) => item.members.some((m) => m.is_missing_submission));
  const member = team?.members.find((item) => item.is_missing_submission);
  assert.ok(team && member);
  const [teamId, memberId] = [String(team.group_id), String(member.enrollment_id)];
  for (const effective_status of ['UNEXCUSED_ABSENCE', null] as const) {
    const withStatus = <Cell extends { is_missing_submission: boolean }>(cell: Cell): Cell =>
      cell.is_missing_submission ? { ...cell, effective_status } : cell;
    const board = {
      ...dashboard,
      rows: dashboard.rows.map((row) => ({ ...row, cells: row.cells.map(withStatus) })),
    };
    const week = {
      ...sheet,
      teams: sheet.teams.map((item) => ({ ...item, members: item.members.map(withStatus) })),
    };
    assert.ok(advMissingCells(board).has(missingCellKey(teamId, memberId, 4)));
    // 전체 주차만 읽었을 때와 주차 출석부까지 읽었을 때가 같다. 횟수와 CSV는 이 상태로 만든다.
    for (const weekSheetOrNone of [undefined, week]) {
      const attendance = buildAdvAttendance(board, weekSheetOrNone);
      assert.equal(attendance[`w4|study|${teamId}`].statuses[memberId], 'unexcusedAbsent');
    }
  }
  assert.equal(recordedStatusOf(member), 'unmarked');
  // 기록이 없으므로 첫 입력처럼 사유 없이 보낸다.
  const request = advCellRequest(sheet, teamId, member.enrollment_id, 'remote');
  assert.deepEqual(request?.cells, [
    { enrollment_id: member.enrollment_id, status: 'REMOTE', record_id: null, version: null },
  ]);
});

test('정정 사유는 주차 출석부를 읽은 뒤에만 있고, 정정한 적이 없으면 빈 글자다', async (t) => {
  const { dashboard, weekSheet } = await setup(t);
  const sheet = withMember(weekSheet(WEEK_1), { reason: '비대면 참여 확인' });
  const members = advTeamOf(sheet, TEAM)?.members ?? [];
  const memosOf = (source: AdvWeekSheet | undefined) =>
    buildAdvAttendance(dashboard(), source)[`w1|study|${TEAM}`].memos;
  assert.equal(memosOf(undefined), undefined);
  assert.equal(memosOf(sheet)?.[members[0].enrollment_id], '비대면 참여 확인');
  assert.equal(memosOf(sheet)?.[members[1].enrollment_id], '');
});

test('고치는 방법은 서버 값으로 정한다', async (t) => {
  const sheet = (await setup(t)).weekSheet(WEEK_1);
  const withWeek = (week: Partial<AdvWeekSheet['week']>, over: Partial<AdvWeekSheet> = {}) => ({
    ...sheet,
    ...over,
    week: { ...sheet.week, ...week },
  });
  const current = { is_closed: false, is_current: true };
  assert.equal(advEditModeOf(sheet, TEAM), 'BUTTON');
  assert.equal(advEditModeOf(withWeek(current, { entry_mode: 'DIRECT' }), TEAM), 'INLINE');
  assert.equal(
    advEditModeOf(withWeek(current, { entry_mode: 'LEADER_SUBMISSION' }), TEAM),
    'BUTTON',
  );
  assert.equal(advEditModeOf(withWeek({ is_closed: false, is_current: false }), TEAM), null);
  assert.equal(advEditModeOf(withWeek({ is_void: true }), TEAM), null);
  const locked = {
    ...sheet,
    teams: sheet.teams.map((team) => ({ ...team, can_direct_edit: false })),
  };
  assert.equal(advEditModeOf(locked, TEAM), null);
  assert.equal(advCellRequest(locked, TEAM, firstMemberOf(sheet).enrollment_id, 'late'), null);
  assert.equal(advEditModeOf(sheet, '없는 팀'), null);
});

test('휴동 회원과 병행 포기일이 든 주차부터의 회원은 고칠 수 없다', async (t) => {
  const { weekSheet, dashboard: read } = await setup(t);
  const sheet = weekSheet(WEEK_1);
  const { enrollment_id: id } = firstMemberOf(sheet);
  const { start_date, end_date } = sheet.week;
  assert.ok(editableAdvMember(sheet, TEAM, id));
  for (const over of [{ is_on_leave: true }, { parallel_quit_on: start_date }])
    assert.equal(editableAdvMember(withMember(sheet, over), TEAM, id), undefined);
  assert.equal(
    isAdvInactive({ is_on_leave: false, parallel_quit_on: '2099-01-01' }, end_date),
    false,
  );
  const dashboard = read();
  const quit = {
    ...dashboard,
    rows: dashboard.rows.map((row) => ({
      ...row,
      parallel_quit_on: dashboard.weeks[1].start_date,
    })),
  };
  // 1주차에는 아직 활동했고, 전체 주차(0)는 시작한 마지막 주차로 본다.
  assert.deepEqual(
    [1, 2, 0].map((weekNo) => advSheetAttendees(quit, weekNo)[0].isInactive),
    [false, true, true],
  );
});

test('바뀐 칸만 version과 함께 저장하고, 옛 version이면 충돌로 알린다', async (t) => {
  const { weekSheet, save } = await setup(t);
  const sheet = weekSheet(WEEK_1);
  const member = advTeamOf(sheet, TEAM)?.members.find((item) => item.record);
  assert.ok(member?.record);
  const id = member.enrollment_id;
  assert.equal(advCellRequest(sheet, TEAM, id, recordedStatusOf(member)), null);
  const next = member.record.status === 'LATE' ? 'remote' : 'late';
  const request = advCellRequest(sheet, TEAM, id, next, '출석부 확인 후 정정');
  assert.ok(request);
  assert.equal(request.cells[0].version, member.record.version);
  assert.equal(saveFailureOf(save(request).results), null);
  const saved = advTeamOf(weekSheet(WEEK_1), TEAM)?.members.find(
    (item) => item.enrollment_id === id,
  );
  assert.equal(recordedStatusOf(saved), next);

  const stale = advCellRequest(sheet, TEAM, id, 'absent', '출석부 확인 후 정정');
  assert.ok(stale);
  assert.match(saveFailureOf(save(stale).results)?.message ?? '', /다른 운영진이 먼저/);
});
