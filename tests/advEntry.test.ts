/** ADV 팀장 입력 화면의 계산: 주차 버튼, 출결 대상, 처음 보일 출결, 사진 검증. */
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import initSqlJs from 'sql.js';

import type { AdvLeaderWeek } from '../src/entities/attendance/api/advLeaderApi';
import type { SeasonWeek } from '../src/entities/cohort/model/seasonDto';
import {
  type AdvEntryWeek,
  advEntryWeeksOf,
  defaultAdvEntryWeek,
  initialAdvStatuses,
  isAdvEntryTarget,
} from '../src/pages/attendance-input/model/advEntry';
import {
  pdfSizeError,
  photoFileError,
  totalSizeError,
} from '../src/pages/attendance-input/model/photoFile';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { BYTES_PER_MB } from '../src/shared/lib/file';
import { clearAdvLeaderWeeks, devSeedSql, schemaSql, seedSql } from './dbSql';

const SEASON = 27;
const TEAM = 101;
const WEEK_4 = 104;
const DEV_ACCOUNT = 41;

/** 2026-07-30(4주차)의 임시 API. 4주차부터 비운 DB에 시험 계정으로 로그인한다. */
async function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-07-30T12:00:00+09:00') });
  const db = createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);
  clearAdvLeaderWeeks(db);
  const router = createRouter(MOCK_ROUTES);
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: DEV_ACCOUNT });
  const path = (weekId: number) =>
    `/api/v1/admin/attendance/leader/groups/${TEAM}/weeks/${weekId}/submission`;
  return {
    db,
    entryWeeks: () =>
      advEntryWeeksOf(
        (
          router.dispatch(
            db,
            'GET',
            `/api/v1/admin/attendance/seasons/${SEASON}/weeks`,
            undefined,
          ) as { data: SeasonWeek[] }
        ).data.map((week) => ({
          weekId: week.week_id,
          weekNo: week.week_no,
          periodType: week.period_type,
          isVoid: week.is_void,
          isCurrent: week.is_current,
          isClosed: week.is_closed,
          isAdvLeaderEntryStart: week.is_adv_leader_entry_start,
        })),
      ),
    leaderWeek: (weekId: number) =>
      (router.dispatch(db, 'GET', path(weekId), undefined) as { data: AdvLeaderWeek }).data,
    submit: (weekId: number, body: unknown) => router.dispatch(db, 'PUT', path(weekId), body),
  };
}

test('막는 주차가 서버가 팀장 입력 전이라고 답하는 주차와 같다', async (t) => {
  const { db, entryWeeks, leaderWeek } = await setup(t);
  // 시작 주차 바로 앞과 그 뒤에 휴강이 있어도 같아야 한다.
  execute(db, 'UPDATE season_week SET is_void = 1 WHERE id IN (103, 106)');
  const weeks = entryWeeks();
  assert.deepEqual(
    weeks.filter((week) => week.isVoid).map((week) => week.weekId),
    [103, 106, 112],
  );
  assert.ok(weeks.some((week) => week.isBlocked) && weeks.some((week) => !week.isBlocked));
  for (const week of weeks) {
    assert.equal(
      week.isBlocked,
      leaderWeek(week.weekId).blocked_reason === 'LEADER_ENTRY_NOT_OPEN',
      week.label,
    );
  }
});

test('시작 주차가 없으면 모든 주차를 막는다', async (t) => {
  const { db, entryWeeks } = await setup(t);
  execute(db, 'UPDATE activity_season SET adv_leader_entry_from_week_no = NULL WHERE id = ?', [
    SEASON,
  ]);
  const weeks = entryWeeks();
  assert.ok(weeks.every((week) => week.isBlocked));
});

test('처음 여는 주차는 막히지 않은 주차에서 고르고, 모두 막혔으면 막힌 주차를 연다', () => {
  const week = (
    weekNum: number,
    status: AdvEntryWeek['status'],
    isBlocked: boolean,
  ): AdvEntryWeek => ({
    id: `w${weekNum}`,
    weekId: 100 + weekNum,
    weekNum,
    period: '방학',
    label: `${weekNum}주차`,
    status,
    isBlocked,
  });
  const openWeek = (weeks: AdvEntryWeek[]) => defaultAdvEntryWeek(weeks)?.weekNum;
  assert.equal(
    openWeek([week(3, 'CLOSED', true), week(4, 'CLOSED', false), week(5, 'OPEN', false)]),
    5,
  );
  assert.equal(openWeek([week(3, 'OPEN', true), week(4, 'UPCOMING', false)]), 4);
  assert.equal(openWeek([week(1, 'CLOSED', true), week(2, 'OPEN', true)]), 2);
  assert.equal(defaultAdvEntryWeek([]), null);
});

test('휴동, 포기일이 든 주차부터, 배정일이 든 주차 전은 출결을 내지 않는다', () => {
  const member = { is_on_leave: false, parallel_quit_on: null, assigned_on: null };
  const end = '2026-08-02';
  assert.equal(isAdvEntryTarget(member, end), true);
  assert.equal(isAdvEntryTarget({ ...member, is_on_leave: true }, end), false);
  assert.equal(isAdvEntryTarget({ ...member, parallel_quit_on: '2026-08-02' }, end), false);
  assert.equal(isAdvEntryTarget({ ...member, parallel_quit_on: '2026-08-03' }, end), true);
  assert.equal(isAdvEntryTarget({ ...member, assigned_on: '2026-08-02' }, end), true);
  assert.equal(isAdvEntryTarget({ ...member, assigned_on: '2026-08-03' }, end), false);
});

test('처음 보일 출결을 그대로 내면 서버가 받고, 낸 뒤에는 낸 값이 남는다', async (t) => {
  const { db, leaderWeek, submit } = await setup(t);
  assert.equal(leaderWeek(WEEK_4).submission.status, null);
  // 병행 포기 회원 한 명은 제출 항목에서 빠져야 한다.
  const quitId = leaderWeek(WEEK_4).members[0].enrollment_id;
  execute(
    db,
    `UPDATE member_enrollment SET parallel_quit_on = '2026-07-29',
       parallel_quit_type = 'GIVE_UP', parallel_quit_reason = '개인 사정',
       parallel_track = (SELECT track FROM activity_group WHERE id = ?) WHERE id = ?`,
    [TEAM, quitId],
  );
  const before = leaderWeek(WEEK_4);
  const statuses = initialAdvStatuses(before);
  assert.equal(statuses[quitId], undefined);
  const items = before.members
    .filter((member) => isAdvEntryTarget(member, before.week.end_date))
    .map(({ enrollment_id }) => ({ enrollment_id, status: statuses[enrollment_id] }));
  assert.ok(items.length > 0 && items.every((item) => item.status === 'PRESENT'));
  items[0].status = 'LATE';
  submit(WEEK_4, {
    data: { version: null, items },
    photo: { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' },
  });

  const after = leaderWeek(WEEK_4);
  assert.equal(after.submission.status, 'PENDING');
  // 화면의 선택지에 없는 상태도 다른 값으로 바꾸지 않는다.
  assert.equal(initialAdvStatuses(after)[items[0].enrollment_id], 'LATE');
});

test('낼 수 없는 주차는 내지 않은 출결을 비워 둔다', async (t) => {
  const { leaderWeek } = await setup(t);
  assert.deepEqual(initialAdvStatuses(leaderWeek(106)), {});
});

test('제출 사진은 jpg, png, webp 5MB까지 받고, PDF도 5MB까지 받는다', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp'])
    assert.equal(photoFileError({ type, size: 5 * BYTES_PER_MB }), null);
  assert.equal(photoFileError({ type: 'image/gif', size: 1 }), '사진 파일만 첨부할 수 있습니다.');
  assert.equal(
    photoFileError({ type: 'image/png', size: 5 * BYTES_PER_MB + 1 }),
    '사진은 5MB 이하만 첨부할 수 있습니다.',
  );
  assert.equal(pdfSizeError({ size: 5 * BYTES_PER_MB }), null);
  assert.equal(
    pdfSizeError({ size: 5 * BYTES_PER_MB + 1 }),
    'PDF는 5MB 이하만 첨부할 수 있습니다.',
  );
});

test('사진과 PDF의 합계는 6MB에서 요청 여유 64KB를 뺀 만큼 낼 수 있고, 새로 고르지 않은 파일은 세지 않는다', () => {
  const size = 3 * BYTES_PER_MB;
  const overhead = 64 * 1024;
  assert.equal(totalSizeError([{ size }, { size: size - overhead }]), null);
  assert.equal(totalSizeError([undefined, { size }]), null);
  assert.equal(
    totalSizeError([{ size }, { size: size - overhead + 1 }]),
    '사진과 PDF는 합해서 6MB까지 제출할 수 있습니다.',
  );
});

test('팀장은 담당 그룹 id를 보내야 주차를 읽고, 운영진은 없이도 읽는다', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-07-30T12:00:00+09:00') });
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const router = createRouter(MOCK_ROUTES);
  const loginAs = (accountId: number) =>
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId });
  const [leader] = queryAll<{ account_id: number; group_id: number }>(
    db,
    `SELECT a.id AS account_id, g.id AS group_id FROM admin_group_leader l
       JOIN member_enrollment e ON e.id = l.enrollment_id
       JOIN admin a ON a.member_id = e.member_id
       JOIN activity_group g ON g.id = l.current_group_id
      WHERE g.activity_season_id = ? AND g.group_type = 'ADV_TEAM' AND a.role = 'HOST'`,
    [SEASON],
  );
  const [other] = queryAll<{ id: number }>(
    db,
    `SELECT id FROM activity_group WHERE activity_season_id = ? AND group_type = 'ADV_TEAM'
       AND id <> ?`,
    [SEASON, leader.group_id],
  );
  const read = (query = '') =>
    router.dispatch(db, 'GET', `/api/v1/admin/attendance/seasons/${SEASON}/weeks${query}`) as {
      status: number;
    };
  const rejects = (query: string, status: number, code: string) =>
    assert.throws(
      () => read(query),
      (error: unknown) =>
        error instanceof ApiError && error.status === status && error.code === code,
    );

  loginAs(leader.account_id);
  assert.equal(read(`?group_id=${leader.group_id}`).status, 200);
  rejects('', 403, 'ACCESS_DENIED');
  rejects(`?group_id=${other.id}`, 403, 'ACCESS_DENIED');
  rejects('?group_id=999999', 403, 'ACCESS_DENIED');

  loginAs(1);
  assert.equal(read().status, 200);
  rejects('?group_id=999999', 404, 'GROUP_NOT_FOUND');
});
