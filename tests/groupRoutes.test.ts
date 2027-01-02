import assert from 'node:assert/strict';
import test from 'node:test';

import initSqlJs from 'sql.js';

import type { AdvDashboard } from '../src/entities/attendance/api/advAttendanceApi';
import { listSelectableSemesterUsers } from '../src/entities/user/api/usersRepository';
import { ApiError } from '../src/shared/api/apiError';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { loadAdvSessions } from '../src/shared/api/mock/advRecords';
import { findTeam, loadSessions } from '../src/shared/api/mock/queries';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import type { AttendanceOverview } from '../src/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { clearAdvLeaderWeeks, devSeedSql, schemaSql as schema, seedSql as seed } from './dbSql';

const BASE = '/api/v1/admin/attendance';
/** 시드의 진행 중 반기 26-2(activity_season 27)와 방학·학기 기간 id. */
const SEASON = 27;
const VACATION = 11;
const SEMESTER = 12;

interface Member {
  enrollment_id: number;
  member_id: number;
}
interface Detail {
  id: number;
  name: string;
  planned_sessions: number | null;
  min_allowed: number | null;
  member_count: number;
  version: number;
  members: Member[];
  leader: { member_id: number } | null;
}

function expectApiError(work: () => unknown, status: number, code: string) {
  assert.throws(
    work,
    (error: unknown) => error instanceof ApiError && error.status === status && error.code === code,
  );
}

async function setup(seedText = seed) {
  const SQL = await initSqlJs();
  const db = createDatabase(SQL, schema, seedText);
  const router = createRouter(MOCK_ROUTES);
  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ) => router.dispatch(db, method, path, body);
  call('PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const data = <T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ) => (call(method, path, body) as { data: T }).data;
  /** 반기 명단에서 아직 어느 스터디에도 없는 회원 등록 id를 n개 고른다. */
  const freeEnrollments = (n: number) => {
    const selectable = new Set(listSelectableSemesterUsers(db, SEASON).map((user) => user.id));
    return queryAll<{ id: number; member_id: number }>(
      db,
      `SELECT e.id, e.member_id FROM member_enrollment e
        WHERE e.activity_season_id = ? AND e.deleted_at IS NULL
          AND e.member_id NOT IN (SELECT o.member_id FROM group_membership gm
                                   JOIN member_enrollment o ON o.id = gm.enrollment_id
                                   JOIN activity_group g ON g.id = gm.group_id
                                  WHERE g.activity_season_id = e.activity_season_id AND g.study_kind = 'MENMEN')
        ORDER BY e.id`,
      [SEASON],
    )
      .filter((row) => selectable.has(row.member_id))
      .slice(0, n)
      .map((row) => row.id);
  };
  const createStudy = (overrides: Record<string, unknown> = {}) => {
    const [leader, ...rest] = freeEnrollments(3);
    return data<Detail>('POST', `${BASE}/seasons/${SEASON}/groups`, {
      group_type: 'STUDY',
      study_kind: 'GENERAL',
      season_period_id: VACATION,
      name: '시험 스터디',
      planned_sessions: 8,
      leader_enrollment_id: leader,
      member_enrollment_ids: rest,
      ...overrides,
    });
  };
  return { db, call, data, freeEnrollments, createStudy };
}

test('ATT-24: 스터디·ADV 그룹을 ADV → 멘멘 → 일반 순으로, 종류 필터와 version을 함께 돌려준다', async () => {
  const { data } = await setup();
  const all = data<
    { name: string; group_type: string; study_kind: string | null; version: number }[]
  >('GET', `${BASE}/seasons/${SEASON}/groups`);
  assert.ok(all.length > 0);
  const order = all.map((g) => `${g.group_type}:${g.study_kind ?? ''}`);
  const rank = (key: string) => ['ADV_TEAM:', 'STUDY:MENMEN', 'STUDY:GENERAL'].indexOf(key);
  assert.deepEqual(
    [...order].sort((a, b) => rank(a) - rank(b)),
    order,
  );
  assert.ok(all.every((g) => g.version === 0));
  const names = all.filter((g) => g.group_type === 'ADV_TEAM').map((g) => g.name);
  assert.deepEqual(
    names,
    [...names].sort((a, b) => a.localeCompare(b, 'ko')),
  );
  const menmen = data<{ study_kind: string }[]>(
    'GET',
    `${BASE}/seasons/${SEASON}/groups?group_type=STUDY&study_kind=MENMEN`,
  );
  assert.ok(menmen.length > 0 && menmen.every((g) => g.study_kind === 'MENMEN'));
});

test('ATT-26: 스터디를 만들면 version 0과 계획 회차를 저장하고, 그룹장은 구성원에 들어간다', async () => {
  const { createStudy } = await setup();
  const study = createStudy();
  assert.equal(study.version, 0);
  assert.equal(study.planned_sessions, 8);
  assert.equal(study.member_count, 3);
  assert.ok(study.members.some((m) => m.member_id === study.leader?.member_id));
});

test('ATT-26: 그룹장 혼자면 400, 계획 회차가 기간 하한 미만이면 400, 학기 멘멘이면 400', async () => {
  const { createStudy, freeEnrollments } = await setup();
  const [only] = freeEnrollments(1);
  expectApiError(
    () => createStudy({ leader_enrollment_id: only, member_enrollment_ids: [] }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(() => createStudy({ planned_sessions: 6 }), 400, 'INVALID_INPUT_VALUE');
  expectApiError(
    () => createStudy({ season_period_id: SEMESTER, planned_sessions: 9 }),
    400,
    'INVALID_INPUT_VALUE',
  );
  expectApiError(
    () => createStudy({ study_kind: 'MENMEN', season_period_id: SEMESTER, planned_sessions: 10 }),
    400,
    'INVALID_INPUT_VALUE',
  );
});

test('ATT-26·32: 계획 회차는 상한 없이 100회 이상도 생성과 정정 모두 받는다', async () => {
  const { createStudy, data } = await setup();
  const study = createStudy({ planned_sessions: 100 });
  assert.equal(study.planned_sessions, 100);
  const corrected = data<{ planned_sessions: number }>(
    'PATCH',
    `${BASE}/groups/${study.id}/planned-sessions`,
    { planned_sessions: 150, version: 0 },
  );
  assert.equal(corrected.planned_sessions, 150);
});

test('ATT-27: version이 다르면 409, 맞으면 이름을 바꾸고 version을 1 올린다', async () => {
  const { createStudy, data, call } = await setup();
  const study = createStudy();
  expectApiError(
    () => call('PATCH', `${BASE}/groups/${study.id}`, { version: 5, name: '새 이름' }),
    409,
    'OPTIMISTIC_LOCK_CONFLICT',
  );
  const renamed = data<Detail>('PATCH', `${BASE}/groups/${study.id}`, {
    version: 0,
    name: '새 이름',
  });
  assert.equal(renamed.name, '새 이름');
  assert.equal(renamed.version, 1);
});

test('ATT-29: 구성원을 더하면 version이 오르고, 이미 구성원이면 409', async () => {
  const { createStudy, data, call, freeEnrollments } = await setup();
  const study = createStudy();
  const used = new Set(study.members.map((m) => m.enrollment_id));
  const extra = freeEnrollments(10).find((id) => !used.has(id)) as number;
  const added = data<{ member_count: number; version: number }>(
    'POST',
    `${BASE}/groups/${study.id}/memberships`,
    { enrollment_id: extra, version: 0 },
  );
  assert.deepEqual([added.member_count, added.version], [4, 1]);
  expectApiError(
    () =>
      call('POST', `${BASE}/groups/${study.id}/memberships`, {
        enrollment_id: extra,
        version: 1,
      }),
    409,
    'DUPLICATE_GROUP_MEMBERSHIP',
  );
});

test('ATT-29: 승인 대기 제출이 있는 그룹에는 구성원을 더할 수 없고, 승인된 뒤에는 더할 수 있다', async () => {
  const { db, createStudy, data, call, freeEnrollments } = await setup();
  const study = createStudy();
  const used = new Set(study.members.map((m) => m.enrollment_id));
  const extra = freeEnrollments(10).find((id) => !used.has(id)) as number;
  const add = `${BASE}/groups/${study.id}/memberships`;
  const setSubmission = (status: string) => {
    execute(db, 'DELETE FROM attendance_submission WHERE group_id = ?', [study.id]);
    execute(
      db,
      `INSERT INTO attendance_submission (group_id, week_id, round_no, status, submitted_by, submitted_at)
       SELECT ?, id, 1, ?, 1, '2026-07-10T00:00:00Z' FROM season_week WHERE activity_season_id = ? LIMIT 1`,
      [study.id, status, SEASON],
    );
  };
  setSubmission('PENDING');
  // version이 다르면 승인 대기 제출보다 먼저 거부한다.
  for (const [version, code] of [
    [1, 'OPTIMISTIC_LOCK_CONFLICT'],
    [0, 'GROUP_HAS_PENDING_SUBMISSIONS'],
  ] as const)
    expectApiError(() => call('POST', add, { enrollment_id: extra, version }), 409, code);
  setSubmission('CONFIRMED');
  assert.equal(
    data<{ member_count: number }>('POST', add, { enrollment_id: extra, version: 0 }).member_count,
    study.members.length + 1,
  );
});

/** 어느 반기 명단에도 없던 회원을 그 활동 상태로 이번 반기 명단에 넣고(ATT-19) 등록 id를 돌려준다. */
function enrollWithStatus({ db, call }: Awaited<ReturnType<typeof setup>>, status: string): number {
  const [{ id: memberId }] = queryAll<{ id: number }>(
    db,
    `SELECT id FROM member WHERE status = 'COMPLETED' AND deleted_at IS NULL
        AND id NOT IN (SELECT member_id FROM member_enrollment) LIMIT 1`,
  );
  call('POST', `${BASE}/seasons/${SEASON}/enrollments`, {
    enrollments: [{ member_id: memberId, season_role: 'COMPLETED' }],
  });
  execute(db, 'UPDATE member SET status = ? WHERE id = ?', [status, memberId]);
  return queryAll<{ id: number }>(
    db,
    'SELECT id FROM member_enrollment WHERE member_id = ? AND activity_season_id = ?',
    [memberId, SEASON],
  )[0].id;
}

test('ATT-26: 수료 회원을 일반 스터디의 구성원과 그룹장으로 넣어 만들 수 있다', async () => {
  const context = await setup();
  const alumni = enrollWithStatus(context, 'COMPLETED');
  const [active] = context.freeEnrollments(1);

  const asMember = context.createStudy({
    leader_enrollment_id: active,
    member_enrollment_ids: [active, alumni],
  });
  const asLeader = context.createStudy({
    name: '수료 회원이 여는 스터디',
    season_period_id: SEMESTER,
    planned_sessions: 10,
    leader_enrollment_id: alumni,
    member_enrollment_ids: [active, alumni],
  });

  assert.ok(asMember.members.some((m) => m.enrollment_id === alumni));
  assert.equal(
    asLeader.members.find((m) => m.enrollment_id === alumni)?.member_id,
    asLeader.leader?.member_id,
  );
});

test('ATT-29·31: 만들어진 일반 스터디에 수료 회원을 더하고 그룹장으로 바꿀 수 있다', async () => {
  const context = await setup();
  const alumni = enrollWithStatus(context, 'COMPLETED');
  const study = context.createStudy();

  const added = context.data<{ members: Member[]; version: number }>(
    'POST',
    `${BASE}/groups/${study.id}/memberships`,
    { enrollment_id: alumni, version: study.version },
  );
  const changed = context.data<{ leader: { enrollment_id: number } }>(
    'PUT',
    `${BASE}/groups/${study.id}/leader`,
    { enrollment_id: alumni, version: added.version },
  );

  assert.ok(added.members.some((m) => m.enrollment_id === alumni));
  assert.equal(changed.leader.enrollment_id, alumni);
});

test('ATT-26·29: 멘멘 스터디에는 수료 회원을, 일반 스터디에는 탈퇴 회원을 넣을 수 없다', async () => {
  const context = await setup();
  const { call, createStudy, freeEnrollments } = context;
  const alumni = enrollWithStatus(context, 'COMPLETED');
  const withdrawn = enrollWithStatus(context, 'WITHDRAWN');
  const [first, second] = freeEnrollments(2);
  const menmen = { study_kind: 'MENMEN', track: 'ANALYSIS', name: '시험 멘멘' };

  expectApiError(
    () =>
      createStudy({
        ...menmen,
        leader_enrollment_id: first,
        member_enrollment_ids: [first, alumni],
      }),
    400,
    'USER_NOT_FOUND',
  );
  expectApiError(
    () => createStudy({ leader_enrollment_id: first, member_enrollment_ids: [first, withdrawn] }),
    400,
    'USER_NOT_FOUND',
  );
  const menmenStudy = createStudy({
    ...menmen,
    leader_enrollment_id: first,
    member_enrollment_ids: [first, second],
  });
  const generalStudy = createStudy();
  for (const [study, enrollmentId] of [
    [menmenStudy, alumni],
    [generalStudy, withdrawn],
  ] as const) {
    expectApiError(
      () =>
        call('POST', `${BASE}/groups/${study.id}/memberships`, {
          enrollment_id: enrollmentId,
          version: study.version,
        }),
      400,
      'USER_NOT_FOUND',
    );
  }
});

test('ATT-30: 승인 대기 제출에 들어간 구성원은 해제를 막는다', async () => {
  const { db, createStudy, data, call } = await setup();
  const study = createStudy();
  const leader = study.members.find((m) => m.member_id === study.leader?.member_id) as Member;
  const [first, second] = study.members.filter((m) => m !== leader);
  const weekId = queryAll<{ id: number }>(
    db,
    'SELECT id FROM season_week WHERE activity_season_id = ? ORDER BY week_no LIMIT 1',
    [SEASON],
  )[0].id;
  execute(
    db,
    "INSERT INTO attendance_submission (group_id, week_id, round_no, status, submitted_by, submitted_at) VALUES (?, ?, 1, 'PENDING', 1, '2026-07-07T00:00:00Z')",
    [study.id, weekId],
  );
  execute(
    db,
    "INSERT INTO submission_item (submission_id, slot_key, round_no, study_row, enrollment_id, status) VALUES (last_insert_rowid(), 'R1:GENERAL', 1, 'GENERAL', ?, 'PRESENT')",
    [first.enrollment_id],
  );
  expectApiError(
    () =>
      call('DELETE', `${BASE}/groups/${study.id}/memberships`, {
        enrollment_id: first.enrollment_id,
        version: 0,
      }),
    409,
    'GROUP_HAS_PENDING_SUBMISSIONS',
  );
  const removed = data<{ member_count: number; version: number }>(
    'DELETE',
    `${BASE}/groups/${study.id}/memberships`,
    { enrollment_id: second.enrollment_id, version: 0 },
  );
  assert.deepEqual([removed.member_count, removed.version], [2, 1]);
});

test('ATT-31: 그룹장을 바꾸면 이전 그룹장을 돌려주고, 같은 사람이면 changed=false로 version을 그대로 둔다', async () => {
  const { createStudy, data } = await setup();
  const study = createStudy();
  const other = study.members.find((m) => m.member_id !== study.leader?.member_id) as Member;
  const same = data<{ changed: boolean; version: number }>(
    'PUT',
    `${BASE}/groups/${study.id}/leader`,
    {
      enrollment_id: study.members.find((m) => m.member_id === study.leader?.member_id)
        ?.enrollment_id,
      version: 0,
    },
  );
  assert.deepEqual([same.changed, same.version], [false, 0]);
  const changed = data<{
    changed: boolean;
    version: number;
    leader: { member_id: number };
    previous_leader: { member_id: number };
  }>('PUT', `${BASE}/groups/${study.id}/leader`, {
    enrollment_id: other.enrollment_id,
    version: 0,
  });
  assert.equal(changed.changed, true);
  assert.equal(changed.version, 1);
  assert.equal(changed.leader.member_id, other.member_id);
  assert.equal(changed.previous_leader.member_id, study.leader?.member_id);
});

test('ATT-32: 이미 쓴 회차보다 줄이면 409, 하한 미만이면 400, 맞으면 바꾸고 min_allowed를 돌려준다', async () => {
  const { db, createStudy, data, call } = await setup();
  const study = createStudy({ planned_sessions: 10 });
  execute(db, "INSERT INTO study_round (group_id, round_no, held_on) VALUES (?, 8, '2026-08-24')", [
    study.id,
  ]);
  const path = `${BASE}/groups/${study.id}/planned-sessions`;
  expectApiError(
    () => call('PATCH', path, { planned_sessions: 6, version: 0 }),
    400,
    'INVALID_INPUT_VALUE',
  );
  // 8회차 행이 있으므로 7은 기간 하한을 충족해도 거절된다.
  expectApiError(
    () => call('PATCH', path, { planned_sessions: 7, version: 0 }),
    409,
    'PLANNED_SESSIONS_BELOW_ROUNDS',
  );
  const corrected = data<{ planned_sessions: number; min_allowed: number; version: number }>(
    'PATCH',
    path,
    { planned_sessions: 9, version: 0 },
  );
  assert.deepEqual(
    [corrected.planned_sessions, corrected.min_allowed, corrected.version],
    [9, 8, 1],
  );
});

test('학기 계획 횟수 정정은 공통 주차 대신 그룹 회차 번호를 사용한다', async () => {
  const { db, createStudy, data } = await setup();
  const study = createStudy({ season_period_id: SEMESTER, planned_sessions: 16 });
  execute(db, "INSERT INTO study_round (group_id, round_no, held_on) VALUES (?, 8, '2026-10-26')", [
    study.id,
  ]);

  const corrected = data<{ max_used_round_no: number; min_allowed: number }>(
    'PATCH',
    `${BASE}/groups/${study.id}/planned-sessions`,
    { planned_sessions: 10, version: 0 },
  );
  assert.equal(corrected.max_used_round_no, 8);
  assert.equal(corrected.min_allowed, 10);
  assert.equal(data<Detail>('GET', `${BASE}/groups/${study.id}`).planned_sessions, 10);
});

test('권한이 없으면 그룹 변경은 403', async () => {
  const { db, call, createStudy } = await setup();
  const study = createStudy();
  // 권한 세트가 없는 계정으로 로그인한다.
  const account = queryAll<{ id: number }>(db, 'SELECT id FROM admin ORDER BY id').find((row) => {
    call('PUT', '/api/v1/mock/admin-session', { accountId: row.id });
    try {
      call('PATCH', `${BASE}/groups/${study.id}`, { version: 0, name: '권한 확인' });
      return false;
    } catch (error) {
      return error instanceof ApiError && error.status === 403;
    }
  });
  assert.ok(account, '그룹 변경 권한이 없는 계정이 시드에 있어야 한다');
});

test('ATT-25와 ATT-27은 기존 팀 행보다 activity_group의 이름과 버전을 우선한다', async () => {
  const { db, data, createStudy } = await setup();
  const study = createStudy();
  execute(db, "UPDATE activity_group SET name = '회차 그룹', version = 4 WHERE id = ?", [study.id]);
  const path = `${BASE}/groups/${study.id}`;
  assert.equal(data<Detail>('GET', path).name, '회차 그룹');
  const renamed = data<Detail>('PATCH', path, { name: '그룹 이름 정정', version: 4 });
  assert.equal(renamed.version, 5);
  assert.equal(renamed.name, '그룹 이름 정정');
});

test('ATT-26은 같은 기간의 이름 중복을 막고 다른 기간의 같은 이름은 허용한다', async () => {
  const { createStudy } = await setup();
  const vacation = createStudy();
  expectApiError(() => createStudy(), 409, 'DUPLICATE_GROUP_NAME');
  const semester = createStudy({ season_period_id: SEMESTER, planned_sessions: 10 });
  assert.notEqual(vacation.id, semester.id);
  assert.equal(vacation.name, semester.name);
});

test('ATT-26·27: 멘멘은 부문이 다르면 같은 이름을 쓰고, 같은 부문이면 생성과 수정 모두 409다', async () => {
  const { data, createStudy } = await setup();
  const menmen = (name: string, track: string) =>
    createStudy({ study_kind: 'MENMEN', name, track });
  const rename = (group: Detail, body: Record<string, unknown>) =>
    data<Detail>('PATCH', `${BASE}/groups/${group.id}`, { version: group.version, ...body });

  const analysis = menmen('Z조', 'ANALYSIS');
  const engineering = menmen('Z조', 'ENGINEERING');
  assert.equal(engineering.name, analysis.name);
  expectApiError(() => menmen('Z조', 'ANALYSIS'), 409, 'DUPLICATE_GROUP_NAME');

  // 부문만 바꿔도 바뀐 부문 기준으로 본다.
  expectApiError(() => rename(engineering, { track: 'ANALYSIS' }), 409, 'DUPLICATE_GROUP_NAME');
  const moved = rename(engineering, { track: 'VISUALIZATION' });
  assert.equal(moved.name, 'Z조');
  // 이름과 부문을 함께 바꾸면 옛 부문의 이름과는 겹쳐도 된다.
  const other = menmen('Y조', 'ANALYSIS');
  expectApiError(() => rename(other, { name: 'Z조' }), 409, 'DUPLICATE_GROUP_NAME');
  assert.equal(rename(other, { name: 'Z조', track: 'ENGINEERING' }).name, 'Z조');
});

test('ATT-27: 일반 스터디는 같은 기간의 다른 스터디 이름으로 바꿀 수 없다', async () => {
  const { data, createStudy } = await setup();
  createStudy();
  const other = createStudy({ name: '다른 스터디' });
  expectApiError(
    () => data('PATCH', `${BASE}/groups/${other.id}`, { version: 0, name: '시험 스터디' }),
    409,
    'DUPLICATE_GROUP_NAME',
  );
});

test('ATT-24·25: ADV 읽기만 있으면 스터디를 목록에서 빼고 스터디 상세는 403', async () => {
  const { db, call, data, createStudy } = await setup();
  const study = createStudy();
  execute(
    db,
    `INSERT INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES
       (1, 'ATTENDANCE_GROUP_WRITE', 'REVOKE', 1, '2026-10-17 10:00:00'),
       (1, 'ATTENDANCE_STUDY_READ', 'REVOKE', 1, '2026-10-17 10:00:00'),
       (1, 'ATTENDANCE_ADV_READ', 'GRANT', 1, '2026-10-17 10:00:00')`,
  );
  const groups = data<{ group_type: string }[]>('GET', `${BASE}/seasons/${SEASON}/groups`);
  assert.ok(groups.length > 0 && groups.every((g) => g.group_type === 'ADV_TEAM'));
  expectApiError(() => call('GET', `${BASE}/groups/${study.id}`), 403, 'ACCESS_DENIED');
});

for (const status of ['PENDING', 'CONFIRMED'] as const) {
  test(`ATT-31/44: ${status} 제출 이력이 있는 HOST를 바꿔도 당시 계정과 이름이 남는다`, async (context) => {
    context.mock.timers.enable({ apis: ['Date'], now: new Date('2026-07-07T12:00:00+09:00') });
    const { db, createStudy, data, freeEnrollments } = await setup();
    const candidates = freeEnrollments(100);
    const leaderId = candidates.find(
      (id) =>
        queryAll(
          db,
          'SELECT 1 FROM member_enrollment e JOIN admin a ON a.member_id=e.member_id WHERE e.id=?',
          [id],
        ).length === 0,
    )!;
    const study = createStudy({
      leader_enrollment_id: leaderId,
      member_enrollment_ids: candidates.filter((id) => id !== leaderId).slice(0, 2),
    });
    const leader = study.members.find((m) => m.member_id === study.leader?.member_id)!;
    const next = study.members.find((m) => m !== leader)!;
    execute(
      db,
      `INSERT INTO admin(member_id,username,password,role,team_name,created_at,updated_at)
      SELECT member_id,'host_history_test','test','HOST','그룹리더','2026-07-07','2026-07-07' FROM member_enrollment WHERE id=?`,
      [leader.enrollment_id],
    );
    const actor = queryAll<{ admin_id: number; name: string; user_id: number }>(
      db,
      'SELECT a.id AS admin_id, u.name, u.id AS user_id FROM admin a JOIN member u ON u.id=a.member_id WHERE u.rowid=?',
      [leader.member_id],
    )[0];
    assert.ok(actor);
    const week = queryAll<{ id: number; start_date: string }>(
      db,
      'SELECT id, start_date FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1',
      [VACATION],
    )[0];
    execute(
      db,
      `INSERT INTO attendance_submission(group_id,week_id,round_no,status,submitted_by,submitted_at,reviewed_by)
      VALUES (?,?,1,?,?,'2026-07-07T00:00:00Z',?)`,
      [study.id, week.id, status, actor.admin_id, status === 'CONFIRMED' ? actor.admin_id : null],
    );
    const submissionId = queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
    execute(db, 'INSERT INTO study_round(group_id,round_no,held_on) VALUES (?,1,?)', [
      study.id,
      week.start_date,
    ]);
    execute(
      db,
      `INSERT INTO attendance_session(activity_season_id,activity_type,study_round_id,study_row)
      VALUES (?,'STUDY',last_insert_rowid(),'GENERAL')`,
      [SEASON],
    );
    execute(
      db,
      `INSERT INTO attendance_record(session_id,enrollment_id,status,source,recorded_by)
      VALUES (last_insert_rowid(),?,'PRESENT','SUBMISSION',?)`,
      [leader.enrollment_id, actor.admin_id],
    );
    execute(db, 'UPDATE member SET name=? WHERE id=?', ['변경한 이름', actor.user_id]);
    const changed = data<{ previous_leader_account_removed: boolean }>(
      'PUT',
      `${BASE}/groups/${study.id}/leader`,
      {
        enrollment_id: next.enrollment_id,
        version: 0,
      },
    );
    assert.equal(changed.previous_leader_account_removed, true);
    assert.equal(queryAll(db, 'SELECT id FROM admin WHERE id=?', [actor.admin_id]).length, 0);
    assert.equal(
      queryAll<{ recorded_by: number | null }>(
        db,
        'SELECT recorded_by FROM attendance_record WHERE enrollment_id=?',
        [leader.enrollment_id],
      )[0].recorded_by,
      null,
    );
    const detail = data<{
      submitted_by: { admin_id: number; name: string };
      reviewed_by: { admin_id: number; name: string } | null;
    }>('GET', `${BASE}/submissions/${submissionId}`);
    const expected = { admin_id: actor.admin_id, name: actor.name };
    assert.deepEqual(detail.submitted_by, expected);
    assert.deepEqual(detail.reviewed_by, status === 'CONFIRMED' ? expected : null);
    if (status === 'PENDING') {
      const sheet = data<{
        pending_submissions: { submission_id: number; submitted_by: unknown }[];
      }>('GET', `${BASE}/study/groups/${study.id}/sheet`);
      assert.deepEqual(
        sheet.pending_submissions.find((s) => s.submission_id === submissionId)?.submitted_by,
        expected,
      );
    }
    if (status === 'PENDING') {
      execute(db, 'UPDATE attendance_submission SET reviewed_by=1 WHERE id=?', [submissionId]);
      const reviewer = queryAll<{ name: string }>(
        db,
        'SELECT u.name FROM admin a JOIN member u ON u.id=a.member_id WHERE a.id=1',
      )[0];
      assert.deepEqual(
        data<{ reviewed_by: unknown }>('GET', `${BASE}/submissions/${submissionId}`).reviewed_by,
        { admin_id: 1, name: reviewer.name },
      );
    }
    assert.deepEqual(queryAll(db, 'PRAGMA foreign_key_check'), []);
  });
}

test('ATT-28: 그룹을 지우면 상세는 404이고 그룹 목록과 점수 조회에서도 빠진다', async () => {
  const { call, data, createStudy } = await setup();
  const study = createStudy({ name: '지울 스터디' });

  data('DELETE', `${BASE}/groups/${study.id}`, { version: study.version });

  expectApiError(() => call('GET', `${BASE}/groups/${study.id}`), 404, 'GROUP_NOT_FOUND');
  const legacy = JSON.stringify(call('GET', `${BASE}/seasons/${SEASON}/groups`));
  const scores = JSON.stringify(call('GET', '/api/v1/attendance/scores?group=STUDY'));
  assert.ok(!legacy.includes('지울 스터디'));
  assert.ok(!scores.includes('지울 스터디'));
});

test('ATT-28: version이 다르거나 승인 대기 제출이 있으면 409이고 그룹을 지우지 않는다', async () => {
  const { db, call, createStudy } = await setup();
  const study = createStudy();
  expectApiError(
    () => call('DELETE', `${BASE}/groups/${study.id}`, { version: study.version + 1 }),
    409,
    'OPTIMISTIC_LOCK_CONFLICT',
  );
  const week = queryAll<{ id: number }>(
    db,
    'SELECT id FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1',
    [VACATION],
  )[0];
  execute(
    db,
    `INSERT INTO attendance_submission(group_id,week_id,round_no,status,submitted_by,submitted_at)
    VALUES (?,?,1,'PENDING',1,'2026-07-07T00:00:00Z')`,
    [study.id, week.id],
  );
  expectApiError(
    () => call('DELETE', `${BASE}/groups/${study.id}`, { version: study.version }),
    409,
    'GROUP_HAS_PENDING_SUBMISSIONS',
  );
  assert.equal(
    queryAll(db, 'SELECT 1 FROM activity_group WHERE id=? AND deleted_at IS NULL', [study.id])
      .length,
    1,
  );
});

test('ATT-26: 멘멘을 지운 뒤 같은 회원으로 멘멘을 다시 만들 수 있다', async () => {
  const { data, freeEnrollments } = await setup();
  const [leader, member] = freeEnrollments(2);
  const body = {
    group_type: 'STUDY',
    study_kind: 'MENMEN',
    track: 'ANALYSIS',
    season_period_id: VACATION,
    name: '지울 멘멘',
    planned_sessions: 7,
    leader_enrollment_id: leader,
    member_enrollment_ids: [member],
  };
  const first = data<Detail>('POST', `${BASE}/seasons/${SEASON}/groups`, body);
  data('DELETE', `${BASE}/groups/${first.id}`, { version: first.version });

  const again = data<Detail>('POST', `${BASE}/seasons/${SEASON}/groups`, {
    ...body,
    name: '다시 만든 멘멘',
  });

  assert.equal(again.member_count, 2);
});

test('ATT-28: 지운 스터디는 같은 이름으로 다시 만들 수 있다', async () => {
  const { call, createStudy } = await setup();
  const study = createStudy({ name: '지우고 다시 만들 스터디' });

  call('DELETE', `${BASE}/groups/${study.id}`, { version: study.version });

  expectApiError(() => call('GET', `${BASE}/groups/${study.id}`), 404, 'GROUP_NOT_FOUND');
  // 막히면 409 DUPLICATE_GROUP_NAME을 던져 테스트가 실패한다.
  createStudy({ name: '지우고 다시 만들 스터디' });
});

test('ATT-31: 탈퇴한 회원은 그룹장으로 지정할 수 없다(409 MEMBER_WITHDRAWN)', async () => {
  const { db, call, createStudy } = await setup();
  const study = createStudy();
  const other = study.members.find((m) => m.member_id !== study.leader?.member_id) as Member;
  execute(
    db,
    `UPDATE member SET status='WITHDRAWN'
      WHERE id=(SELECT member_id FROM member_enrollment WHERE id=?)`,
    [other.enrollment_id],
  );

  expectApiError(
    () =>
      call('PUT', `${BASE}/groups/${study.id}/leader`, {
        enrollment_id: other.enrollment_id,
        version: study.version,
      }),
    409,
    'MEMBER_WITHDRAWN',
  );
  const detail = call('GET', `${BASE}/groups/${study.id}`) as { data: Detail };
  assert.equal(detail.data.leader?.member_id, study.leader?.member_id);
});

test('그룹장 이력: 바꾸거나 지우면 행을 남기고 revoked_at을 채우며, 현재 그룹장은 한 명이다', async () => {
  const { db, data, createStudy } = await setup();
  const study = createStudy();
  const history = () =>
    queryAll<{ enrollment_id: number; current: number }>(
      db,
      'SELECT enrollment_id, revoked_at IS NULL AS current FROM admin_group_leader WHERE group_id = ? ORDER BY id',
      [study.id],
    );
  const [first, second] = queryAll<{ enrollment_id: number }>(
    db,
    'SELECT enrollment_id FROM group_membership WHERE group_id = ? ORDER BY id',
    [study.id],
  ).map((row) => row.enrollment_id);
  const [leader] = history();
  const next = leader.enrollment_id === first ? second : first;

  const changed = data<Detail>('PUT', `${BASE}/groups/${study.id}/leader`, {
    enrollment_id: next,
    version: study.version,
  });
  assert.deepEqual(history(), [
    { enrollment_id: leader.enrollment_id, current: 0 },
    { enrollment_id: next, current: 1 },
  ]);

  data('DELETE', `${BASE}/groups/${study.id}`, { version: changed.version });
  assert.deepEqual(
    history().map((row) => row.current),
    [0, 0],
  );
});

test('ATT-30: 현재 그룹장은 구성원에서 해제할 수 없고(409), 그룹장을 바꾼 뒤에는 해제된다', async () => {
  const { call, data, createStudy } = await setup();
  const study = createStudy();
  const leader = study.members.find((m) => m.member_id === study.leader?.member_id) as Member;
  const other = study.members.find((m) => m.member_id !== leader.member_id) as Member;
  const path = `${BASE}/groups/${study.id}/memberships`;
  expectApiError(
    () => call('DELETE', path, { enrollment_id: leader.enrollment_id, version: study.version }),
    409,
    'GROUP_LEADER_NOT_REMOVABLE',
  );
  const changed = data<{ version: number }>('PUT', `${BASE}/groups/${study.id}/leader`, {
    enrollment_id: other.enrollment_id,
    version: study.version,
  });
  call('DELETE', path, { enrollment_id: leader.enrollment_id, version: changed.version });
  const detail = data<Detail>('GET', `${BASE}/groups/${study.id}`);
  assert.ok(!detail.members.some((m) => m.member_id === leader.member_id));
});

test('ATT-31: 구성원이 아닌 회원은 그룹장으로 지정할 수 없다(400)', async () => {
  const { call, data, createStudy, freeEnrollments } = await setup();
  const study = createStudy();
  const outsider = freeEnrollments(10).find(
    (id) => !study.members.some((m) => m.enrollment_id === id),
  );
  expectApiError(
    () =>
      call('PUT', `${BASE}/groups/${study.id}/leader`, {
        enrollment_id: outsider,
        version: study.version,
      }),
    400,
    'INVALID_INPUT_VALUE',
  );
  const detail = data<Detail>('GET', `${BASE}/groups/${study.id}`);
  assert.equal(detail.leader?.member_id, study.leader?.member_id);
});

test('ATT-22: 그룹장 이력(현재, 과거)이 있는 회원은 명단에서 뺄 수 없다(409 ENROLLMENT_IN_USE)', async () => {
  const { db, call, data, createStudy } = await setup();
  const study = createStudy();
  const leader = study.members.find((m) => m.member_id === study.leader?.member_id) as Member;
  const other = study.members.find((m) => m.member_id !== leader.member_id) as Member;
  const cancel = (enrollmentId: number) =>
    call('DELETE', `${BASE}/enrollments/${enrollmentId}`, {
      version: queryAll<{ version: number }>(
        db,
        'SELECT version FROM member_enrollment WHERE id = ?',
        [enrollmentId],
      )[0].version,
    });
  expectApiError(() => cancel(leader.enrollment_id), 409, 'ENROLLMENT_IN_USE');
  data('PUT', `${BASE}/groups/${study.id}/leader`, {
    enrollment_id: other.enrollment_id,
    version: study.version,
  });
  // 물러난 그룹장도 이력이 남아 뺄 수 없다.
  expectApiError(() => cancel(leader.enrollment_id), 409, 'ENROLLMENT_IN_USE');
  assert.equal(
    queryAll(db, 'SELECT 1 FROM group_membership WHERE group_id = ? AND enrollment_id = ?', [
      study.id,
      leader.enrollment_id,
    ]).length,
    1,
  );
});

test('옛 주차 응답: 주차 표에 없는 회차도 그룹의 기간으로 나오고, 기록이 없는 회차는 제출로 보지 않는다', async () => {
  const { db, createStudy } = await setup();
  const study = createStudy({ season_period_id: SEMESTER, planned_sessions: 16 });
  execute(db, "INSERT INTO study_round (group_id, round_no, held_on) VALUES (?, 9, '2026-11-02')", [
    study.id,
  ]);
  const sessions = loadSessions(db, findTeam(db, String(study.id)));
  assert.deepEqual(
    sessions.map(({ weekNum, period, submitted }) => ({ weekNum, period, submitted })),
    [{ weekNum: 17, period: '학기', submitted: false }],
  );
});

/** ADV 회원 중 아직 ADV 팀이 없는 활동 회원의 등록 id를 n개 고른다. */
function freeAdvEnrollments({ db }: Awaited<ReturnType<typeof setup>>, n: number): number[] {
  const ids = queryAll<{ id: number }>(
    db,
    `SELECT e.id FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.activity_season_id = ? AND e.season_role = 'ADV' AND e.deleted_at IS NULL
        AND e.parallel_track IS NULL AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
        AND e.member_id NOT IN (SELECT member_id FROM admin)
        AND e.member_id NOT IN (SELECT o.member_id FROM group_membership gm
                                 JOIN member_enrollment o ON o.id = gm.enrollment_id
                                 JOIN activity_group g ON g.id = gm.group_id
                                WHERE g.group_type = 'ADV_TEAM' AND g.activity_season_id = e.activity_season_id)
      ORDER BY e.id LIMIT ?`,
    [SEASON, n],
  ).map((row) => row.id);
  assert.equal(ids.length, n);
  return ids;
}

const createAdvTeam = (
  { data }: Awaited<ReturnType<typeof setup>>,
  [leader, ...rest]: readonly number[],
  overrides: Record<string, unknown> = {},
) =>
  data<Detail & { group_type: string; track: string }>('POST', `${BASE}/seasons/${SEASON}/groups`, {
    group_type: 'ADV_TEAM',
    track: 'ANALYSIS',
    name: '시험 프로젝트',
    leader_enrollment_id: leader,
    member_enrollment_ids: [leader, ...rest],
    ...overrides,
  });

/** ADV 팀장의 4주차(팀장 입력 주차) 출결을 직접 입력한다(ATT-42). */
const saveLeaderWeek4 = ({ db, call }: Awaited<ReturnType<typeof setup>>, team: Detail) => {
  const enrollmentId = team.members.find(
    (item) => item.member_id === team.leader?.member_id,
  )!.enrollment_id;
  call('PUT', `${BASE}/adv/records`, {
    week_id: 104,
    group_id: team.id,
    cells: [{ enrollment_id: enrollmentId, status: 'PRESENT', record_id: null, version: null }],
  });
  return () =>
    execute(
      db,
      'DELETE FROM attendance_record WHERE enrollment_id = ? AND session_id IN (SELECT id FROM attendance_session WHERE group_id = ?)',
      [enrollmentId, team.id],
    );
};

test('ATT-26: ADV 팀을 만들면 옛 출결 관리 화면이 쓰는 빈 주차만 생기고, 점수 조회는 기록 없는 주차를 준다', async () => {
  const context = await setup();
  const team = createAdvTeam(context, freeAdvEnrollments(context, 2));
  assert.deepEqual(
    [team.group_type, team.track, team.name, team.version, team.member_count],
    ['ADV_TEAM', 'ANALYSIS', '시험 프로젝트', 0, 2],
  );
  assert.ok(team.members.some((m) => m.member_id === team.leader?.member_id));
  const teamDto = findTeam(context.db, String(team.id));
  const legacySessions = loadSessions(context.db, teamDto);
  assert.equal(legacySessions.length, 16);
  assert.ok(legacySessions.every((s) => s.records.length === 0 && !s.submitted));
  assert.deepEqual(
    queryAll(context.db, 'SELECT id FROM attendance_session WHERE group_id = ?', [team.id]),
    [],
  );
  const sessions = loadAdvSessions(context.db, teamDto);
  assert.deepEqual(
    sessions.map((s) => s.weekNo),
    Array.from({ length: 22 }, (_, index) => index + 1),
  );
  assert.ok(sessions.every((s) => s.records.length === 0));
});

test('ATT-26·41·72·79: 반기 중간에 만든 ADV 팀은 만들기 전에 끝난 주차를 미제출로 세지 않는다', async (t) => {
  // 반기 14주차(2026-10-12~10-18)에 팀을 만든다.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-14T12:00:00+09:00') });
  const context = await setup();
  const [leader, member] = freeAdvEnrollments(context, 2);
  const seededScores = () =>
    context
      .data<SeasonScores>('GET', `${BASE}/seasons/${SEASON}/scores`)
      .rows.filter((row) => row.enrollment_id !== leader && row.enrollment_id !== member)
      .map((row) => [row.enrollment_id, row.total_score]);
  const before = seededScores();
  createAdvTeam(context, [leader!, member!]);
  assert.deepEqual(seededScores(), before);

  const resultOf = () => {
    const score = context
      .data<SeasonScores>('GET', `${BASE}/seasons/${SEASON}/scores`)
      .rows.find((row) => row.enrollment_id === member);
    const overview = context
      .data<AttendanceOverview>('GET', `${BASE}/seasons/${SEASON}/overview`)
      .rows.find((row) => row.enrollment_id === member);
    const sheet = context
      .data<AdvDashboard>('GET', `${BASE}/adv/sheet?season_id=${SEASON}`)
      .rows.find((row) => row.enrollment_id === member);
    return {
      sheetCells: sheet?.cells.filter((cell) => cell.is_missing_submission).length,
      unexcused: score?.attendance.unexcused_absence_count,
      missing: score?.attendance.missing_submission_count,
      points: score?.scores.find((section) => section.kind === 'SESSION')?.subtotal,
      cells: overview?.cells.filter((cell) => cell.is_missing_submission).length,
    };
  };
  assert.deepEqual(resultOf(), {
    sheetCells: 0,
    unexcused: 0,
    missing: 0,
    points: 0,
    cells: 0,
  });

  // 만든 주(14주차)와 다음 주(15주차)가 제출 없이 끝나면 무단결석이다.
  t.mock.timers.setTime(new Date('2026-10-26T12:00:00+09:00').getTime());
  assert.deepEqual(resultOf(), {
    sheetCells: 2,
    unexcused: 2,
    missing: 2,
    points: -8,
    cells: 2,
  });

  // 저장된 시각은 UTC다. 한국 시각 월요일 오전 1시에 만들었으면 전날(일요일)에 끝난 13주차는 세지 않는다.
  const made = resultOf();
  execute(
    context.db,
    "UPDATE admin_group_leader SET assigned_at = '2026-10-11 16:00:00' WHERE enrollment_id = ?",
    [leader!],
  );
  assert.deepEqual(resultOf(), made);
});

test('ATT-72: 시드 ADV 팀은 반기 시작 전에 만든 팀이라 제출하지 않은 주차를 무단결석으로 센다', async (t) => {
  // 5주차까지 끝난 날.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-08-12T12:00:00+09:00') });
  const { db, data } = await setup(`${seed}\n${devSeedSql}`);
  clearAdvLeaderWeeks(db);
  assert.deepEqual(
    queryAll(
      db,
      `SELECT l.group_id FROM admin_group_leader l JOIN activity_group g ON g.id = l.group_id
        WHERE g.group_type = 'ADV_TEAM' AND substr(l.assigned_at, 1, 10) > (
          SELECT MIN(p.start_date) FROM season_period p WHERE p.activity_season_id = g.activity_season_id)`,
    ),
    [],
  );
  const memberIds = queryAll<{ member_id: number }>(
    db,
    `SELECT e.member_id FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id
      WHERE gm.group_id = 119`,
  ).map((row) => row.member_id);
  const rows = data<SeasonScores>('GET', `${BASE}/seasons/${SEASON}/scores`).rows.filter((row) =>
    memberIds.includes(row.member_id),
  );
  assert.ok(rows.length > 0);
  // 2, 3주차는 직접 입력 주차, 4주차는 승인 대기라 5주차만 미제출이다.
  assert.ok(rows.every((row) => row.attendance.missing_submission_count === 1));
});

test('ATT-26: ADV 팀 생성의 잘못된 요청을 거절한다', async () => {
  const context = await setup();
  const members = freeAdvEnrollments(context, 2);
  const [base] = queryAll<{ id: number }>(
    context.db,
    "SELECT id FROM member_enrollment WHERE activity_season_id = ? AND season_role = 'BASE' LIMIT 1",
    [SEASON],
  );
  const wrongs: Record<string, unknown>[] = [
    { track: 'ALL' },
    { name: ' ' },
    { name: '가'.repeat(51) },
    { planned_sessions: 8 },
    { member_enrollment_ids: [members[1]] },
    { member_enrollment_ids: [members[0], members[0]] },
    { member_enrollment_ids: [members[0], null] },
    { member_enrollment_ids: [members[0], base.id] },
  ];
  wrongs.forEach((wrong) =>
    expectApiError(() => createAdvTeam(context, members, wrong), 400, 'INVALID_INPUT_VALUE'),
  );
});

test('ATT-26: ADV 팀 생성의 충돌을 거절한다', async () => {
  const context = await setup();
  const [first, second, third] = freeAdvEnrollments(context, 3);
  createAdvTeam(context, [first]);
  expectApiError(
    () => createAdvTeam(context, [second, first], { name: '다른 프로젝트' }),
    409,
    'DUPLICATE_GROUP_MEMBERSHIP',
  );
  expectApiError(() => createAdvTeam(context, [second]), 409, 'DUPLICATE_GROUP_NAME');
  assert.equal(createAdvTeam(context, [second], { track: 'ENGINEERING' }).name, '시험 프로젝트');
  execute(
    context.db,
    "UPDATE member SET status = 'WITHDRAWN' WHERE id = (SELECT member_id FROM member_enrollment WHERE id = ?)",
    [third],
  );
  expectApiError(
    () => createAdvTeam(context, [third], { name: '셋째 프로젝트' }),
    409,
    'MEMBER_WITHDRAWN',
  );
});

test('ATT-26: ADV 팀 생성에서 병행 회원의 소속을 검사한다', async () => {
  const context = await setup();
  const [parallel] = freeAdvEnrollments(context, 1);
  execute(context.db, "UPDATE member_enrollment SET parallel_track = 'ENGINEERING' WHERE id = ?", [
    parallel,
  ]);
  createAdvTeam(context, [parallel]);
  expectApiError(
    () => createAdvTeam(context, [parallel], { track: 'VISUALIZATION' }),
    409,
    'DUPLICATE_GROUP_MEMBERSHIP',
  );
  createAdvTeam(context, [parallel], { track: 'ENGINEERING' });
  expectApiError(
    () => createAdvTeam(context, [parallel], { name: '셋째 프로젝트' }),
    409,
    'DUPLICATE_GROUP_MEMBERSHIP',
  );
});

test('ATT-28: ADV 팀 삭제의 거절과 성공', async () => {
  const context = await setup();
  const { call, db } = context;
  const team = createAdvTeam(context, freeAdvEnrollments(context, 2));
  const path = `${BASE}/groups/${team.id}`;
  expectApiError(() => call('DELETE', path, { version: 1 }), 409, 'OPTIMISTIC_LOCK_CONFLICT');

  const removeRecords = saveLeaderWeek4(context, team);
  expectApiError(() => call('DELETE', path, { version: 0 }), 409, 'GROUP_IN_USE');
  removeRecords();
  execute(
    db,
    `INSERT INTO admin (member_id, username, password, role, team_name, created_at, updated_at)
     VALUES (?, 'host_adv_test', 'test', 'HOST', '그룹리더', '2026-08-01', '2026-08-01')`,
    [team.leader?.member_id ?? null],
  );
  call('DELETE', path, { version: 0 });
  assert.equal(queryAll(db, "SELECT 1 FROM admin WHERE username = 'host_adv_test'").length, 0);
  expectApiError(() => call('GET', path), 404, 'GROUP_NOT_FOUND');
});

test('ATT-28: ADV 팀의 이름, 팀장, 팀원을 바꾼 뒤 예전 version으로 지우면 409다', async () => {
  const context = await setup();
  const { call, data } = context;
  const team = createAdvTeam(context, freeAdvEnrollments(context, 2));
  const path = `${BASE}/groups/${team.id}`;
  const detail = () => data<Detail>('GET', path);
  const leaderId = team.leader?.member_id;
  const [leader, member] = [
    team.members.find((item) => item.member_id === leaderId)!,
    team.members.find((item) => item.member_id !== leaderId)!,
  ];
  const writes: ((version: number) => unknown)[] = [
    (version) => call('PATCH', path, { name: '바꾼 프로젝트', version }),
    (version) => call('PUT', `${path}/leader`, { enrollment_id: member.enrollment_id, version }),
    (version) => call('PUT', `${path}/leader`, { enrollment_id: leader.enrollment_id, version }),
    (version) =>
      call('DELETE', `${path}/memberships`, { enrollment_id: member.enrollment_id, version }),
    (version) =>
      call('POST', `${path}/memberships`, { enrollment_id: member.enrollment_id, version }),
  ];
  writes.forEach((write) => {
    const { version } = detail();
    write(version);
    expectApiError(() => call('DELETE', path, { version }), 409, 'OPTIMISTIC_LOCK_CONFLICT');
  });
  // 화면은 저장한 뒤 목록을 다시 읽어 그 version으로 지운다.
  const list = data<{ group_id: number; version: number }[]>(
    'GET',
    `${BASE}/seasons/${SEASON}/groups?group_type=ADV_TEAM`,
  );
  call('DELETE', path, { version: list.find((item) => item.group_id === team.id)?.version });
});

test('ATT-29·30: ADV 팀원을 더하고 뺄 때 출결 행은 만들지 않는다', async () => {
  const context = await setup();
  const { db, call } = context;
  const [leader, member, other] = freeAdvEnrollments(context, 3);
  const team = createAdvTeam(context, [leader]);
  const path = `${BASE}/groups/${team.id}/memberships`;
  const recordCount = () =>
    queryAll(
      db,
      `SELECT r.team_id FROM adv_attendance_records r WHERE r.team_id = ?1
       UNION ALL
       SELECT s.group_id FROM attendance_record r JOIN attendance_session s ON s.id = r.session_id
        WHERE s.group_id = ?1`,
      [team.id],
    ).length;
  call('POST', path, { enrollment_id: member, version: 0 });
  assert.equal(recordCount(), 0);
  call('DELETE', path, { enrollment_id: member, version: 1 });
  assert.equal(recordCount(), 0);

  // ADV 회원이 아니거나 이미 다른 ADV 팀에 있으면 넣지 못한다.
  const [base] = queryAll<{ id: number }>(
    db,
    "SELECT id FROM member_enrollment WHERE activity_season_id = ? AND season_role = 'BASE' LIMIT 1",
    [SEASON],
  );
  expectApiError(
    () => call('POST', path, { enrollment_id: base.id, version: 2 }),
    400,
    'INVALID_INPUT_VALUE',
  );
  createAdvTeam(context, [other], { name: '다른 프로젝트' });
  expectApiError(
    () => call('POST', path, { enrollment_id: other, version: 2 }),
    409,
    'DUPLICATE_GROUP_MEMBERSHIP',
  );
});

test('ATT-27: ADV 팀의 부문은 출결을 입력하기 전에만 바꾼다', async () => {
  const context = await setup();
  const { data } = context;
  const team = createAdvTeam(context, freeAdvEnrollments(context, 1));
  const move = (track: unknown, version: number) =>
    data<Detail & { track: string }>('PATCH', `${BASE}/groups/${team.id}`, { track, version });
  assert.equal(move('ENGINEERING', 0).track, 'ENGINEERING');
  expectApiError(() => move(null, 1), 400, 'INVALID_INPUT_VALUE');
  saveLeaderWeek4(context, team);
  expectApiError(() => move('ANALYSIS', 1), 409, 'GROUP_IN_USE');
});
