import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { SessionDto } from '../src/entities/attendance/model/dto';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { teamAttendanceRoutes } from '../src/shared/api/mock/routes/teamAttendanceRoutes';
import { createDatabase, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql, seedSql } from './dbSql';

const TEAM_ID = 'base_27_analysis';

async function setup() {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const router = createRouter(teamAttendanceRoutes);
  const [{ id: memberId }] = queryAll<{ id: string }>(
    db,
    'SELECT id FROM team_members WHERE team_id = ? ORDER BY sort_order LIMIT 1',
    [TEAM_ID],
  );
  const weekNumOf = (status: string) =>
    queryAll<{ week_num: number }>(
      db,
      `SELECT w.week_num FROM semester_weeks sw JOIN weeks w ON w.id = sw.week_id
        WHERE sw.cohort = 27 AND sw.status = ? ORDER BY w.week_num LIMIT 1`,
      [status],
    )[0].week_num;
  const save = (weekNum: number, record: { status: string; memo?: string }) =>
    router.dispatch(db, 'PUT', `/api/v1/base-tracks/${TEAM_ID}/weeks/${weekNum}/attendance`, {
      records: [{ memberId, subType: '', ...record }],
    }) as SessionDto;
  const recordOf = (session: SessionDto) =>
    session.records.find((record) => record.memberId === memberId);
  return { save, recordOf, weekNumOf };
}

test('BASE의 지난 주차 출결을 정정하면 상태만 바뀌고 비고와 제출 완료는 그대로다', async () => {
  const { save, recordOf, weekNumOf } = await setup();
  const closedWeek = weekNumOf('CLOSED');
  save(closedWeek, { status: 'present', memo: '확인함' });

  const session = save(closedWeek, { status: 'late' });

  assert.equal(recordOf(session)?.status, 'late');
  assert.equal(recordOf(session)?.memo, '확인함');
  assert.equal(session.submitted, true);
});

test('BASE의 예정 주차 출결 저장은 409 WEEK_NOT_OPEN으로 거절한다', async () => {
  const { save, weekNumOf } = await setup();
  assert.throws(
    () => save(weekNumOf('UPCOMING'), { status: 'present' }),
    (error: unknown) =>
      error instanceof ApiError && error.status === 409 && error.code === 'WEEK_NOT_OPEN',
  );
});
