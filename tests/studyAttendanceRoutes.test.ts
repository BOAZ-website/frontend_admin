import assert from 'node:assert/strict';
import { test } from 'node:test';

import initSqlJs from 'sql.js';

import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { syncStudyStorage } from '../src/shared/api/mock/studyStorage';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { schemaSql, seedSql } from './dbSql';

test('ATT-48/49/50 읽기와 직접 입력은 동일한 회차·출석부를 사용한다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  syncStudyStorage(db);
  const group = queryAll<{ id: number; season_period_id: number }>(
    db,
    `
    SELECT g.id,g.season_period_id FROM activity_group g
    JOIN activity_season s ON s.id=g.activity_season_id
    WHERE s.status='ACTIVE' AND g.group_type='STUDY' AND g.study_kind='GENERAL'
      AND EXISTS(SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id)
    LIMIT 1`,
  )[0];
  assert.ok(group);
  const uri = `/api/v1/admin/attendance/study/groups/${group.id}`;
  const sheet = dispatch(db, 'GET', `${uri}/sheet`, undefined) as {
    status: number;
    data: {
      members: { enrollment_id: number }[];
      rounds: { round_no: number; study_round_id: number | null }[];
    };
  };
  const round = sheet.data.rounds.find((r) => r.study_round_id === null);
  const week = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no DESC LIMIT 1',
    [group.season_period_id],
  )[0];
  assert.equal(sheet.status, 200);
  assert.ok(round);
  assert.ok(week);
  const update = dispatch(db, 'PUT', '/api/v1/admin/attendance/study/records', {
    group_id: group.id,
    round_no: round.round_no,
    study_row: 'GENERAL',
    held_on: week.start_date,
    cells: [
      { enrollment_id: sheet.data.members[0].enrollment_id, status: 'PRESENT', version: null },
    ],
  }) as { data: { study_round: { study_round_id: number }; results: { result: string }[] } };
  assert.equal(update.data.results[0].result, 'CREATED');
  const rounds = dispatch(db, 'GET', `${uri}/rounds`, undefined) as {
    data: { rounds: { round_no: number; study_round_id: number | null }[] };
  };
  assert.equal(
    rounds.data.rounds.find((r) => r.round_no === round.round_no)?.study_round_id,
    update.data.study_round.study_round_id,
  );
});

test('ATT-67/70/71/43–46 HOST 제출은 승인 전까지 공식 출결을 만들지 않는다', async (context) => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  syncStudyStorage(db);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  const group = queryAll<{
    id: number;
    activity_season_id: number;
    season_period_id: number;
    admin_id: number;
  }>(
    db,
    `
    SELECT g.id,g.activity_season_id,g.season_period_id,l.admin_id
    FROM activity_group g JOIN study_legacy_group bridge ON bridge.group_id=g.id
    JOIN admin_group_leader l ON l.group_id=bridge.legacy_team_id
    JOIN activity_season s ON s.id=g.activity_season_id
    WHERE s.status='ACTIVE' AND g.study_kind='GENERAL'
      AND EXISTS (SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id) LIMIT 1`,
  )[0];
  assert.ok(group);
  const week = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1',
    [group.season_period_id],
  )[0];
  context.mock.timers.enable({
    apis: ['Date'],
    now: new Date(`${week.start_date}T12:00:00+09:00`),
  });
  const round = queryAll<{ round_no: number }>(
    db,
    `
    WITH RECURSIVE slots(round_no) AS (
      SELECT 1 UNION ALL SELECT round_no+1 FROM slots
      WHERE round_no < (SELECT planned_sessions FROM activity_group WHERE id=?)
    )
    SELECT slots.round_no FROM slots LEFT JOIN study_round r ON r.group_id=? AND r.round_no=slots.round_no
    WHERE r.id IS NULL ORDER BY slots.round_no LIMIT 1
  `,
    [group.id, group.id],
  )[0]?.round_no;
  assert.ok(round);
  for (const mode of ['READ', 'WRITE'])
    execute(
      db,
      `
    INSERT INTO admin_permission_override(admin_id,permission,effect,granted_by,created_at)
    VALUES (?,?,'GRANT',1,CURRENT_TIMESTAMP)
    ON CONFLICT(admin_id,permission) DO UPDATE SET effect='GRANT'
  `,
      [group.admin_id, `ATTENDANCE_STUDY_ENTRY_OWN_GROUP_${mode}`],
    );
  const base = '/api/v1/admin/attendance';
  const uri = `${base}/leader/groups/${group.id}/rounds/${round}/submission`;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: group.admin_id });
  const discovery = dispatch(db, 'GET', `${base}/leader/groups`, undefined) as {
    data: { group_id: number }[];
  };
  assert.ok(discovery.data.some((item) => item.group_id === group.id));
  const pending = dispatch(db, 'GET', uri, undefined) as {
    data: { members: { enrollment_id: number }[] };
  };
  const created = dispatch(db, 'PUT', uri, {
    data: {
      version: null,
      held_on: week.start_date,
      items: pending.data.members.map(({ enrollment_id }) => ({
        enrollment_id,
        study_row: 'GENERAL',
        status: 'PRESENT',
      })),
    },
    photo: { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' },
  }) as {
    data: { submission_id: number; status: string; evidences: { photo: { evidence_id: number } } };
  };
  assert.equal(created.data.status, 'PENDING');
  const submissionId = created.data.submission_id;
  execute(db, 'UPDATE member SET name=? WHERE id=(SELECT member_id FROM admin WHERE id=?)', [
    '재제출 당시 이름',
    group.admin_id,
  ]);
  context.mock.timers.tick(1000);
  dispatch(db, 'PUT', uri, {
    data: {
      version: 0,
      held_on: week.start_date,
      items: pending.data.members.map(({ enrollment_id }) => ({
        enrollment_id,
        study_row: 'GENERAL',
        status: 'PRESENT',
      })),
    },
  });
  const resubmitted = queryAll<{ submitted_by_snapshot: string; submitted_by: number }>(
    db,
    'SELECT submitted_by_snapshot, submitted_by FROM attendance_submission WHERE id=?',
    [submissionId],
  )[0];
  assert.deepEqual(JSON.parse(resubmitted.submitted_by_snapshot), {
    admin_id: group.admin_id,
    name: '재제출 당시 이름',
  });
  assert.equal(resubmitted.submitted_by, group.admin_id);

  assert.equal(
    queryAll(db, 'SELECT id FROM study_round WHERE group_id=? AND round_no=?', [group.id, round])
      .length,
    0,
  );
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const list = dispatch(
    db,
    'GET',
    `${base}/seasons/${group.activity_season_id}/submissions?status=PENDING`,
    undefined,
  ) as { data: { submissions: { submission_id: number }[] } };
  assert.ok(list.data.submissions.some((item) => item.submission_id === submissionId));
  const detail = dispatch(db, 'GET', `${base}/submissions/${submissionId}`, undefined) as {
    data: { status: string };
  };
  assert.equal(detail.data.status, 'PENDING');
  assert.throws(
    () =>
      dispatch(
        db,
        'GET',
        `${base}/seasons/${group.activity_season_id}/submissions?status=REJECTED`,
        undefined,
      ),
    (error) => error instanceof ApiError && error.status === 400,
  );
  assert.throws(
    () =>
      dispatch(db, 'PATCH', `${base}/submissions/${submissionId}/reject`, {
        reason: '확인이 필요합니다.',
      }),
    (error) => error instanceof ApiError && error.code === 'ROUTE_NOT_FOUND',
  );
  assert.throws(
    () => dispatch(db, 'PATCH', `${base}/submissions/${submissionId}/approve`, { version: -1 }),
    (error) => error instanceof ApiError && error.code === 'OPTIMISTIC_LOCK_CONFLICT',
  );
  const stillPending = dispatch(db, 'GET', `${base}/submissions/${submissionId}`, undefined) as {
    data: { status: string };
  };
  assert.equal(stillPending.data.status, 'PENDING');
  assert.equal(
    queryAll(db, 'SELECT id FROM study_round WHERE group_id=? AND round_no=?', [group.id, round])
      .length,
    0,
  );

  const photo = dispatch(
    db,
    'GET',
    `${base}/submissions/${submissionId}/evidences/${created.data.evidences.photo.evidence_id}/url`,
    undefined,
  ) as { data: { is_current: boolean } };
  assert.equal(photo.data.is_current, true);
  const approved = dispatch(db, 'PATCH', `${base}/submissions/${submissionId}/approve`, {
    version: 1,
  }) as { data: { status: string; study_round: { study_round_id: number } } };
  assert.equal(approved.data.status, 'CONFIRMED');
  const recorded = queryAll(
    db,
    `
    SELECT 1 FROM attendance_record r JOIN attendance_session s ON s.id=r.session_id
    WHERE s.study_round_id=? AND r.source='SUBMISSION'`,
    [approved.data.study_round.study_round_id],
  );
  assert.equal(recorded.length, pending.data.members.length);
});

test('직접 입력한 스터디 출석은 예전 팀별 점수 API(study-scores)에도 반영된다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  syncStudyStorage(db);
  const group = queryAll<{ id: number; season_period_id: number; period_type: string }>(
    db,
    `
    SELECT g.id, g.season_period_id, p.period_type FROM activity_group g
    JOIN activity_season s ON s.id=g.activity_season_id
    JOIN season_period p ON p.id=g.season_period_id
    WHERE s.status='ACTIVE' AND g.group_type='STUDY' AND g.study_kind='GENERAL'
      AND EXISTS(SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id)
    LIMIT 1`,
  )[0];
  assert.ok(group);
  const uri = `/api/v1/admin/attendance/study/groups/${group.id}`;
  const sheet = dispatch(db, 'GET', `${uri}/sheet`, undefined) as {
    data: {
      members: { enrollment_id: number }[];
      rounds: { round_no: number; study_round_id: number | null }[];
    };
  };
  const round = sheet.data.rounds.find((r) => r.study_round_id === null);
  const week = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no DESC LIMIT 1',
    [group.season_period_id],
  )[0];
  assert.ok(round && week);
  const presentBefore = () => {
    const summary = dispatch(
      db,
      'GET',
      `/api/v1/attendance/study-scores?period=${group.period_type === 'VACATION' ? '방학' : '학기'}`,
      undefined,
    ) as { rows: { studyGroups: { name: string; presentCount: number }[] }[] };
    const name = queryAll<{ name: string }>(db, 'SELECT name FROM activity_group WHERE id=?', [
      group.id,
    ])[0]?.name;
    return summary.rows
      .flatMap((row) => row.studyGroups)
      .filter((studyGroup) => studyGroup.name === name)
      .reduce((sum, studyGroup) => sum + studyGroup.presentCount, 0);
  };
  const before = presentBefore();
  dispatch(db, 'PUT', '/api/v1/admin/attendance/study/records', {
    group_id: group.id,
    round_no: round.round_no,
    study_row: 'GENERAL',
    held_on: week.start_date,
    cells: sheet.data.members.map((member) => ({
      enrollment_id: member.enrollment_id,
      status: 'PRESENT',
      version: null,
    })),
  });
  assert.equal(presentBefore(), before + sheet.data.members.length);
});

test('ATT-50 운영진의 직접 입력은 그 주가 지난 뒤에도 받는다', async (context) => {
  context.mock.timers.enable({ apis: ['Date'], now: new Date('2999-01-01T12:00:00+09:00') });
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  syncStudyStorage(db);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const group = queryAll<{ id: number; season_period_id: number }>(
    db,
    `SELECT g.id,g.season_period_id FROM activity_group g
    JOIN activity_season s ON s.id=g.activity_season_id
    WHERE s.status='ACTIVE' AND g.group_type='STUDY' AND g.study_kind='GENERAL'
      AND EXISTS(SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id)
    LIMIT 1`,
  )[0];
  const sheet = dispatch(
    db,
    'GET',
    `/api/v1/admin/attendance/study/groups/${group.id}/sheet`,
    undefined,
  ) as {
    data: {
      members: { enrollment_id: number }[];
      rounds: { round_no: number; study_round_id: number | null }[];
    };
  };
  const round = sheet.data.rounds.find((r) => r.study_round_id === null);
  const week = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1',
    [group.season_period_id],
  )[0];
  assert.ok(round);
  const update = dispatch(db, 'PUT', '/api/v1/admin/attendance/study/records', {
    group_id: group.id,
    round_no: round.round_no,
    study_row: 'GENERAL',
    held_on: week.start_date,
    cells: [
      { enrollment_id: sheet.data.members[0].enrollment_id, status: 'PRESENT', version: null },
    ],
  }) as { data: { results: { result: string }[] } };
  assert.equal(update.data.results[0].result, 'CREATED');
});

test('ATT-70/71 운영 기간이 끝난 방학 스터디는 HOST가 조회만 하고 제출하면 403이다', async (context) => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  syncStudyStorage(db);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  const studyOf = (periodType: string) =>
    queryAll<{
      id: number;
      season_period_id: number;
      admin_id: number;
      semester_study_start_on: string;
    }>(
      db,
      `
    SELECT g.id,g.season_period_id,l.admin_id,s.semester_study_start_on
    FROM activity_group g JOIN study_legacy_group bridge ON bridge.group_id=g.id
    JOIN admin_group_leader l ON l.group_id=bridge.legacy_team_id
    JOIN activity_season s ON s.id=g.activity_season_id
    JOIN season_period p ON p.id=g.season_period_id
    WHERE s.status='ACTIVE' AND g.study_kind='GENERAL' AND p.period_type=?
      AND EXISTS (SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id) LIMIT 1`,
      [periodType],
    )[0];
  const group = studyOf('VACATION');
  const semesterGroup = studyOf('SEMESTER');
  assert.ok(group && semesterGroup);
  // 같은 HOST가 진행 중인 학기 스터디도 맡고 있어 스터디 담당 권한은 남아 있다.
  execute(
    db,
    `UPDATE admin_group_leader SET admin_id=? WHERE group_id=
      (SELECT legacy_team_id FROM study_legacy_group WHERE group_id=?)`,
    [group.admin_id, semesterGroup.id],
  );
  for (const mode of ['READ', 'WRITE'])
    execute(
      db,
      `INSERT INTO admin_permission_override(admin_id,permission,effect,granted_by,created_at)
      VALUES (?,?,'GRANT',1,CURRENT_TIMESTAMP)
      ON CONFLICT(admin_id,permission) DO UPDATE SET effect='GRANT'`,
      [group.admin_id, `ATTENDANCE_STUDY_ENTRY_OWN_GROUP_${mode}`],
    );
  const week = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1',
    [group.season_period_id],
  )[0];
  // 방학 스터디는 학기 스터디 1주차 시작일에 끝난다(ATT-70·71 운영 기간).
  context.mock.timers.enable({
    apis: ['Date'],
    now: new Date(`${group.semester_study_start_on}T12:00:00+09:00`),
  });
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: group.admin_id });
  const uri = `/api/v1/admin/attendance/leader/groups/${group.id}/rounds/1/submission`;

  const view = dispatch(db, 'GET', uri, undefined) as {
    data: {
      can_submit: boolean;
      blocked_reason: string | null;
      members: { enrollment_id: number }[];
    };
  };
  const before = queryAll(db, 'SELECT id FROM attendance_submission WHERE group_id=?', [group.id]);
  assert.equal(view.data.can_submit, false);
  assert.equal(view.data.blocked_reason, 'PERIOD_ENDED');
  assert.throws(
    () =>
      dispatch(db, 'PUT', uri, {
        data: {
          version: null,
          held_on: week.start_date,
          items: view.data.members.map(({ enrollment_id }) => ({
            enrollment_id,
            study_row: 'GENERAL',
            status: 'PRESENT',
          })),
        },
        photo: { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' },
      }),
    (error) => error instanceof ApiError && error.status === 403 && error.code === 'ACCESS_DENIED',
  );
  assert.deepEqual(
    queryAll(db, 'SELECT id FROM attendance_submission WHERE group_id=?', [group.id]),
    before,
  );
});

test('ATT-50 정정 사유는 글자 5자 이상 200자 이하만 받고, 진행일 변경 사유도 같다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  syncStudyStorage(db);
  const group = queryAll<{ id: number; season_period_id: number }>(
    db,
    `
    SELECT g.id,g.season_period_id FROM activity_group g
    JOIN activity_season s ON s.id=g.activity_season_id
    WHERE s.status='ACTIVE' AND g.group_type='STUDY' AND g.study_kind='GENERAL'
      AND EXISTS(SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id)
    LIMIT 1`,
  )[0];
  const sheet = dispatch(
    db,
    'GET',
    `/api/v1/admin/attendance/study/groups/${group.id}/sheet`,
    undefined,
  ) as {
    data: {
      members: { enrollment_id: number }[];
      rounds: { round_no: number; study_round_id: number | null }[];
    };
  };
  const round = sheet.data.rounds.find((r) => r.study_round_id === null);
  const weeks = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no DESC LIMIT 2',
    [group.season_period_id],
  );
  assert.ok(round && weeks.length === 2);
  const enrollmentId = sheet.data.members[0].enrollment_id;
  const write = (cell: Record<string, unknown>, heldOn = weeks[0].start_date) =>
    dispatch(db, 'PUT', '/api/v1/admin/attendance/study/records', {
      group_id: group.id,
      round_no: round.round_no,
      study_row: 'GENERAL',
      held_on: heldOn,
      cells: [{ enrollment_id: enrollmentId, ...cell }],
    }) as { data: { results: { result: string; error_code: string | null }[] } };
  write({ status: 'PRESENT', version: null });
  const tooLong = '가'.repeat(201);

  const rejected = write({ status: 'ABSENT_STUDY', version: 0, reason: tooLong });
  assert.deepEqual(
    [rejected.data.results[0].result, rejected.data.results[0].error_code],
    ['INVALID', 'INVALID_INPUT_VALUE'],
  );
  assert.throws(
    () => write({ status: 'PRESENT', version: 0, reason: tooLong }, weeks[1].start_date),
    (error) => error instanceof ApiError && error.code === 'INVALID_INPUT_VALUE',
  );
  const accepted = write({ status: 'ABSENT_STUDY', version: 0, reason: '가'.repeat(200) });
  assert.equal(accepted.data.results[0].result, 'UPDATED');
});
