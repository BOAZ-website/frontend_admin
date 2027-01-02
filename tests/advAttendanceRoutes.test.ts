/** ADV 출결 임시 API: 출석부(ATT-41), 직접 입력(ATT-42), 부문 출석부와 입력(ATT-85·86), 팀장 입력(ATT-67~69), 제출 검토(ATT-44~46). */
import assert from 'node:assert/strict';
import test, { mock, type TestContext } from 'node:test';

import initSqlJs from 'sql.js';

import type {
  AdvDashboard,
  AdvSheetTeam,
  AdvSubmissionDetail,
  AdvTrackSheet,
  AdvWeekSheet,
  SaveAdvRecordsResponse,
  SaveAdvTrackRecordsResponse,
} from '../src/entities/attendance/api/advAttendanceApi';
import type {
  AdvLeaderWeek,
  SubmitAdvWeekResponse,
} from '../src/entities/attendance/api/advLeaderApi';
import type { AttendanceOverview } from '../src/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import type { LeaderAdvGroup } from '../src/entities/attendance/api/studyLeaderApi';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { clearAdvLeaderWeeks, devSeedSql, schemaSql, seedSql } from './dbSql';

const BASE = '/api/v1/admin/attendance';
const SEASON = 27;
const MASTER = 1;
const LEADER = 102; // db/admin-seed.sql의 host_adv_ana1: 101번 팀장
const DEV_ACCOUNT = 41; // boaz_dev_all
const TEAM = 101;
const TRACK_TEAM = 118; // 팀원이 모두 반기 명단의 ADV 회원이다(101~109번은 시드에 BASE로 등록되어 부문 명단에 없다)
const LATE_TEAM = 119;
const ON_TIME_TEAM = 120;
const WEEK_1 = 101;
const WEEK_4 = 104; // 7월 27일~8월 2일. 팀장 입력이 시작되는 주차
const PHOTO = { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' };

type Method = 'GET' | 'PUT' | 'PATCH';
interface ApproveResult {
  status: string;
  version: number;
  applied_record_count: number;
  overwritten_record_count: number;
}

const seededDb = async () =>
  createDatabase(await initSqlJs(), schemaSql, `${seedSql}\n${devSeedSql}`);

/** 26-2의 팀장 입력 주차는 4주차의 승인 대기 제출 둘만 두고 비운다. */
async function setup(t: TestContext, today = '2026-07-30') {
  mock.timers.enable({ apis: ['Date'], now: new Date(`${today}T12:00:00+09:00`) });
  t.after(() => mock.timers.reset());
  const db = await seededDb();
  clearAdvLeaderWeeks(db);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(method: Method, path: string, body?: unknown) =>
    (router.dispatch(db, method, path, body) as { data: T }).data;
  const login = (accountId: number) =>
    router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId });
  const weekSheet = (weekId: number) =>
    call<AdvWeekSheet>('GET', `${BASE}/adv/sheet?week_id=${weekId}`);
  const teamOf = (weekId: number, groupId: number): AdvSheetTeam => {
    const team = weekSheet(weekId).teams.find((item) => item.group_id === groupId);
    assert.ok(team);
    return team;
  };
  const save = (body: unknown) => call<SaveAdvRecordsResponse>('PUT', `${BASE}/adv/records`, body);
  /** 팀장 입력 주차에 팀원 모두의 기록을 만들고 그 팀을 돌려준다. */
  const recordedTeam = () => {
    const cells = teamOf(WEEK_4, TEAM).members.map((m) => cell(m.enrollment_id, 'PRESENT'));
    save({ week_id: WEEK_4, group_id: TEAM, cells });
    return teamOf(WEEK_4, TEAM);
  };
  const trackSheet = (track: string, scope = `season_id=${SEASON}`) =>
    call<AdvTrackSheet>('GET', `${BASE}/adv/track-sheet?track=${track}&${scope}`);
  const saveTrack = (body: unknown) =>
    call<SaveAdvTrackRecordsResponse>('PUT', `${BASE}/adv/track-records`, body);
  const leaderPath = (groupId = TEAM, weekId = WEEK_4) =>
    `${BASE}/leader/groups/${groupId}/weeks/${weekId}/submission`;
  const leaderWeek = (groupId?: number, weekId?: number) =>
    call<AdvLeaderWeek>('GET', leaderPath(groupId, weekId));
  const itemsOf = (groupId = TEAM, status = 'PRESENT') =>
    queryAll<{ enrollment_id: number }>(
      db,
      'SELECT enrollment_id FROM group_membership WHERE group_id = ? ORDER BY enrollment_id',
      [groupId],
    ).map((row) => ({ ...row, status }));
  const submit = (body: unknown, groupId?: number, weekId?: number) =>
    call<SubmitAdvWeekResponse>('PUT', leaderPath(groupId, weekId), body);
  const first = (items: unknown = itemsOf()) => ({ data: { version: null, items }, photo: PHOTO });
  const submissionIdOf = (groupId: number, weekId = WEEK_4) =>
    queryAll<{ id: number }>(
      db,
      'SELECT id FROM attendance_submission WHERE group_id = ? AND week_id = ?',
      [groupId, weekId],
    )[0].id;
  const detail = (id: number) => call<AdvSubmissionDetail>('GET', `${BASE}/submissions/${id}`);
  const approve = (id: number, body: unknown) =>
    call<ApproveResult>('PATCH', `${BASE}/submissions/${id}/approve`, body);
  return {
    db,
    call,
    login,
    weekSheet,
    teamOf,
    save,
    recordedTeam,
    trackSheet,
    saveTrack,
    leaderPath,
    leaderWeek,
    itemsOf,
    submit,
    first,
    submissionIdOf,
    detail,
    approve,
  };
}

function rejects(run: () => unknown, status: number, code: string) {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof ApiError, String(error));
    assert.deepEqual([error.status, error.code], [status, code]);
    return true;
  });
}

const cell = (enrollmentId: number, status: string | null, over: object = {}) => ({
  enrollment_id: enrollmentId,
  status,
  record_id: null,
  version: null,
  ...over,
});

// 옛 표를 지울 때(#372) 이 테스트도 같이 지운다.
test('옛 ADV 시드와 새 표의 확정 출결이 같다(옛 표에 있는 종료 반기 16주차, 26-2 3주차까지)', async () => {
  const db = await seededDb();
  const old = queryAll(
    db,
    `SELECT r.team_id AS group_id, w.id AS week_id, m.enrollment_id,
            CASE r.status WHEN 'present' THEN 'PRESENT' WHEN 'late' THEN 'LATE' WHEN 'earlyLeave' THEN 'EARLY_LEAVE'
              WHEN 'absent' THEN 'EXCUSED_ABSENCE' WHEN 'excusedAbsent' THEN 'APPROVED_ABSENCE'
              WHEN 'remote' THEN 'REMOTE' WHEN 'unexcusedLate' THEN 'UNEXCUSED_LATE'
              WHEN 'unexcusedAbsent' THEN 'UNEXCUSED_ABSENCE' END AS status
       FROM adv_attendance_records r JOIN group_membership m ON m.id = r.member_id
       JOIN activity_group g ON g.id = r.team_id
       JOIN cohort_week_dates d ON d.cohort = g.activity_season_id AND 'w' || d.week_num = r.week_id
       JOIN season_week w ON w.activity_season_id = g.activity_season_id AND d.date BETWEEN w.start_date AND w.end_date
      WHERE r.status <> 'unmarked' ORDER BY 1, 2, 3`,
  );
  const current = queryAll(
    db,
    // 부문 입력 주차의 세션에는 팀이 없어 회원의 그 부문 팀으로 맞춘다.
    `SELECT COALESCE(s.group_id, (
              SELECT g.id FROM group_membership m JOIN activity_group g ON g.id = m.group_id
               WHERE m.enrollment_id = r.enrollment_id AND g.group_type = 'ADV_TEAM' AND g.track = s.track
            )) AS group_id, s.week_id, r.enrollment_id, r.status
       FROM attendance_record r JOIN attendance_session s ON s.id = r.session_id
       JOIN season_week w ON w.id = s.week_id
      WHERE s.activity_type = 'ADV'
        AND CASE s.activity_season_id WHEN ? THEN w.week_no <= 3 ELSE w.start_date <= (
          SELECT MAX(d.date) FROM cohort_week_dates d WHERE d.cohort = s.activity_season_id) END
      ORDER BY 1, 2, 3`,
    [SEASON],
  );
  assert.ok(old.length > 0);
  // 날짜로 이어지지 않아 빠진 옛 기록이 없는지 전체 수로도 본다.
  assert.equal(
    old.length,
    queryAll<{ n: number }>(
      db,
      "SELECT COUNT(*) AS n FROM adv_attendance_records WHERE status <> 'unmarked'",
    )[0].n,
  );
  assert.deepEqual(current, old);
});

test('ADV 시드의 제출에는 사진만 있고 PDF는 없다', async () => {
  const db = await seededDb();
  assert.deepEqual(
    queryAll(
      db,
      `SELECT DISTINCT e.evidence_type FROM submission_evidence e
         JOIN attendance_submission s ON s.id = e.submission_id WHERE s.round_no IS NULL`,
    ),
    [{ evidence_type: 'PHOTO' }],
  );
});

test('ADV 시드의 팀장 제출에는 인정결석이 없고, 공식 기록은 운영지원팀이 사유를 적고 고친 값이다', async () => {
  const db = await seededDb();
  assert.deepEqual(
    queryAll(
      db,
      `SELECT i.id FROM submission_item i JOIN attendance_submission s ON s.id = i.submission_id
        WHERE s.round_no IS NULL AND i.status = 'APPROVED_ABSENCE'`,
    ),
    [],
  );
  assert.deepEqual(
    queryAll(
      db,
      `SELECT a.group_id, w.week_no, r.source, r.recorded_by, r.version, h.action, h.actor_admin_id,
              h.before_json ->> 'status' AS before_status, h.reason IS NOT NULL AS has_reason
         FROM attendance_record r
         JOIN attendance_session a ON a.id = r.session_id JOIN season_week w ON w.id = a.week_id
         JOIN attendance_submission s ON s.group_id = a.group_id AND s.week_id = a.week_id
         LEFT JOIN attendance_record_history h ON h.record_id = r.id
        WHERE a.activity_type = 'ADV' AND r.status = 'APPROVED_ABSENCE' ORDER BY 1, 2`,
    ),
    [
      [104, 9],
      [113, 10],
      [118, 5],
      [120, 10],
    ].map(([group_id, week_no]) => ({
      group_id,
      week_no,
      source: 'DIRECT',
      recorded_by: MASTER,
      version: 1,
      action: 'UPDATE',
      actor_admin_id: MASTER,
      before_status: 'EXCUSED_ABSENCE',
      has_reason: 1,
    })),
  );
});

test('주차 출석부는 직접 입력 주차와 팀장 입력 주차를 나누고 팀별 기록을 준다', async (t) => {
  const { weekSheet, teamOf, login } = await setup(t);
  login(MASTER);
  const sheet = weekSheet(WEEK_1);
  assert.equal(sheet.entry_mode, 'DIRECT');
  assert.equal(sheet.adv_leader_entry_from_week?.week_id, WEEK_4);
  assert.equal(sheet.allowed_statuses.length, 8);
  const team = teamOf(WEEK_1, TEAM);
  assert.equal(team.activity_week_no, 1);
  assert.deepEqual(
    [team.summary.total_count, team.summary.recorded_count, team.summary.unrecorded_count],
    [4, 4, 0],
  );
  assert.ok(team.members.every((member) => member.record?.source === 'DIRECT'));
  // 부문 입력 주차의 기록은 보이지만 팀 화면에서는 고치지 못한다.
  assert.equal(team.session.session_id, null);
  assert.deepEqual(
    [team.can_direct_edit, team.direct_edit_blocked_reason],
    [false, 'ADV_TRACK_ENTRY_WEEK'],
  );

  assert.equal(weekSheet(WEEK_4).entry_mode, 'LEADER_SUBMISSION');
  const pending = teamOf(WEEK_4, ON_TIME_TEAM);
  assert.equal(pending.submission.status, 'PENDING');
  assert.deepEqual(
    [pending.can_direct_edit, pending.direct_edit_blocked_reason],
    [false, 'SUBMISSION_PENDING'],
  );
});

test('마감 뒤 내지 않은 팀장 입력 주차는 무단결석으로 보이고, 승인 대기면 그렇지 않다', async (t) => {
  const { teamOf, login, call } = await setup(t, '2026-08-05');
  login(MASTER);
  const missing = teamOf(WEEK_4, TEAM);
  assert.equal(missing.summary.missing_submission_count, 4);
  assert.ok(
    missing.members.every(
      (member) => member.record === null && member.effective_status === 'UNEXCUSED_ABSENCE',
    ),
  );
  assert.deepEqual(missing.summary.status_counts, []);
  assert.equal(teamOf(WEEK_4, ON_TIME_TEAM).summary.missing_submission_count, 0);

  const dashboard = call<AdvDashboard>('GET', `${BASE}/adv/sheet?season_id=${SEASON}`);
  const row = dashboard.rows.find((item) => item.group_id === TEAM);
  assert.equal(row?.cells.length, dashboard.weeks.length);
  const week4 = row?.cells.find((item) => item.week_id === WEEK_4);
  assert.deepEqual(week4, {
    week_id: WEEK_4,
    status: null,
    effective_status: 'UNEXCUSED_ABSENCE',
    is_missing_submission: true,
    submission_status: null,
  });
  const pending = dashboard.rows.find((item) => item.group_id === ON_TIME_TEAM);
  assert.equal(
    pending?.cells.find((item) => item.week_id === WEEK_4)?.submission_status,
    'PENDING',
  );
});

test('출석부 조회는 조건 없음 400, 없는 주차와 반기 404, 권한 없음 403이다', async (t) => {
  const { call, login, weekSheet } = await setup(t);
  login(MASTER);
  rejects(() => call('GET', `${BASE}/adv/sheet`), 400, 'INVALID_INPUT_VALUE');
  rejects(() => weekSheet(99999), 404, 'WEEK_NOT_FOUND');
  rejects(() => call('GET', `${BASE}/adv/sheet?season_id=999`), 404, 'SEASON_NOT_FOUND');
  login(LEADER);
  rejects(() => weekSheet(WEEK_1), 403, 'ACCESS_DENIED');
});

test('직접 입력은 칸별로 저장하고, 사유 없음과 버전 충돌은 그 칸만 실패한다', async (t) => {
  const { db, login, save, teamOf, recordedTeam } = await setup(t);
  login(MASTER);
  const [a, b, c] = recordedTeam().members;
  assert.ok(a.record && b.record && c.record);
  const saved = save({
    week_id: WEEK_4,
    group_id: TEAM,
    cells: [
      cell(a.enrollment_id, 'REMOTE', {
        record_id: a.record.record_id,
        version: a.record.version,
        reason: '비대면 참여 확인',
      }),
      cell(b.enrollment_id, 'REMOTE', {
        record_id: b.record.record_id,
        version: b.record.version,
      }),
      cell(c.enrollment_id, 'REMOTE', {
        record_id: c.record.record_id,
        version: c.record.version + 5,
        reason: '비대면 참여 확인',
      }),
      cell(999999, 'PRESENT'),
    ],
  });
  assert.deepEqual(
    saved.results.map((item) => item.error_code),
    [null, 'INVALID_INPUT_VALUE', 'OPTIMISTIC_LOCK_CONFLICT', 'INVALID_INPUT_VALUE'],
  );
  assert.equal(saved.is_team_remote, true);
  const team = teamOf(WEEK_4, TEAM);
  assert.equal(team.team_remote_count, 1);
  assert.equal(team.members[0].record?.status, 'REMOTE');
  const log = queryAll<{ action: string; target_type: string; target_ids: string }>(
    db,
    'SELECT action, target_type, target_ids FROM audit_log ORDER BY id DESC LIMIT 1',
  )[0];
  assert.deepEqual(log, {
    action: 'ATTENDANCE_EDIT',
    target_type: 'TEAM',
    target_ids: JSON.stringify([String(TEAM)]),
  });
});

test('출석부의 사유는 가장 최근 정정 사유이고, 정정한 적이 없으면 null이다', async (t) => {
  const { login, save, teamOf, recordedTeam } = await setup(t);
  login(MASTER);
  recordedTeam();
  const reasons = () => teamOf(WEEK_4, TEAM).members.map((member) => member.reason);
  assert.ok(reasons().every((reason) => reason === null));
  const edit = (status: string | null, reason: string) => {
    const { enrollment_id, record } = teamOf(WEEK_4, TEAM).members[0];
    const { record_id, version } = record ?? {};
    const saved = save({
      week_id: WEEK_4,
      group_id: TEAM,
      cells: [cell(enrollment_id, status, { record_id, version, reason })],
    });
    assert.equal(saved.results[0].error_code, null);
  };
  edit('REMOTE', '비대면 참여 확인');
  edit('LATE', '지각으로 다시 정정');
  assert.equal(reasons()[0], '지각으로 다시 정정');
  assert.ok(
    reasons()
      .slice(1)
      .every((reason) => reason === null),
  );
  edit(null, '잘못 입력한 기록');
  assert.equal(reasons()[0], '잘못 입력한 기록');
});

test('직접 입력의 오류는 정해진 순서와 코드로 거절한다', async (t) => {
  const { db, login, save, itemsOf } = await setup(t);
  login(MASTER);
  const [{ enrollment_id: id }] = itemsOf();
  const body = (over: object = {}) => ({
    week_id: WEEK_4,
    group_id: TEAM,
    cells: [cell(id, 'PRESENT')],
    ...over,
  });
  rejects(() => save(body({ cells: [] })), 400, 'INVALID_INPUT_VALUE');
  rejects(
    () => save(body({ cells: [cell(id, 'PRESENT'), cell(id, 'LATE')] })),
    400,
    'INVALID_INPUT_VALUE',
  );
  rejects(() => save(body({ week_id: 99999, group_id: 99999 })), 404, 'WEEK_NOT_FOUND');
  rejects(() => save(body({ group_id: 99999 })), 404, 'GROUP_NOT_FOUND');
  // 26-1 팀(114)은 종료된 반기라 주차가 다른 반기여도 종료가 먼저다.
  rejects(() => save(body({ group_id: 114 })), 409, 'SEASON_ARCHIVED');
  const study = queryAll<{ id: number }>(
    db,
    "SELECT id FROM activity_group WHERE activity_season_id = ? AND group_type = 'STUDY' AND deleted_at IS NULL LIMIT 1",
    [SEASON],
  )[0].id;
  rejects(() => save(body({ group_id: study })), 400, 'INVALID_INPUT_VALUE');
  rejects(() => save(body({ week_id: WEEK_4, group_id: ON_TIME_TEAM })), 409, 'SUBMISSION_PENDING');
  // 부문 입력 주차는 팀 출석부로 고치지 못한다.
  rejects(() => save(body({ week_id: WEEK_1 })), 409, 'ADV_TRACK_ENTRY_WEEK');
  login(LEADER);
  rejects(() => save(body()), 403, 'ACCESS_DENIED');
});

test('팀장은 담당 팀의 이번 주와 주차 내용을 보고, 담당이 아니거나 없는 팀은 403이다', async (t) => {
  const { login, call, leaderWeek } = await setup(t);
  login(LEADER);
  const groups = call<LeaderAdvGroup[]>('GET', `${BASE}/leader/groups`);
  const mine = groups.find((group) => group.group_id === TEAM);
  assert.deepEqual(
    [mine?.current_target?.week_id, mine?.current_target?.submission_status],
    [WEEK_4, null],
  );
  assert.equal(mine?.current_target?.can_submit, true);

  const week = leaderWeek();
  assert.equal(week.allowed_statuses.length, 7);
  assert.ok(!(week.allowed_statuses as string[]).includes('APPROVED_ABSENCE'));
  assert.equal(week.submission.submission_id, null);
  assert.equal(week.members.length, 4);
  assert.deepEqual(week.evidences, { photo: null, pdf: null });
  assert.equal(leaderWeek(TEAM, WEEK_1).blocked_reason, 'LEADER_ENTRY_NOT_OPEN');

  rejects(() => leaderWeek(ON_TIME_TEAM), 403, 'ACCESS_DENIED');
  rejects(() => leaderWeek(99999), 403, 'ACCESS_DENIED');
  rejects(() => leaderWeek(TEAM, 99999), 404, 'WEEK_NOT_FOUND');
});

test('개발 계정은 담당이 아닌 ADV 팀도 조회하고 내지만, 일반 팀장은 403이다', async (t) => {
  const { login, leaderWeek, submit, first, itemsOf } = await setup(t);
  login(DEV_ACCOUNT);
  assert.equal(leaderWeek(TEAM).group.group_id, TEAM);
  assert.equal(submit(first()).status, 'PENDING');
  login(LEADER);
  rejects(() => leaderWeek(104), 403, 'ACCESS_DENIED');
  rejects(() => submit(first(itemsOf(104)), 104), 403, 'ACCESS_DENIED');
});

test('팀장이 내면 승인 대기가 되고, 다시 내면 같은 제출의 버전이 오르고 사진은 남는다', async (t) => {
  const { db, login, submit, first, itemsOf, leaderWeek, teamOf } = await setup(t);
  login(LEADER);
  const saved = submit(first());
  assert.deepEqual(
    [saved.status, saved.version, saved.item_count, saved.held_on, saved.evidences.pdf],
    ['PENDING', 0, 4, null, null],
  );
  rejects(() => submit(first()), 409, 'OPTIMISTIC_LOCK_CONFLICT');
  const again = submit({ data: { version: 0, items: itemsOf(TEAM, 'REMOTE') } });
  assert.deepEqual([again.submission_id, again.version], [saved.submission_id, 1]);
  assert.equal(again.evidences.photo?.evidence_id, saved.evidences.photo?.evidence_id);
  const week = leaderWeek();
  assert.ok(week.members.every((member) => member.item?.status === 'REMOTE'));
  assert.equal(week.submission.is_late, false);
  assert.equal(
    queryAll<{ action: string }>(db, 'SELECT action FROM audit_log ORDER BY id DESC LIMIT 1')[0]
      .action,
    'ATTENDANCE_SUBMIT',
  );
  // 승인 전에는 공식 기록이 없다.
  login(MASTER);
  assert.equal(teamOf(WEEK_4, TEAM).summary.recorded_count, 0);
});

test('마감 뒤에 낸 제출은 지각 제출이다', async (t) => {
  const { login, submit, first, leaderWeek, detail, submissionIdOf } = await setup(t, '2026-08-05');
  login(LEADER);
  submit(first());
  assert.equal(leaderWeek().submission.is_late, true);
  login(MASTER);
  assert.equal(detail(submissionIdOf(LATE_TEAM)).is_late, true);
  assert.equal(detail(submissionIdOf(ON_TIME_TEAM)).is_late, false);
});

test('팀장 제출의 요청 오류는 400이다', async (t) => {
  const { login, submit, first, itemsOf } = await setup(t);
  login(LEADER);
  const items = itemsOf();
  const invalidCases: [unknown, string][] = [
    [{ photo: PHOTO }, 'MISSING_PARAMETER'],
    [{ data: { items }, photo: PHOTO }, 'INVALID_INPUT_VALUE'],
    [first([...items, items[0]]), 'INVALID_INPUT_VALUE'],
    [first(itemsOf(TEAM, 'APPROVED_ABSENCE')), 'INVALID_INPUT_VALUE'],
    [first(items.slice(1)), 'INVALID_INPUT_VALUE'],
    [first([...items, ...itemsOf(ON_TIME_TEAM)]), 'SUBMISSION_ITEM_NOT_MEMBER'],
    [{ data: { version: null, items } }, 'SUBMISSION_EVIDENCE_REQUIRED'],
    [{ ...first(), photo: { ...PHOTO, type: 'image/gif' } }, 'INVALID_FILE_TYPE'],
    [{ ...first(), photo: { ...PHOTO, size: 0 } }, 'INVALID_FILE_TYPE'],
    [{ ...first(), photo: { ...PHOTO, size: 5 * 1024 * 1024 + 1 } }, 'FILE_SIZE_EXCEEDED'],
    // ADV는 PDF를 받지 않는다.
    [{ ...first(), pdf: { ...PHOTO, type: 'application/pdf' } }, 'INVALID_INPUT_VALUE'],
  ];
  for (const [body, code] of invalidCases) rejects(() => submit(body), 400, code);
});

test('팀장 입력 시작 전, 시작하지 않은 주차, 승인된 제출은 409다', async (t) => {
  const { login, submit, first, approve, submissionIdOf } = await setup(t);
  login(LEADER);
  rejects(() => submit(first(), TEAM, WEEK_1), 409, 'LEADER_ENTRY_NOT_OPEN');
  rejects(() => submit(first(), TEAM, WEEK_4 + 1), 409, 'WEEK_NOT_STARTED');
  rejects(() => submit(first(), TEAM, 99999), 404, 'WEEK_NOT_FOUND');
  submit(first());
  login(MASTER);
  approve(submissionIdOf(TEAM), { version: 0 });
  login(LEADER);
  rejects(() => submit(first()), 409, 'SUBMISSION_ALREADY_CONFIRMED');
});

test('승인하면 제출 기록이 공식 출결이 되고, 지각 제출도 사유 없이 승인한다', async (t) => {
  const { db, login, detail, approve, submissionIdOf, teamOf, call } = await setup(t, '2026-08-05');
  login(MASTER);
  const id = submissionIdOf(LATE_TEAM);
  const before = detail(id);
  assert.deepEqual(
    [before.status, before.is_reviewable, before.group.group_type, before.round_no],
    ['PENDING', true, 'ADV_TEAM', null],
  );
  assert.equal(before.evidences.pdf, null);
  assert.ok(before.evidences.photo);
  const url = call<{ url: string }>(
    'GET',
    `${BASE}/submissions/${id}/evidences/${before.evidences.photo.evidence_id}/url`,
  );
  assert.ok(url.url);

  rejects(() => approve(id, { version: before.version + 1 }), 409, 'OPTIMISTIC_LOCK_CONFLICT');
  const result = approve(id, { version: before.version });
  assert.deepEqual(
    [result.status, result.applied_record_count, result.overwritten_record_count],
    ['CONFIRMED', before.items.length, 0],
  );
  const team = teamOf(WEEK_4, LATE_TEAM);
  assert.ok(team.members.every((member) => member.record?.source === 'SUBMISSION'));
  assert.equal(team.can_direct_edit, true);
  assert.equal(
    queryAll<{ n: number }>(
      db,
      'SELECT COUNT(*) AS n FROM attendance_record_history WHERE session_id = ?',
      [team.session.session_id],
    )[0].n,
    before.items.length,
  );
  rejects(() => approve(id, { version: result.version }), 409, 'SUBMISSION_NOT_PENDING');
  rejects(() => detail(999999), 404, 'SUBMISSION_NOT_FOUND');
});

test('직접 입력과 다른 제출은 덮어쓰기 확인과 사유가 있어야 승인한다', async (t) => {
  const { login, save, submit, first, itemsOf, detail, approve, submissionIdOf, teamOf } =
    await setup(t);
  const items = itemsOf();
  login(MASTER);
  // 첫 사람은 제출과 다르게, 둘째 사람은 같게 직접 입력해 둔다.
  save({
    week_id: WEEK_4,
    group_id: TEAM,
    cells: [cell(items[0].enrollment_id, 'LATE'), cell(items[1].enrollment_id, 'PRESENT')],
  });
  login(LEADER);
  submit(first());
  login(MASTER);
  const id = submissionIdOf(TEAM);
  assert.equal(detail(id).direct_conflict_count, 1);
  rejects(() => approve(id, { version: 0 }), 409, 'SESSION_HAS_DIRECT_RECORDS');
  rejects(() => approve(id, { version: 0, overwrite: true }), 400, 'INVALID_INPUT_VALUE');
  const result = approve(id, { version: 0, overwrite: true, reason: '제출 내용으로 정정' });
  assert.deepEqual([result.applied_record_count, result.overwritten_record_count], [3, 1]);
  const sourceOf = new Map(
    teamOf(WEEK_4, TEAM).members.map((m) => [m.enrollment_id, m.record?.source]),
  );
  assert.equal(sourceOf.get(items[0].enrollment_id), 'SUBMISSION');
  assert.equal(sourceOf.get(items[1].enrollment_id), 'DIRECT');
});

test('ADV 제출 검토는 스터디 권한만으로는 403이다', async (t) => {
  const { db, login, detail, approve, submissionIdOf } = await setup(t);
  const account = queryAll<{ id: number }>(
    db,
    "SELECT id FROM admin WHERE role = 'TEAM' AND team_name = '운영지원팀' ORDER BY id LIMIT 1",
  )[0].id;
  login(account);
  const id = submissionIdOf(ON_TIME_TEAM);
  assert.equal(detail(id).submission_id, id);
  for (const permission of ['ATTENDANCE_ADV_READ', 'ATTENDANCE_ADV_WRITE'])
    execute(
      db,
      "INSERT OR REPLACE INTO admin_permission_override (admin_id, permission, effect, granted_by, created_at) VALUES (?, ?, 'REVOKE', 1, CURRENT_TIMESTAMP)",
      [account, permission],
    );
  rejects(() => detail(id), 403, 'ACCESS_DENIED');
  rejects(() => approve(id, { version: 0 }), 403, 'ACCESS_DENIED');
});

test('승인 요청의 형식이 틀리면 ADV와 스터디 모두 400이다', async (t) => {
  const { db, login, approve, submissionIdOf } = await setup(t);
  login(MASTER);
  const study = queryAll<{ id: number }>(
    db,
    "SELECT id FROM attendance_submission WHERE status = 'PENDING' AND round_no IS NOT NULL LIMIT 1",
  )[0].id;
  for (const id of [submissionIdOf(ON_TIME_TEAM), study])
    for (const body of [
      {},
      { version: null },
      { version: '0' },
      { version: 0, extra: 1 },
      { version: 0, overwrite: 'true' },
      { version: 0, reason: {} },
    ])
      rejects(() => approve(id, body), 400, 'INVALID_INPUT_VALUE');
});

test('5MB를 넘으면 형식이 틀려도 크기 오류다', async (t) => {
  const { login, submit, first } = await setup(t);
  login(LEADER);
  const photo = { ...PHOTO, type: 'image/gif', size: 5 * 1024 * 1024 + 1 };
  rejects(() => submit({ ...first(), photo }), 400, 'FILE_SIZE_EXCEEDED');
});

test('병행을 포기한 회원은 포기 주차부터 대상이 아니고, 항목에 넣으면 400이다', async (t) => {
  const { db, login, submit, first, itemsOf, teamOf } = await setup(t, '2026-08-05');
  const [quit, ...rest] = itemsOf();
  execute(
    db,
    `UPDATE member_enrollment
        SET parallel_track = (SELECT track FROM activity_group WHERE id = ?),
            parallel_quit_on = '2026-07-30', parallel_quit_type = 'GIVE_UP', parallel_quit_reason = '병행 포기'
      WHERE id = ?`,
    [TEAM, quit.enrollment_id],
  );
  login(MASTER);
  const missingOf = (weekId: number) =>
    teamOf(weekId, TEAM).members.find((m) => m.enrollment_id === quit.enrollment_id)
      ?.is_missing_submission;
  assert.equal(missingOf(WEEK_4), false);
  assert.equal(teamOf(WEEK_4, TEAM).summary.missing_submission_count, rest.length);
  login(LEADER);
  rejects(() => submit(first()), 400, 'INVALID_INPUT_VALUE');
  assert.equal(submit(first(rest)).item_count, rest.length);
});

test('휴강 주차도 팀장 입력 주차로 판정하지만 미제출 결석은 없다', async (t) => {
  const { db, login, weekSheet, teamOf, call } = await setup(t, '2026-08-12');
  execute(db, 'UPDATE season_week SET is_void = 1 WHERE id = ?', [WEEK_4 + 1]);
  login(MASTER);
  assert.equal(weekSheet(WEEK_4 + 1).entry_mode, 'LEADER_SUBMISSION');
  assert.equal(teamOf(WEEK_4 + 1, TEAM).summary.missing_submission_count, 0);
  const dashboard = call<AdvDashboard>('GET', `${BASE}/adv/sheet?season_id=${SEASON}`);
  const cells = dashboard.rows.find((row) => row.group_id === TEAM)?.cells;
  assert.equal(cells?.find((c) => c.week_id === WEEK_4 + 1)?.effective_status, null);
  assert.equal(cells?.find((c) => c.week_id === WEEK_4 + 1)?.is_missing_submission, false);
  assert.equal(cells?.find((c) => c.week_id === WEEK_4)?.effective_status, 'UNEXCUSED_ABSENCE');
});

test('직접 입력은 같은 값이면 그대로 두고, 빈 값이면 기록을 지운다', async (t) => {
  const { login, save, teamOf, recordedTeam } = await setup(t);
  login(MASTER);
  const [a, b] = recordedTeam().members;
  assert.ok(a.record && b.record);
  const { results } = save({
    week_id: WEEK_4,
    group_id: TEAM,
    cells: [
      cell(a.enrollment_id, a.record.status, {
        record_id: a.record.record_id,
        version: a.record.version,
      }),
      cell(b.enrollment_id, null, {
        record_id: b.record.record_id,
        version: b.record.version,
        reason: '잘못 입력한 기록',
      }),
    ],
  });
  assert.deepEqual(
    results.map((item) => item.result),
    ['UNCHANGED', 'DELETED'],
  );
  assert.equal(teamOf(WEEK_4, TEAM).summary.recorded_count, 3);
});

test('진행 중이 아닌 반기는 직접 입력할 수 없다', async (t) => {
  const { db, login, save, itemsOf } = await setup(t);
  login(MASTER);
  execute(db, "UPDATE activity_season SET status = 'DRAFT' WHERE id = ?", [SEASON]);
  const [{ enrollment_id: id }] = itemsOf();
  rejects(
    () => save({ week_id: WEEK_1, group_id: TEAM, cells: [cell(id, 'PRESENT')] }),
    409,
    'SEASON_NOT_ACTIVE',
  );
});

test('전체 주차에서 ADV 1주차 전 칸은 비어 있다', async (t) => {
  const { db, login, call } = await setup(t);
  execute(db, "UPDATE activity_season SET adv_start_on = '2026-07-13' WHERE id = ?", [SEASON]);
  login(MASTER);
  const dashboard = call<AdvDashboard>('GET', `${BASE}/adv/sheet?season_id=${SEASON}`);
  assert.equal(dashboard.weeks[0].activity_week_no, null);
  assert.deepEqual(dashboard.rows.find((row) => row.group_id === TEAM)?.cells[0], {
    week_id: WEEK_1,
    status: null,
    effective_status: null,
    is_missing_submission: false,
    submission_status: null,
  });
});

test('부문 출석부는 팀이 없는 회원까지 주고, 칸은 주차 순서와 같다', async (t) => {
  const { login, trackSheet, teamOf } = await setup(t);
  login(MASTER);
  const sheet = trackSheet('ANALYSIS');
  assert.equal(sheet.allowed_statuses.length, 8);
  const weekIds = sheet.weeks.map((week) => week.week_id);
  assert.ok(
    sheet.rows.every((row) => row.cells.every((item, index) => item.week_id === weekIds[index])),
  );
  assert.ok(sheet.rows.some((row) => row.group_id === null));
  const [week1, , , week4] = sheet.weeks;
  assert.deepEqual(
    [week1.entry_mode, week1.can_edit, week1.edit_blocked_reason],
    ['DIRECT', true, null],
  );
  assert.deepEqual(
    [week4.entry_mode, week4.can_edit, week4.edit_blocked_reason],
    ['LEADER_SUBMISSION', false, 'ADV_TEAM_ENTRY_WEEK'],
  );
  // 같은 기록이 팀 출석부에도 보인다.
  for (const member of teamOf(WEEK_1, TRACK_TEAM).members) {
    const row = sheet.rows.find((item) => item.enrollment_id === member.enrollment_id);
    assert.equal(row?.group_id, TRACK_TEAM);
    assert.deepEqual(row?.cells[0].record, member.record);
  }
  assert.deepEqual(
    trackSheet('ANALYSIS', `week_id=${WEEK_4}`).weeks.map((week) => week.week_id),
    [WEEK_4],
  );
});

test('부문 출석부의 팀장 입력 주차는 팀 제출 상태와 미제출을 보인다', async (t) => {
  const { login, trackSheet, teamOf } = await setup(t, '2026-08-05');
  login(MASTER);
  const week4Of = (track: string, groupId: number) =>
    trackSheet(track)
      .rows.filter((row) => row.group_id === groupId)
      .map((row) => row.cells[3]);
  const missing = week4Of('ANALYSIS', TRACK_TEAM);
  assert.equal(missing.length, teamOf(WEEK_4, TRACK_TEAM).members.length);
  assert.ok(
    missing.every(
      (item) => item.is_missing_submission && item.effective_status === 'UNEXCUSED_ABSENCE',
    ),
  );
  const pending = week4Of('ENGINEERING', ON_TIME_TEAM);
  assert.ok(pending.length > 0);
  assert.ok(pending.every((item) => item.submission_status === 'PENDING'));
});

test('부문 입력은 칸별로 저장되어 팀 출석부에도 보이고, 사유 없음과 충돌은 그 칸만 실패한다', async (t) => {
  const { db, login, saveTrack, teamOf, trackSheet } = await setup(t);
  login(MASTER);
  const [a, b, c] = teamOf(WEEK_1, TRACK_TEAM).members;
  const noTeam = trackSheet('ANALYSIS').rows.find((row) => row.group_id === null);
  assert.ok(a.record && b.record && c.record && noTeam);
  const reason = '비대면 참여 확인';
  const versionOf = ({ record }: typeof a) => ({
    record_id: record?.record_id,
    version: record?.version,
  });
  const { results } = saveTrack({
    week_id: WEEK_1,
    track: 'ANALYSIS',
    cells: [
      cell(a.enrollment_id, 'REMOTE', { ...versionOf(a), reason }),
      cell(b.enrollment_id, 'REMOTE', versionOf(b)),
      cell(c.enrollment_id, 'REMOTE', { ...versionOf(c), version: c.record.version + 5, reason }),
      cell(noTeam.enrollment_id, 'PRESENT'),
      cell(999999, 'PRESENT'),
    ],
  });
  assert.deepEqual(
    results.map((item) => item.error_code),
    [null, 'INVALID_INPUT_VALUE', 'OPTIMISTIC_LOCK_CONFLICT', null, 'INVALID_INPUT_VALUE'],
  );
  const [savedA, savedB] = teamOf(WEEK_1, TRACK_TEAM).members;
  assert.deepEqual(
    [savedA.record?.status, savedA.reason, savedB.record?.status],
    ['REMOTE', reason, b.record.status],
  );
  const row = trackSheet('ANALYSIS').rows.find(
    (item) => item.enrollment_id === noTeam.enrollment_id,
  );
  assert.equal(row?.cells[0].record?.status, 'PRESENT');
  assert.deepEqual(
    queryAll(db, 'SELECT action, target_type FROM audit_log ORDER BY id DESC LIMIT 1'),
    [{ action: 'ATTENDANCE_EDIT', target_type: 'TEAM' }],
  );
});

test('부문 입력은 그 반기의 점수에 반영된다', async (t) => {
  const { login, call, saveTrack, trackSheet } = await setup(t);
  login(MASTER);
  const row = trackSheet('VISUALIZATION').rows.find(
    (item) => item.group_id === LATE_TEAM && item.cells[1].record === null,
  );
  assert.ok(row);
  const absences = () =>
    call<{ rows: { enrollment_id: number; attendance: { unexcused_absence_count: number } }[] }>(
      'GET',
      `${BASE}/seasons/${SEASON}/scores`,
    ).rows.find((item) => item.enrollment_id === row.enrollment_id)?.attendance
      .unexcused_absence_count;
  const before = absences();
  assert.ok(before !== undefined);
  saveTrack({
    week_id: row.cells[1].week_id,
    track: 'VISUALIZATION',
    cells: [cell(row.enrollment_id, 'UNEXCUSED_ABSENCE')],
  });
  assert.equal(absences(), before + 1);
});

test('팀이 없는 회원의 부문 입력도 본래 부문과 병행 부문 모두 점수와 출결 종합에 한 번씩 들어간다', async (t) => {
  const { db, login, call, saveTrack, trackSheet } = await setup(t);
  login(MASTER);
  const row = trackSheet('VISUALIZATION').rows.find(
    (item) => item.group_id === null && item.cells.every((c) => c.record === null),
  );
  assert.ok(row);
  execute(db, "UPDATE member_enrollment SET parallel_track = 'ENGINEERING' WHERE id = ?", [
    row.enrollment_id,
  ]);
  const resultOf = (unit: string) => {
    const scored = call<SeasonScores>(
      'GET',
      `${BASE}/seasons/${SEASON}/scores?unit=${unit}`,
    ).rows.find((item) => item.enrollment_id === row.enrollment_id);
    assert.ok(scored);
    const { unexcused_absence_count, late_count, target_week_count } = scored.attendance;
    return [unexcused_absence_count, late_count, target_week_count, scored.total_score];
  };
  const save = (track: string, status: string) =>
    saveTrack({
      week_id: row.cells[1].week_id,
      track,
      cells: [cell(row.enrollment_id, status)],
    });
  const [, , , total] = resultOf('SEASON');
  const [, , , semesterTotal] = resultOf('SEMESTER');
  assert.deepEqual(resultOf('SEASON'), [0, 0, 0, total]);
  save('VISUALIZATION', 'UNEXCUSED_ABSENCE');
  assert.deepEqual(resultOf('SEASON'), [1, 0, 1, Number(total) - 4]);
  save('ENGINEERING', 'LATE');
  assert.deepEqual(resultOf('SEASON'), [1, 1, 2, Number(total) - 5]);
  // 2주차는 방학이라 학기 점수에는 들어가지 않는다.
  assert.deepEqual(resultOf('SEMESTER'), [0, 0, 0, semesterTotal]);

  const overview = call<AttendanceOverview>('GET', `${BASE}/seasons/${SEASON}/overview`);
  const index = overview.columns.findIndex(
    (column) => column.activity_type === 'ADV' && column.week_no === 2,
  );
  const shown = overview.rows.find((item) => item.enrollment_id === row.enrollment_id);
  assert.deepEqual(
    [shown?.cells[index].status, shown?.cells[index].parallel?.status],
    ['UNEXCUSED_ABSENCE', 'LATE'],
  );

  // 2주차(7월 13일~19일)에 병행을 포기하면 그 주차부터 병행 부문만 빠진다.
  execute(
    db,
    "UPDATE member_enrollment SET parallel_quit_on = '2026-07-15', parallel_quit_type = 'GIVE_UP', parallel_quit_reason = '시험' WHERE id = ?",
    [row.enrollment_id],
  );
  assert.deepEqual(resultOf('SEASON'), [1, 0, 1, Number(total) - 4]);
});

test('부문 출석부의 병행 회원은 맨 뒤에 나오고 병행 표시와 포기일은 병행 부문에서만 준다', async (t) => {
  const { db, login, trackSheet } = await setup(t);
  login(MASTER);
  // 시드의 26-1 병행 회원은 모두 BASE라, ADV 회원 6번(분석)을 엔지니어링 병행으로 바꾼다.
  execute(
    db,
    `UPDATE member_enrollment SET parallel_track = 'ENGINEERING', parallel_quit_on = '2026-02-09',
            parallel_quit_type = 'GIVE_UP', parallel_quit_reason = '시험'
      WHERE activity_season_id = 26 AND member_id = 6`,
  );
  const parallel = trackSheet('ENGINEERING', 'season_id=26').rows;
  assert.ok(parallel.length > 1);
  assert.deepEqual(
    parallel.map((row) => row.is_parallel),
    parallel.map((_, index) => index === parallel.length - 1),
  );
  const last = parallel.at(-1);
  assert.deepEqual([last?.member_id, last?.parallel_quit_on], [6, '2026-02-09']);
  const own = trackSheet('ANALYSIS', 'season_id=26').rows.find((row) => row.member_id === 6);
  assert.deepEqual([own?.is_parallel, own?.parallel_quit_on], [false, null]);
});

test('부문 출석부와 부문 입력의 오류는 정해진 코드로 거절한다', async (t) => {
  const { db, login, call, trackSheet, saveTrack } = await setup(t);
  login(MASTER);
  const [{ enrollment_id: id }] = trackSheet('ANALYSIS').rows;
  const body = (over: object = {}) => ({
    week_id: WEEK_1,
    track: 'ANALYSIS',
    cells: [cell(id, 'PRESENT')],
    ...over,
  });
  rejects(() => trackSheet('ALL'), 400, 'INVALID_TRACK_SELECTION');
  rejects(
    () => call('GET', `${BASE}/adv/track-sheet?season_id=${SEASON}`),
    400,
    'MISSING_PARAMETER',
  );
  rejects(() => call('GET', `${BASE}/adv/track-sheet?track=ANALYSIS`), 400, 'INVALID_PARAMETER');
  rejects(() => trackSheet('ANALYSIS', 'week_id=99999'), 404, 'WEEK_NOT_FOUND');
  rejects(() => trackSheet('ANALYSIS', 'season_id=999'), 404, 'SEASON_NOT_FOUND');
  rejects(() => saveTrack(body({ track: 'ALL' })), 400, 'INVALID_TRACK_SELECTION');
  rejects(() => saveTrack(body({ cells: [] })), 400, 'INVALID_INPUT_VALUE');
  rejects(() => saveTrack(body({ week_id: 99999 })), 404, 'WEEK_NOT_FOUND');
  rejects(() => saveTrack(body({ week_id: WEEK_4 })), 409, 'ADV_TEAM_ENTRY_WEEK');
  login(LEADER);
  rejects(() => trackSheet('ANALYSIS'), 403, 'ACCESS_DENIED');
  rejects(() => saveTrack(body()), 403, 'ACCESS_DENIED');
  login(MASTER);
  execute(db, "UPDATE activity_season SET status = 'DRAFT' WHERE id = ?", [SEASON]);
  rejects(() => saveTrack(body()), 409, 'SEASON_NOT_ACTIVE');
});
