import assert from 'node:assert/strict';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import type {
  BaseSheet,
  SaveBaseRecordsRequest,
  SaveBaseRecordsResponse,
} from '../src/entities/attendance/api/baseAttendanceApi';
import type { AttendanceOverview } from '../src/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { recordWrite } from '../src/shared/api/mock/audit';
import { semesterRecordCounts } from '../src/shared/api/mock/semesterOps';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

// 26-2 반기(id 27)의 공통 21주차. 1~20주차는 마감, 22주차는 미래, 12주차는 휴강이다.
before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') }));
after(() => mock.timers.reset());

const BASE = '/api/v1/admin/attendance/base';
/** 26-2 엔지니어링 명단: 1주차 출석 기록이 있는 등록, 기록이 없는 등록, 분석 부문에서 병행하는 등록. */
const RECORDED = 26;
const UNRECORDED = 30;
const PARALLEL = 2;

async function setup() {
  const db = createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown) =>
    router.dispatch(db, method, path, body);
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const sheet = (query: string) =>
    (call('GET', `${BASE}/sheet?${query}`) as { data: BaseSheet }).data;
  const save = (weekId: number, cells: unknown[], track = 'ENGINEERING') =>
    (
      call('PUT', `${BASE}/records`, { week_id: weekId, track, cells }) as {
        data: SaveBaseRecordsResponse;
      }
    ).data;
  const recordOf = (weekId: number, enrollmentId: number, track = 'ENGINEERING') =>
    sheet(`week_id=${weekId}&track=${track}`).rows.find((row) => row.enrollment_id === enrollmentId)
      ?.cells[0].record ?? null;
  const count = (table: string) =>
    queryAll<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${table}`)[0].n;
  return { db, call, sheet, save, recordOf, count };
}

type Cell = SaveBaseRecordsRequest['cells'][number];
const newCell = (enrollment_id: number, status: Cell['status'] = 'PRESENT'): Cell => ({
  enrollment_id,
  status,
  record_id: null,
  version: null,
});

function rejects(run: () => unknown, status: number, code: string) {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.deepEqual([error.status, error.code], [status, code]);
    return true;
  });
}

test('ATT-37 반기 전체 조회', async () => {
  const { sheet, count } = await setup();
  const sessions = count('attendance_session');
  const data = sheet('season_id=27&track=ENGINEERING');

  assert.equal(data.weeks.length, 22);
  assert.ok(data.rows.every((row) => row.cells.length === 22));
  assert.equal(data.allowed_statuses.length, 7);
  const week = (no: number) => data.weeks[no - 1];
  // 엔지니어링은 수요일이다.
  assert.deepEqual([week(1).activity_week_no, week(1).session.held_on], [1, '2026-07-08']);
  assert.ok(week(1).session.session_id);
  assert.deepEqual(
    [week(12).is_void, week(12).activity_week_no, week(12).edit_blocked_reason],
    [true, null, 'SEASON_WEEK_VOIDED'],
  );
  assert.deepEqual(week(12).session, { session_id: null, held_on: null });
  assert.deepEqual([week(13).activity_week_no, week(13).session.held_on], [12, '2026-10-07']);
  assert.deepEqual([week(21).is_current, week(21).is_closed], [true, false]);
  assert.deepEqual([week(1).is_closed, week(1).can_edit, week(22).can_edit], [true, true, true]);
  assert.deepEqual(week(1).summary, {
    total_count: data.rows.length,
    recorded_count: 9,
    unrecorded_count: data.rows.length - 9,
    status_counts: [
      { status: 'PRESENT', count: 8 },
      { status: 'LATE', count: 1 },
    ],
  });
  assert.equal(count('attendance_session'), sessions);
});

test('ATT-37 병행 회원의 명단', async () => {
  const { sheet } = await setup();
  const engineering = sheet('week_id=101&track=ENGINEERING').rows;
  const parallelAt = engineering.map((row) => row.is_parallel);
  assert.deepEqual(parallelAt, [...parallelAt].sort());
  assert.equal(engineering.find((row) => row.enrollment_id === PARALLEL)?.is_parallel, true);
  const own = sheet('week_id=101&track=ANALYSIS').rows.find((r) => r.enrollment_id === PARALLEL);
  assert.equal(own?.is_parallel, false);
});

test('ATT-37 잘못된 조회 조건 거절', async () => {
  const { sheet } = await setup();
  rejects(() => sheet('season_id=27'), 400, 'MISSING_PARAMETER');
  rejects(() => sheet('season_id=27&track=ABC'), 400, 'INVALID_PARAMETER_TYPE');
  rejects(() => sheet('season_id=x&track=ANALYSIS'), 400, 'INVALID_PARAMETER_TYPE');
  rejects(() => sheet('track=ALL'), 400, 'INVALID_TRACK_SELECTION');
  rejects(() => sheet('track=ANALYSIS'), 400, 'INVALID_PARAMETER');
  rejects(() => sheet('week_id=99999&season_id=26&track=ANALYSIS'), 404, 'WEEK_NOT_FOUND');
  rejects(() => sheet('week_id=101&season_id=26&track=ANALYSIS'), 400, 'INVALID_PARAMETER');
  rejects(() => sheet('season_id=999&track=ANALYSIS'), 404, 'SEASON_NOT_FOUND');
});

test('ATT-37, ATT-38 권한 검사', async () => {
  const { db, sheet, save } = await setup();
  const host = queryAll<{ id: number }>(db, "SELECT id FROM admin WHERE role = 'HOST' LIMIT 1")[0];
  createRouter(MOCK_ROUTES).dispatch(db, 'PUT', '/api/v1/mock/admin-session', {
    accountId: host.id,
  });
  rejects(() => sheet('season_id=27&track=ANALYSIS'), 403, 'ACCESS_DENIED');
  rejects(() => save(101, [newCell(UNRECORDED)]), 403, 'ACCESS_DENIED');
});

test('ATT-38 최초 입력', async () => {
  const { db, save, recordOf } = await setup();
  const { session, summary, results } = save(109, [
    { ...newCell(UNRECORDED), reason: '최초 입력 사유' },
  ]);
  assert.equal(session.held_on, '2026-09-09');
  assert.equal(summary.recorded_count, 1);
  assert.deepEqual([results[0].result, results[0].error_code], ['CREATED', null]);
  assert.deepEqual([results[0].record?.version, results[0].record?.source], [0, 'DIRECT']);
  assert.deepEqual(recordOf(109, UNRECORDED), results[0].record);
  assert.deepEqual(
    queryAll(
      db,
      'SELECT action, before_json, reason, actor_admin_id FROM attendance_record_history',
    ),
    [{ action: 'CREATE', before_json: null, reason: null, actor_admin_id: 1 }],
  );
  const [log] = queryAll<{ action: string; target_ids: string }>(
    db,
    "SELECT action, target_ids FROM audit_log WHERE api_path LIKE '%/base/records'",
  );
  assert.deepEqual(log, { action: 'ATTENDANCE_EDIT', target_ids: '["base_27_eng"]' });
});

test('ATT-38 정정과 삭제의 사유 검사', async () => {
  const { db, save, recordOf } = await setup();
  const before = recordOf(101, RECORDED);
  assert.ok(before);
  const cell = { ...before, enrollment_id: RECORDED };
  const edit = (status: Cell['status'], version: number, reason?: string) =>
    save(101, [{ enrollment_id: RECORDED, status, record_id: cell.record_id, version, reason }])
      .results[0];

  for (const reason of [undefined, '짧음', '! ? . ~ 가나다라']) {
    const rejected = edit('LATE', 0, reason);
    assert.deepEqual([rejected.result, rejected.record], ['INVALID', before]);
  }
  assert.deepEqual(edit('LATE', 0, '가'.repeat(201)).record, null);
  assert.equal(edit('PRESENT', 0).result, 'UNCHANGED');
  const updated = edit('LATE', 0, ' 지각으로 정정 ');
  assert.deepEqual([updated.result, updated.record?.version], ['UPDATED', 1]);
  assert.equal(edit(null, 1).result, 'INVALID');
  assert.deepEqual(edit(null, 1, '잘못 입력한 기록').result, 'DELETED');
  assert.equal(recordOf(101, RECORDED), null);
  assert.deepEqual(
    queryAll(db, 'SELECT action, reason FROM attendance_record_history ORDER BY id'),
    [
      { action: 'UPDATE', reason: '지각으로 정정' },
      { action: 'DELETE', reason: '잘못 입력한 기록' },
    ],
  );
});

test('ATT-37 칸의 사유는 가장 최근 정정 사유이고, 첫 입력은 null이다', async () => {
  const { save, sheet } = await setup();
  const reasonOf = (enrollmentId: number, query = 'week_id=109') =>
    sheet(`${query}&track=ENGINEERING`)
      .rows.find((row) => row.enrollment_id === enrollmentId)
      ?.cells.find((cell) => cell.week_id === 109)?.reason;
  assert.equal(reasonOf(UNRECORDED), null);

  const created = save(109, [newCell(UNRECORDED), newCell(RECORDED)]).results[0].record;
  assert.ok(created);
  assert.equal(reasonOf(UNRECORDED), null);

  const edit = (status: Cell['status'], version: number, reason: string) =>
    save(109, [
      { enrollment_id: UNRECORDED, status, record_id: created.record_id, version, reason },
    ]);
  edit('LATE', 0, '지각으로 정정');
  assert.equal(reasonOf(UNRECORDED), '지각으로 정정');
  edit('EARLY_LEAVE', 1, '조퇴로 다시 정정');
  assert.equal(reasonOf(UNRECORDED, 'season_id=27'), '조퇴로 다시 정정');
  assert.equal(reasonOf(RECORDED), null);
  edit(null, 2, '잘못 입력한 기록');
  assert.equal(reasonOf(UNRECORDED), '잘못 입력한 기록');
});

test('ATT-38 버전 충돌', async () => {
  const { save, recordOf } = await setup();
  const latest = recordOf(101, RECORDED);
  assert.ok(latest);
  const { results } = save(101, [
    { ...newCell(RECORDED, 'LATE'), reason: '정정 사유입니다' },
    newCell(UNRECORDED),
  ]);
  assert.deepEqual(results[0], {
    enrollment_id: RECORDED,
    result: 'CONFLICT',
    error_code: 'OPTIMISTIC_LOCK_CONFLICT',
    record: latest,
  });
  assert.equal(results[1].result, 'CREATED');
  const stale = {
    enrollment_id: RECORDED,
    status: 'LATE',
    record_id: latest.record_id,
    version: 7,
  };
  assert.equal(save(101, [stale]).results[0].result, 'CONFLICT');
});

test('ATT-38 칸 단위 거절', async () => {
  const { save, sheet } = await setup();
  const { results } = save(110, [
    newCell(999999),
    { ...newCell(UNRECORDED), status: 'REMOTE' },
    { enrollment_id: RECORDED, record_id: null, version: null },
    { enrollment_id: 27, status: 'PRESENT', version: null },
    { ...newCell(28), record_id: 1 },
  ]);
  assert.deepEqual(
    results.map((item) => [item.result, item.error_code, item.record]),
    results.map(() => ['INVALID', 'INVALID_INPUT_VALUE', null]),
  );
  assert.ok(sheet('week_id=110&track=ENGINEERING').weeks[0].session.session_id);
});

test('ATT-38 요청 전체 거절', async () => {
  const { call, save, count } = await setup();
  const sessions = count('attendance_session');
  rejects(() => save(109, []), 400, 'INVALID_INPUT_VALUE');
  rejects(() => save(109, [newCell(30), newCell(30)]), 400, 'INVALID_INPUT_VALUE');
  rejects(() => save(109, [{ ...newCell(30), note: '비고' }]), 400, 'INVALID_INPUT_VALUE');
  rejects(() => save(109, [{ ...newCell(30), status: 'present' }]), 400, 'INVALID_INPUT_VALUE');
  rejects(() => save(109, [{ ...newCell(30), enrollment_id: '30' }]), 400, 'INVALID_INPUT_VALUE');
  rejects(() => call('PUT', `${BASE}/records`, { week_id: 109 }), 400, 'INVALID_INPUT_VALUE');
  rejects(() => save(109, [newCell(30)], 'ALL'), 400, 'INVALID_TRACK_SELECTION');
  rejects(() => save(99999, [newCell(30)]), 404, 'WEEK_NOT_FOUND');
  assert.equal(count('attendance_session'), sessions);
});

test('ATT-38 입력할 수 없는 주차', async () => {
  const { db, save, sheet } = await setup();
  const weekOf = (seasonId: number, no: number) =>
    queryAll<{ id: number }>(
      db,
      'SELECT id FROM season_week WHERE activity_season_id = ? AND week_no = ?',
      [seasonId, no],
    )[0].id;
  const blocked = (weekId: number, code: string) => {
    rejects(() => save(weekId, [newCell(UNRECORDED)]), 409, code);
    const [week] = sheet(`week_id=${weekId}&track=ENGINEERING`).weeks;
    assert.deepEqual([week.can_edit, week.edit_blocked_reason], [false, code]);
  };
  blocked(weekOf(26, 2), 'SEASON_ARCHIVED');
  blocked(weekOf(28, 2), 'SEASON_NOT_ACTIVE');
  blocked(112, 'SEASON_WEEK_VOIDED');

  // BASE 시작일을 3주차로 미룬 반기.
  execute(db, "UPDATE activity_season SET base_start_on = '2026-07-22' WHERE id = 27");
  blocked(102, 'BASE_NOT_STARTED');
  execute(db, 'UPDATE season_week SET is_void = 1 WHERE id = 102');
  blocked(102, 'BASE_NOT_STARTED');
  assert.equal(sheet('week_id=103&track=ENGINEERING').weeks[0].activity_week_no, 1);
  // 시작일이 방학과 학기 사이의 빈 주에 있는 반기.
  execute(db, "UPDATE activity_season SET base_start_on = '2026-08-25' WHERE id = 27");
  blocked(101, 'BASE_NOT_STARTED');
});

test('ATT-38 미래 주차, 병행 부문 입력', async () => {
  const { save, recordOf } = await setup();
  assert.equal(save(122, [newCell(UNRECORDED)]).results[0].result, 'CREATED');
  assert.equal(save(122, [newCell(PARALLEL, 'LATE')]).results[0].result, 'CREATED');
  assert.equal(recordOf(122, PARALLEL)?.status, 'LATE');
  assert.equal(recordOf(122, PARALLEL, 'ANALYSIS'), null);
});

// ─── 옛 경로(base-tracks) 연결 ───

const OLD_WEEK = '/api/v1/base-tracks/base_27_eng/weeks/3';
interface OldSession {
  submitted: boolean;
  records: { memberId: string; status: string; memo: string | null }[];
}

test('옛 경로로 저장한 상태는 새 출석부의 상태로 바뀌고, 비고와 제출 표시는 남는다', async () => {
  const { call, sheet, recordOf } = await setup();
  const memberId = 'base_27_eng_74';
  const put = (status: string, memo?: string | null) =>
    (
      call('PUT', `${OLD_WEEK}/attendance`, { records: [{ memberId, status, memo }] }) as OldSession
    ).records.find((record) => record.memberId === memberId);
  const pairs = {
    present: 'PRESENT',
    late: 'LATE',
    earlyLeave: 'EARLY_LEAVE',
    absent: 'EXCUSED_ABSENCE',
    excusedAbsent: 'APPROVED_ABSENCE',
    unexcusedLate: 'UNEXCUSED_LATE',
    unexcusedAbsent: 'UNEXCUSED_ABSENCE',
  };
  Object.entries(pairs).forEach(([legacy, status], version) => {
    assert.equal(put(legacy, '비고')?.status, legacy);
    const record = recordOf(103, RECORDED);
    assert.deepEqual([record?.status, record?.version], [status, version]);
  });
  // memo를 보내지 않으면 비고를 유지하고, 같은 상태면 버전도 그대로다.
  assert.equal(put('unexcusedAbsent')?.memo, '비고');
  assert.equal(recordOf(103, RECORDED)?.version, 6);
  assert.equal(put('unmarked', null)?.memo, null);
  assert.equal(recordOf(103, RECORDED), null);

  const submitted = call('POST', `${OLD_WEEK}/submit`, {
    records: [{ memberId, status: 'late', memo: '10분' }],
  }) as { session: OldSession; resubmitted: boolean };
  assert.deepEqual([submitted.session.submitted, submitted.resubmitted], [true, false]);
  assert.equal(recordOf(103, RECORDED)?.status, 'LATE');
  assert.equal(sheet('week_id=103&track=ENGINEERING').weeks[0].session.held_on, '2026-07-22');
});

/** 26-2 점수 집계(ATT-72)에서 그 등록의 줄. */
const scoreRowOf = (call: Awaited<ReturnType<typeof setup>>['call'], id: number, unit = 'SEASON') =>
  (
    call('GET', `/api/v1/admin/attendance/seasons/27/scores?unit=${unit}`) as { data: SeasonScores }
  ).data.rows.find((row) => row.enrollment_id === id);
const sessionSectionOf = (...args: Parameters<typeof scoreRowOf>) =>
  scoreRowOf(...args)?.scores.find((part) => part.kind === 'SESSION');

test('새 경로로 저장한 옛 트랙원의 공통 3주차 기록은 옛 화면 조회에 보인다', async () => {
  const { call, save } = await setup();
  save(103, [newCell(RECORDED, 'LATE')]);
  const team = call('GET', '/api/v1/base-tracks/base_27_eng') as {
    sessions: (OldSession & { weekNum: number })[];
  };
  assert.equal(
    team.sessions
      .find((session) => session.weekNum === 3)
      ?.records.find((record) => record.memberId === 'base_27_eng_74')?.status,
    'late',
  );
});

test('공통 17주차 이후 기록과 옛 트랙원이 아닌 회원의 기록도 점수와 출결 종합에 들어간다', async () => {
  const { call, save } = await setup();
  save(118, [newCell(RECORDED, 'LATE'), newCell(UNRECORDED, 'EXCUSED_ABSENCE')]);
  // 22주차는 미래 주차다.
  save(122, [newCell(RECORDED, 'LATE')]);
  const { rows } = (
    call('GET', '/api/v1/admin/attendance/seasons/27/overview?activity_type=BASE') as {
      data: AttendanceOverview;
    }
  ).data;
  for (const [id, score, status] of [
    [RECORDED, -2, 'LATE'],
    [UNRECORDED, -3, 'EXCUSED_ABSENCE'],
  ] as const) {
    assert.equal(sessionSectionOf(call, id)?.subtotal, score);
    assert.equal(sessionSectionOf(call, id, 'SEMESTER')?.subtotal, score);
    assert.equal(sessionSectionOf(call, id, 'VACATION')?.subtotal, 0);
    const row = rows.find((item) => item.enrollment_id === id);
    assert.equal(row?.cells.find((cell) => cell.column_key === 'BASE:118')?.status, status);
  }

  const { teams } = call('GET', '/api/v1/attendance/scores?group=BASE&semester=26-2') as {
    teams: { members: { memberId: string; totalScore: number }[] }[];
  };
  assert.equal(
    teams.flatMap((team) => team.members).find((item) => item.memberId === 'base_27_eng_74')
      ?.totalScore,
    -2,
  );
});

test('병행 부문의 공통 17주차 이후 연속 결석은 마감된 주차만 병행 점수에 들어간다', async () => {
  const { call, save } = await setup();
  const parallelOf = () =>
    sessionSectionOf(call, PARALLEL)?.details.find((item) => item.rule_key === 'PARALLEL_ABSENCE');
  // 21주차는 아직 마감되지 않았다.
  for (const weekId of [118, 119, 120, 121]) save(weekId, [newCell(PARALLEL, 'EXCUSED_ABSENCE')]);
  assert.equal(parallelOf(), undefined);
  save(117, [newCell(PARALLEL, 'EXCUSED_ABSENCE')]);
  assert.equal(parallelOf()?.subtotal, -20);
});

test('기록이 없는 등록 회원의 대상 주차 수와 출석률', async () => {
  const { call } = await setup();
  const attendance = scoreRowOf(call, UNRECORDED)?.attendance;
  assert.deepEqual([attendance?.target_week_count, attendance?.attendance_rate], [8, 0]);
});

test('옛 트랙원이 아닌 회원도 병행 부문 기록이 있으면 병행을 해제할 수 없다', async () => {
  const { db, call, save } = await setup();
  const setParallel = (parallel_track: string | null) => {
    const [{ version }] = queryAll<{ version: number }>(
      db,
      'SELECT version FROM member_enrollment WHERE id = 10',
    );
    return call('PATCH', '/api/v1/admin/attendance/enrollments/10', { version, parallel_track });
  };
  setParallel('ENGINEERING');
  save(101, [newCell(10, 'LATE')]);
  rejects(() => setParallel(null), 409, 'ENROLLMENT_IN_USE');
});

/** 26-1 출결 관리 점수에서 옛 8주차(공통 10주차)에 지각한 회원의 줄. */
const managedRowOf = (call: Awaited<ReturnType<typeof setup>>['call'], query: string) =>
  (
    call('GET', `/api/v1/attendance/scores?group=BASE&semester=26-1&${query}`) as {
      teams: {
        members: {
          memberId: string;
          totalScore: number;
          weeks: { weekNum: number; status: string; points: number }[];
        }[];
      }[];
    }
  ).teams
    .flatMap((team) => team.members)
    .find((member) => member.memberId === 'base_26_analysis_6');

test('출결 관리의 방학·학기 총점은 그 탭에 보이는 칸의 감점 합이다', async () => {
  const { call } = await setup();
  const { sessions } = call('GET', '/api/v1/base-tracks/base_26_analysis') as {
    sessions: (OldSession & { weekNum: number })[];
  };
  // 이 회원의 감점은 지각(-1)뿐이다.
  const visibleScore = (isVisible: (weekNum: number) => boolean) =>
    0 -
    sessions
      .filter((session) => isVisible(session.weekNum))
      .flatMap((session) => session.records)
      .filter((record) => record.memberId === 'base_26_analysis_6' && record.status === 'late')
      .length;
  const totalOf = (period: string) =>
    managedRowOf(call, `period=${encodeURIComponent(period)}`)?.totalScore;
  assert.deepEqual([totalOf('방학'), totalOf('학기')], [-2, 0]);
  assert.equal(
    totalOf('방학'),
    visibleScore((weekNum) => weekNum <= 8),
  );
  assert.equal(
    totalOf('학기'),
    visibleScore((weekNum) => weekNum > 8),
  );
});

test('weekNum을 준 BASE 점수 조회는 그 공통 주차 하나만 준다', async () => {
  const { call } = await setup();
  assert.deepEqual(managedRowOf(call, 'weekNum=10')?.weeks, [
    { weekNum: 10, status: 'late', points: -1 },
  ]);
});

test('기록이 있는 회원을 옛 경로로 트랙에 넣어도 기록이 남고, 트랙을 지우면 출석부도 지운다', async () => {
  const { db, call, save, recordOf } = await setup();
  save(103, [newCell(UNRECORDED, 'LATE')]);
  const [{ member_id }] = queryAll<{ member_id: number }>(
    db,
    'SELECT member_id FROM member_enrollment WHERE id = ?',
    [UNRECORDED],
  );
  call('POST', '/api/v1/base-tracks', {
    semester: '26-2',
    track: 'ENGINEERING',
    memberIds: [member_id],
  });
  assert.equal(recordOf(103, UNRECORDED)?.status, 'LATE');
  assert.equal(recordOf(101, RECORDED)?.version, 0);

  execute(db, "DELETE FROM teams WHERE id = 'base_27_eng'");
  assert.equal(recordOf(101, RECORDED), null);
  assert.deepEqual(db.exec('PRAGMA foreign_key_check'), []);
});

test('옛 주차의 기록은 휴강과 BASE 시작 전 주를 건너뛴 그 날짜의 주차에 들어간다', async () => {
  const { sheet } = await setup();
  // 26-1은 공통 1주차가 BASE 시작 전이고 8주차가 휴강이라, 옛 7주차가 공통 9주차다.
  const { weeks, rows } = sheet('season_id=26&track=ANALYSIS');
  const at = (no: number) => weeks[no - 1];
  for (const no of [1, 8]) {
    assert.deepEqual(at(no).session, { session_id: null, held_on: null });
    assert.equal(at(no).summary.recorded_count, 0);
  }
  assert.deepEqual([at(9).activity_week_no, at(9).session.held_on], [7, '2026-02-26']);
  const statuses = rows
    .find((row) => row.member_id === 1077)
    ?.cells.map((cell) => cell.record?.status);
  assert.deepEqual(statuses?.slice(0, 4), [undefined, 'PRESENT', 'LATE', 'PRESENT']);
});

test('주차 날짜를 나중에 바꿔도 옛 주차의 기록은 그 주차에 그대로 보인다', async () => {
  const { db, call } = await setup();
  const load = () => call('GET', '/api/v1/base-tracks/base_27_eng');
  const before = load();
  execute(
    db,
    "UPDATE cohort_week_dates SET date = '2026-09-07' WHERE cohort = 27 AND week_num = 1",
  );
  assert.deepEqual(load(), before);
});

test('주차 날짜를 바꾼 뒤 저장해도 옛 주차의 세션은 하나이고 감점도 한 번이다', async () => {
  const { db, call, save } = await setup();
  const memberId = 'base_27_eng_74';
  const seasonScore = () =>
    (
      call('GET', '/api/v1/attendance/scores?group=BASE&semester=26-2') as {
        teams: { members: { memberId: string; totalScore: number }[] }[];
      }
    ).teams
      .flatMap((team) => team.members)
      .find((member) => member.memberId === memberId)?.totalScore;
  const weekNums = () =>
    (
      call('GET', '/api/v1/base-tracks/base_27_eng') as { sessions: { weekNum: number }[] }
    ).sessions.map((session) => session.weekNum);
  execute(db, "UPDATE semester_weeks SET status = 'OPEN' WHERE cohort = 27");
  call('POST', '/api/v1/base-tracks', {
    semester: '26-2',
    track: 'ENGINEERING',
    memberIds: [79],
    weekDates: { 1: '2026-09-07' },
  });
  call('PUT', '/api/v1/base-tracks/base_27_eng/weeks/1/attendance', {
    records: [{ memberId, status: 'absent' }],
  });
  assert.deepEqual(weekNums(), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(seasonScore(), -3);

  // 2026-09-07이 든 공통 9주차에 새 경로로 저장하면 옛 1주차와 겹치지 않는다.
  save(109, [newCell(UNRECORDED)]);
  assert.deepEqual(weekNums(), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(seasonScore(), -3);
});

test('두 주차의 날짜가 같은 주에 들어도 BASE 트랙은 주차마다 세션을 만든다', async () => {
  const { db, call } = await setup();
  execute(db, "DELETE FROM teams WHERE id = 'base_27_eng'");
  const team = call('POST', '/api/v1/base-tracks', {
    semester: '26-2',
    track: 'ENGINEERING',
    memberIds: [74, 75],
    weekDates: { 1: '2026-07-14' },
  }) as { sessions: { weekNum: number }[] };
  assert.deepEqual(
    team.sessions.map((session) => session.weekNum),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
});

test('휴강 미리보기는 새 경로로 저장한 BASE 기록도 센다', async () => {
  const { call, save } = await setup();
  const impact = () =>
    (
      call('PATCH', '/api/v1/admin/attendance/weeks/113/void?dry_run=true', { is_void: true }) as {
        data: { impact: { session_count: number; record_count: number } };
      }
    ).data.impact;
  const before = impact();
  save(113, [newCell(UNRECORDED), newCell(28)]);
  const after = impact();
  assert.deepEqual(
    [after.session_count - before.session_count, after.record_count - before.record_count],
    [1, 2],
  );
});

// ─── 시드의 점수(2026-12-01 기준) ───

test('시드의 BASE 기록이 공통 주차 순서로 빠짐없이 점수에 들어간다', async () => {
  const { db, call } = await setup();
  const scoresOf = (semester: string) => {
    const { teams } = call('GET', `/api/v1/attendance/scores?group=BASE&semester=${semester}`) as {
      teams: {
        members: { memberId: string; totalScore: number; weeks: { status: string }[] }[];
      }[];
    };
    return Object.fromEntries(
      teams.flatMap((team) =>
        team.members.map((member) => [
          member.memberId,
          `${member.weeks.flatMap((week) => (week.status === 'unmarked' ? [] : week.status)).join(' ')} = ${member.totalScore}`,
        ]),
      ),
    );
  };
  assert.deepEqual(scoresOf('25-2'), {
    base_25_analysis_6:
      'present present present present present present present present present present present present present present present present = 0',
    base_25_analysis_7:
      'present present late present present present present present present present present present present present present present = -1',
    base_25_analysis_14:
      'present present present present present excusedAbsent present present present present present present present present present present = 0',
    base_25_vis_8:
      'present present present present present present present present present present present present present present present present = 0',
    base_25_vis_9:
      'present present present present earlyLeave present present present present absent present present present present present present = -4',
    base_25_vis_13:
      'present present present present present present present present present present present present present present present present = 0',
    base_25_eng_10:
      'present present present present present present present present present present present present present present present present = 0',
    base_25_eng_11:
      'present present present present present present present present present present present late present present present present = -1',
    base_25_eng_12:
      'present excusedAbsent present present present present present present present present present present present present present present = 0',
    base_25_eng_14:
      'present present present present absent present present present present present present present present present present present = -3',
  });
  assert.deepEqual(scoresOf('26-1'), {
    base_26_analysis_15:
      'present present excusedAbsent present present present present excusedAbsent present present present present late present present present = -1',
    base_26_analysis_16:
      'excusedAbsent present present present present excusedAbsent present present present present present present present present present present = 0',
    base_26_analysis_6: 'present late present present present present present late = -2',
    base_26_analysis_7: 'present present present late present present present present = -1',
    base_26_analysis_1076:
      'present present present present present present present present present present present present present present present present = 0',
    base_26_analysis_1077:
      'present late present absent present present present present present earlyLeave present present absent present present present = -8',
    base_26_analysis_1078:
      'unexcusedAbsent present absent present unexcusedAbsent present absent present present unexcusedAbsent present present absent present present unexcusedAbsent = -25',
    base_26_analysis_1095:
      'unexcusedLate present unexcusedLate present present unexcusedAbsent unexcusedLate present absent present present unexcusedAbsent present present present present = -15',
    base_26_analysis_1084:
      'present present present present late present present present present present present present present present present present = -1',
    base_26_analysis_1094:
      'present absent present absent present unexcusedAbsent present present absent present absent present present absent present present = -19',
    base_26_vis_17:
      'excusedAbsent present present present present excusedAbsent present present present absent present present present late present present = -4',
    base_26_vis_8: 'present present late present present present present present = -1',
    base_26_vis_9: 'late present present present present late late present = -3',
    base_26_vis_1083:
      'present present present present present present present present present present present present present present present present = 0',
    base_26_vis_1084:
      'present present present present present present present present present present present present present present present present = 0',
    base_26_vis_1087:
      'present earlyLeave present present late present present present present present excusedAbsent present present present present present = -2',
    base_26_eng_18:
      'present present late present present present present present present present unexcusedAbsent present present present absent present = -8',
    base_26_eng_10: 'present present present late present present present present = -1',
    base_26_eng_11: 'present present present late late present present present = -2',
    base_26_eng_1090:
      'present present present excusedAbsent present present present present present present present present present present present present = 0',
    base_26_eng_1093:
      'absent present present present absent present present present late present present unexcusedAbsent present present present present = -11',
    base_26_eng_1094:
      'present present present present present present late present present present present present present present present present = -1',
    base_26_eng_1087: 'present present absent present present = -3',
  });
  assert.deepEqual(scoresOf('26-2'), {
    base_27_analysis_71: 'present present = 0',
    base_27_analysis_72: 'present present = 0',
    base_27_analysis_81: 'present present = 0',
    base_27_analysis_83: 'late present = -1',
    base_27_analysis_46: 'late present = -1',
    base_27_analysis_73: 'present present = 0',
    base_27_analysis_78: 'present absent = -3',
    base_27_analysis_48: 'unexcusedLate unexcusedLate unexcusedLate = -4',
    base_27_analysis_49: 'earlyLeave excusedAbsent = -1',
    base_27_analysis_56: 'unexcusedAbsent present = -4',
    base_27_analysis_86: 'present present present = 0',
    base_27_analysis_87: 'present present present = 0',
    base_27_analysis_97: 'absent absent = -6',
    base_27_vis_78: 'present present = 0',
    base_27_vis_79: 'present present = 0',
    base_27_vis_80: 'present present = 0',
    base_27_vis_45: 'late present = -1',
    base_27_vis_82: 'present present = 0',
    base_27_vis_50: 'unexcusedLate unexcusedAbsent present = -5',
    base_27_vis_89: 'present present present = 0',
    base_27_vis_91: 'absent earlyLeave = -4',
    base_27_vis_87: 'absent unexcusedAbsent absent = -10',
    base_27_eng_74: 'present present = 0',
    base_27_eng_75: 'late present = -1',
    base_27_eng_76: 'present present = 0',
    base_27_eng_77: 'present present = 0',
    base_27_eng_47: 'present excusedAbsent = 0',
    base_27_eng_71: 'present late = -1',
    base_27_eng_72: 'present present = 0',
    base_27_eng_97: 'present late present = -1',
    base_27_eng_86: 'present absent = -3',
  });
  assert.deepEqual(
    [25, 26, 27].map((seasonId) => semesterRecordCounts(db, seasonId).attendance),
    [503, 1019, 1406],
  );

  // 반기 점수: 회원 id → 세션 점수. 본래 부문과 병행 부문을 함께 센다. 0점은 뺀다.
  const sessionScores = (unit: string) =>
    Object.fromEntries(
      (
        call('GET', `/api/v1/admin/attendance/seasons/27/scores?unit=${unit}`) as {
          data: SeasonScores;
        }
      ).data.rows
        .filter((row) => row.season_role === 'BASE')
        .map((row) => [row.member_id, row.scores.find((s) => s.kind === 'SESSION')?.subtotal ?? 0])
        .filter(([, score]) => score !== 0),
    );
  const vacation = {
    45: -1,
    46: -1,
    48: -4,
    49: -1,
    50: -5,
    56: -4,
    71: -1,
    75: -1,
    78: -3,
    83: -1,
    86: -3,
    87: -10,
    91: -4,
    97: -7,
  };
  assert.deepEqual(sessionScores('VACATION'), vacation);
  assert.deepEqual(sessionScores('SEASON'), { ...vacation, 86: -13 });
  assert.deepEqual(sessionScores('SEMESTER'), {});
});
