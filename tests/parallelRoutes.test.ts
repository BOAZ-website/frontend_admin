import assert from 'node:assert/strict';
import test, { after, before, mock } from 'node:test';

import initSqlJs from 'sql.js';

import type { AttendanceOverview } from '../src/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { toRosterEntry, updateEnrollment } from '../src/entities/cohort/api/seasonApi';
import type { Enrollment } from '../src/entities/cohort/model/seasonDto';
import { ApiError } from '../src/shared/api/apiError';
import { api } from '../src/shared/api/client';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { seedArchivedSeasonScores } from '../src/shared/api/mock/routes/seasonScoreRoutes';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';

// 26-2 반기(id 27)의 방학 주차가 모두 끝나고 학기가 진행 중인 날로 고정한다.
before(() => mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00+09:00') }));
after(() => mock.timers.reset());

const BASE = '/api/v1/admin/attendance';
const QUIT = {
  parallel_quit_on: '2026-10-05',
  parallel_quit_type: 'GIVE_UP',
  parallel_quit_reason: '취업으로 병행 세션 참여가 어려움',
};

// 개발 시드의 병행 회원: 71, 72는 분석(본래)과 엔지니어링(병행), 78은 시각화(본래)와 분석(병행).
async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schemaSql, `${seedSql}\n${devSeedSql}`);
  const router = createRouter(MOCK_ROUTES);
  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, body?: unknown) =>
    router.dispatch(db, method, path, body);
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const enrollmentOf = (memberId: number) =>
    queryAll<{ id: number; version: number }>(
      db,
      'SELECT id, version FROM member_enrollment WHERE activity_season_id = 27 AND member_id = ?',
      [memberId],
    )[0];
  const patch = (memberId: number, body: Record<string, unknown>) => {
    const { id, version } = enrollmentOf(memberId);
    return (
      call('PATCH', `${BASE}/enrollments/${id}`, { version, ...body }) as { data: Enrollment }
    ).data;
  };
  /** 점수 API(ATT-72)의 세션 상세에서 [항목, 소계]. */
  const sessionOf = (memberId: number, unit = 'SEASON') =>
    (call('GET', `${BASE}/seasons/27/scores?unit=${unit}`) as { data: SeasonScores }).data.rows
      .find((row) => row.member_id === memberId)
      ?.scores.find((score) => score.kind === 'SESSION')
      ?.details.map((detail) => [detail.rule_key, detail.subtotal]) ?? [];
  const parallelOf = (memberId: number, unit = 'SEASON') =>
    sessionOf(memberId, unit).filter(([key]) => String(key).startsWith('PARALLEL_'));
  /** BASE 출결 관리 점수 API에서 그 회원의 [부문, 총점]. 총점에 병행 점수는 들어가지 않는다. */
  const baseLines = (memberId: number, period: string) =>
    (
      call(
        'GET',
        `/api/v1/attendance/scores?group=BASE&semester=${encodeURIComponent('26-2')}&period=${encodeURIComponent(period)}`,
      ) as {
        teams: {
          track: string;
          members: { userId: number; totalScore: number }[];
        }[];
      }
    ).teams.flatMap((team) =>
      team.members
        .filter((member) => member.userId === memberId)
        .map((member) => [team.track, member.totalScore]),
    );
  return { db, call, patch, sessionOf, parallelOf, baseLines };
}

function apiError(work: () => unknown): ApiError {
  try {
    work();
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('오류가 나지 않았습니다.');
}

test('병행 포기는 반기 전체 점수와 학기 출결 관리 줄에만 -10점, 불가항력 포기는 0점이다', async () => {
  const { patch, parallelOf, baseLines } = await setup();
  assert.deepEqual(parallelOf(71), []);

  const saved = patch(71, QUIT);
  assert.equal(saved.parallel_quit_type, 'GIVE_UP');
  assert.equal(saved.parallel_track, 'ENGINEERING');
  assert.deepEqual(parallelOf(71), [['PARALLEL_QUIT', -10]]);
  assert.deepEqual(parallelOf(71, 'SEMESTER'), []);
  assert.deepEqual(parallelOf(71, 'VACATION'), []);
  // 병행 부문(엔지니어링) 줄: 방학에는 지각 -1만. 학기에도 병행 점수 -10은 출결 관리 총점에 넣지 않는다.
  assert.deepEqual(baseLines(71, '방학'), [
    ['ANALYSIS', 0],
    ['ENGINEERING', -1],
  ]);
  assert.deepEqual(baseLines(71, '학기'), [
    ['ANALYSIS', 0],
    ['ENGINEERING', 0],
  ]);

  patch(71, { parallel_quit_type: 'FORCE_MAJEURE' });
  assert.deepEqual(parallelOf(71), []);
});

test('병행 부문을 연속 4주 결석하면 -20점이고, 포기일부터의 주차는 세지 않는다', async () => {
  const { db, patch, sessionOf, parallelOf } = await setup();
  // 회원 78은 분석(병행) 2주차 결석이다. 3~5주차 결석을 더해 연속 4주로 만든다.
  for (const week of ['w3', 'w4', 'w5']) {
    execute(
      db,
      `INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status)
       VALUES ('base_27_analysis', ?, 'base_27_analysis_78', '', 'absent')`,
      [week],
    );
  }
  assert.deepEqual(parallelOf(78), [['PARALLEL_ABSENCE', -20]]);
  assert.deepEqual(
    sessionOf(78).find(([key]) => key === 'EXCUSED_ABSENCE'),
    ['EXCUSED_ABSENCE', -12],
  );

  // 3주차 안의 날에 포기하면 3주차부터는 세지 않아 결석은 2주차 1회만 남는다.
  const [week3] = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE activity_season_id = 27 AND week_no = 3',
  );
  patch(78, { ...QUIT, parallel_quit_on: week3.start_date });
  assert.deepEqual(parallelOf(78), [['PARALLEL_QUIT', -10]]);
  assert.deepEqual(
    sessionOf(78).find(([key]) => key === 'EXCUSED_ABSENCE'),
    ['EXCUSED_ABSENCE', -3],
  );
});

test('병행 완료 가점은 반기를 마감한 뒤에만, 포기하지 않은 회원에게 준다', async () => {
  const { db, patch, parallelOf } = await setup();
  patch(71, QUIT);
  assert.deepEqual(parallelOf(72), []);
  execute(db, "UPDATE activity_season SET status = 'ARCHIVED' WHERE id = 27");
  seedArchivedSeasonScores(db);
  assert.deepEqual(parallelOf(72), [['PARALLEL_COMPLETE', 10]]);
  assert.deepEqual(parallelOf(72, 'SEMESTER'), []);
  assert.deepEqual(parallelOf(71), [['PARALLEL_QUIT', -10]]);
});

test('ATT-21 병행 포기 정보는 세 값을 함께 받고 사유, 날짜, 병행 부문을 검사한다', async () => {
  const { patch } = await setup();
  const invalid = (memberId: number, body: Record<string, unknown>) => {
    const error = apiError(() => patch(memberId, body));
    assert.equal(error.status, 400);
    assert.equal(error.code, 'INVALID_INPUT_VALUE');
  };
  invalid(71, { parallel_quit_on: QUIT.parallel_quit_on });
  invalid(71, { ...QUIT, parallel_quit_reason: '바쁨!!' });
  invalid(71, { ...QUIT, parallel_quit_on: '2025-01-01' });
  invalid(71, { ...QUIT, parallel_quit_type: 'OTHER' });
  // 병행 부문을 지우면서 포기 정보를 남길 수 없다.
  invalid(71, { ...QUIT, parallel_track: null });

  const saved = patch(71, QUIT);
  assert.deepEqual(
    [saved.parallel_quit_on, saved.parallel_quit_type, saved.parallel_quit_reason],
    [QUIT.parallel_quit_on, QUIT.parallel_quit_type, QUIT.parallel_quit_reason],
  );
  // 다른 값만 고치면 포기 정보는 그대로다.
  assert.equal(patch(71, { note: '비고만 수정' }).parallel_quit_type, 'GIVE_UP');
  const cleared = patch(71, {
    parallel_quit_on: null,
    parallel_quit_type: null,
    parallel_quit_reason: null,
  });
  assert.equal(cleared.parallel_quit_on, null);
  assert.equal(cleared.parallel_quit_type, null);
});

test('포기 취소는 포기 정보 세 값을 null로 보내고 서버가 지운다', async (t) => {
  const { patch } = await setup();
  const quitted = patch(71, QUIT);
  const sent = t.mock.method(api, 'patch', async () => undefined);
  await updateEnrollment(quitted.id, quitted.version, { parallelQuit: null });
  const body = sent.mock.calls[0]?.arguments[1] as Record<string, unknown>;
  assert.deepEqual(body, {
    version: quitted.version,
    parallel_quit_on: null,
    parallel_quit_type: null,
    parallel_quit_reason: null,
  });
  assert.equal(patch(71, body).parallel_quit_on, null);
});

test('병행 부문 출결 여부는 본래 부문 출결과 따로 알린다', async () => {
  const { db, patch } = await setup();
  const flags = () => {
    const row = patch(71, {});
    return [row.has_attendance, row.has_parallel_attendance];
  };
  assert.deepEqual(flags(), [true, true]);
  execute(
    db,
    `UPDATE attendance_records SET status = 'unmarked' WHERE member_id IN (
       SELECT tm.id FROM base_track_members tm JOIN base_tracks t ON t.id = tm.team_id
        WHERE t.semester_cohort = 27 AND tm.user_id = 71 AND t.track = 'ENGINEERING')`,
  );
  assert.deepEqual(flags(), [true, false]);
  assert.equal(toRosterEntry(patch(71, {})).hasParallelAttendance, false);
});

test('병행 출결 필드가 없는 응답은 has_attendance와 관계없이 잠그지 않는다', async () => {
  const { patch } = await setup();
  const item = patch(71, {});
  delete item.has_parallel_attendance;
  assert.equal(toRosterEntry({ ...item, has_attendance: true }).hasParallelAttendance, false);
  assert.equal(toRosterEntry({ ...item, has_attendance: false }).hasParallelAttendance, false);
});

/** 27 반기에 ADV 팀을 만들고 회원을 넣는다. attended면 그 팀에 출석 한 건을 남긴다. */
function joinAdvTeam(
  db: Awaited<ReturnType<typeof setup>>['db'],
  memberId: number,
  track: string,
  attended: boolean,
) {
  execute(
    db,
    "INSERT INTO activity_group (activity_season_id, group_type, name, track, planned_sessions) VALUES (27, 'ADV_TEAM', ?, ?, NULL)",
    [`시험 ${memberId}`, track],
  );
  const [{ id }] = queryAll<{ id: number }>(db, 'SELECT MAX(id) AS id FROM activity_group');
  execute(
    db,
    `INSERT INTO group_membership (group_id, enrollment_id)
     SELECT ?, id FROM member_enrollment WHERE activity_season_id = 27 AND member_id = ?`,
    [id, memberId],
  );
  if (!attended) return;
  execute(
    db,
    "INSERT INTO attendance_session (activity_season_id, activity_type, week_id, group_id) VALUES (27, 'ADV', 101, ?)",
    [id],
  );
  execute(
    db,
    `INSERT INTO attendance_record (session_id, enrollment_id, status, source)
     SELECT s.id, gm.enrollment_id, 'PRESENT', 'DIRECT'
       FROM attendance_session s JOIN group_membership gm ON gm.group_id = s.group_id WHERE s.group_id = ?`,
    [id],
  );
}

/** 병행 부문(엔지니어링)과 본래 부문 가운데 고른 출결을 unmarked로 바꾼다. */
const unmark = (db: Awaited<ReturnType<typeof setup>>['db'], memberId: number, track?: string) =>
  execute(
    db,
    `UPDATE attendance_records SET status = 'unmarked' WHERE member_id IN (
       SELECT tm.id FROM base_track_members tm JOIN base_tracks t ON t.id = tm.team_id
        WHERE t.semester_cohort = 27 AND tm.user_id = ? AND t.track = COALESCE(?, t.track))`,
    [memberId, track ?? null],
  );

test('ADV 회원도 병행 부문 팀의 출결만 병행 출결로 본다', async () => {
  const { db, patch } = await setup();
  unmark(db, 71);
  execute(
    db,
    "UPDATE member_enrollment SET season_role = 'ADV' WHERE activity_season_id = 27 AND member_id = 71",
  );
  joinAdvTeam(db, 71, 'ANALYSIS', true);
  assert.equal(patch(71, {}).has_parallel_attendance, false);
  joinAdvTeam(db, 71, 'ENGINEERING', true);
  assert.equal(patch(71, {}).has_parallel_attendance, true);
});

test('ATT-21 시작한 병행은 바꾸거나 지우지 못하고, 비고 수정과 포기 입력은 된다', async () => {
  const { patch } = await setup();
  for (const parallel_track of ['VISUALIZATION', null]) {
    const error = apiError(() => patch(71, { parallel_track }));
    assert.equal(error.status, 409);
    assert.equal(error.code, 'ENROLLMENT_IN_USE');
    assert.equal(patch(71, {}).parallel_track, 'ENGINEERING');
  }
  assert.equal(patch(71, { note: '비고' }).note, '비고');
  assert.equal(patch(71, QUIT).parallel_quit_type, 'GIVE_UP');
});

test('ATT-21 병행 부문 출결이 unmarked뿐이면 병행을 바꿀 수 있다', async () => {
  const { db, patch } = await setup();
  unmark(db, 71, 'ENGINEERING');
  assert.equal(patch(71, { parallel_track: 'VISUALIZATION' }).parallel_track, 'VISUALIZATION');
});

test('ATT-21 출결이 없어도 ADV 팀이 두 곳이면 병행을 바꿀 수 없다', async () => {
  const { db, patch } = await setup();
  unmark(db, 71);
  joinAdvTeam(db, 71, 'ANALYSIS', false);
  joinAdvTeam(db, 71, 'ENGINEERING', false);
  assert.equal(apiError(() => patch(71, { parallel_track: null })).code, 'ENROLLMENT_IN_USE');
});

test('ATT-21 병행이 없던 회원의 신규 신청은 ADV 팀이 두 곳이어도 된다', async () => {
  const { db, patch } = await setup();
  execute(
    db,
    'UPDATE member_enrollment SET parallel_track = NULL WHERE activity_season_id = 27 AND member_id = 71',
  );
  joinAdvTeam(db, 71, 'ANALYSIS', false);
  joinAdvTeam(db, 71, 'ENGINEERING', false);
  assert.equal(patch(71, { parallel_track: 'ENGINEERING' }).parallel_track, 'ENGINEERING');
});

test('명단 수정으로도 병행 감점을 받은 회원을 다음 반기에 다시 병행시킬 수 없다', async () => {
  const { db, call, patch } = await setup();
  patch(71, QUIT);
  execute(
    db,
    'UPDATE member_enrollment SET parallel_track = NULL WHERE activity_season_id = 28 AND member_id = 71',
  );
  const [next] = queryAll<{ id: number; version: number }>(
    db,
    'SELECT id, version FROM member_enrollment WHERE activity_season_id = 28 AND member_id = 71',
  );
  assert.ok(next);
  const error = apiError(() =>
    call('PATCH', `${BASE}/enrollments/${next.id}`, {
      version: next.version,
      parallel_track: 'ENGINEERING',
    }),
  );
  assert.equal(error.status, 409);
  assert.equal(error.code, 'PARALLEL_NOT_ALLOWED');
});

test('병행 부문 결석 초과 회원은 다음 반기에 병행으로 등록할 수 없다', async () => {
  const { db, call } = await setup();
  for (const week of ['w3', 'w4', 'w5']) {
    execute(
      db,
      `INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status)
       VALUES ('base_27_analysis', ?, 'base_27_analysis_78', '', 'absent')`,
      [week],
    );
  }
  execute(db, 'DELETE FROM member_enrollment WHERE activity_season_id = 28 AND member_id = 78');
  const error = apiError(() =>
    call('POST', `${BASE}/seasons/28/enrollments`, {
      enrollments: [{ member_id: 78, season_role: 'ADV', parallel_track: 'ANALYSIS' }],
    }),
  );
  assert.equal(error.status, 409);
  assert.equal(error.code, 'PARALLEL_NOT_ALLOWED');
  assert.deepEqual(error.data, { member_ids: [78] });
});

test('병행 감점을 받은 회원은 다음 반기에 병행으로 등록할 수 없고, 불가항력 포기는 막지 않는다', async () => {
  const { db, call, patch } = await setup();
  patch(71, QUIT);
  // 개발 시드가 넣어 둔 27-1 반기(id 28) 등록을 지우고 새로 등록한다.
  execute(db, 'DELETE FROM member_enrollment WHERE activity_season_id = 28 AND member_id = 71');
  const enroll = () =>
    call('POST', `${BASE}/seasons/28/enrollments`, {
      enrollments: [{ member_id: 71, season_role: 'ADV', parallel_track: 'ENGINEERING' }],
    });
  const error = apiError(enroll);
  assert.equal(error.status, 409);
  assert.equal(error.code, 'PARALLEL_NOT_ALLOWED');
  assert.deepEqual(error.data, { member_ids: [71] });

  patch(71, { parallel_quit_type: 'FORCE_MAJEURE' });
  assert.equal((enroll() as { status: number }).status, 201);
});

/** BASE 회원의 [출결 관리 점수 API의 줄 총점 합, 점수 API(ATT-72)의 세션 소계]. */
function totalsOf({ call }: Awaited<ReturnType<typeof setup>>, memberId: number) {
  const { teams } = call('GET', `/api/v1/attendance/scores?group=BASE&semester=26-2`) as {
    teams: { members: { userId: number; totalScore: number }[] }[];
  };
  const { data } = call('GET', `${BASE}/seasons/27/scores`) as { data: SeasonScores };
  return [
    teams
      .flatMap((team) => team.members)
      .filter((member) => member.userId === memberId)
      .reduce((sum, member) => sum + member.totalScore, 0),
    data.rows
      .find((row) => row.member_id === memberId)
      ?.scores.find((score) => score.kind === 'SESSION')?.subtotal,
  ];
}

test('포기한 회원의 출결 관리 점수는 점수 집계 세션 소계에서 포기 감점을 뺀 값이다', async () => {
  const api = await setup();
  // 1주차에 포기하면 병행 부문(엔지니어링)의 지각은 세지 않는다. 포기 감점 -10은 세션 소계에만 있고 출결 관리 총점에는 없다.
  const [week1] = queryAll<{ start_date: string }>(
    api.db,
    'SELECT start_date FROM season_week WHERE activity_season_id = 27 AND week_no = 1',
  );
  api.patch(71, { ...QUIT, parallel_quit_on: week1.start_date });
  assert.deepEqual(totalsOf(api, 71), [0, -10]);
});

test('휴강 주차는 출결 관리 점수와 점수 집계에서 똑같이 뺀다', async () => {
  const api = await setup();
  const [before] = totalsOf(api, 78);
  // 2주차는 회원 78의 분석(병행) 결석 주차다.
  execute(
    api.db,
    'UPDATE season_week SET is_void = 1 WHERE activity_season_id = 27 AND week_no = 2',
  );
  const [managed, aggregated] = totalsOf(api, 78);
  assert.equal(managed, aggregated);
  assert.notEqual(managed, before);
});

test('본래 부문이 바뀐 병행 회원의 이전 팀 출결은 한 번씩만 남는다', async () => {
  const { db, call } = await setup();
  const attendance = () =>
    (call('GET', `${BASE}/seasons/27/scores`) as { data: SeasonScores }).data.rows.find(
      (row) => row.member_id === 78,
    )?.attendance;
  const before = attendance();
  // ANALYSIS는 이 회원의 병행 부문이다.
  for (const track of ['ENGINEERING', 'ANALYSIS']) {
    execute(db, 'UPDATE member SET track = ? WHERE id = 78', [track]);
    assert.deepEqual(attendance(), before, track);
  }
});

test('반기를 마감해도 출결 관리 총점에 병행 완료 가점을 넣지 않는다', async () => {
  const { db, baseLines } = await setup();
  const totals = () => baseLines(72, '학기').map(([, total]) => total);
  const before = totals();
  execute(db, "UPDATE activity_season SET status = 'ARCHIVED' WHERE id = 27");
  assert.deepEqual(totals(), before);
});

test('포기 주차부터 점수 집계의 병행 칸은 비고 그 전 주차는 남는다', async () => {
  const { db, call, patch } = await setup();
  const parallelCells = () =>
    (call('GET', `${BASE}/seasons/27/overview`) as { data: AttendanceOverview }).data.rows
      .find((row) => row.member_id === 78)!
      .cells.flatMap((cell) => (cell.parallel ? [cell.parallel.status] : []));
  for (const week of ['w3', 'w4']) {
    execute(
      db,
      `INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status)
       VALUES ('base_27_analysis', ?, 'base_27_analysis_78', '', 'absent')`,
      [week],
    );
  }
  const before = parallelCells();
  const [week3] = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE activity_season_id = 27 AND week_no = 3',
  );
  patch(78, { ...QUIT, parallel_quit_on: week3.start_date });
  const after = parallelCells();
  assert.deepEqual(after.slice(0, 2), before.slice(0, 2));
  assert.ok(before.slice(2).some((status) => status !== null));
  assert.ok(after.slice(2).every((status) => status === null));
});
