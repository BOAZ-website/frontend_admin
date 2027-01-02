import assert from 'node:assert/strict';
import { test } from 'node:test';

import initSqlJs from 'sql.js';

import type { SeasonScores } from '../src/entities/attendance/model/seasonScoreDto';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { ApiError, createRouter } from '../src/shared/api/mock/router';
import { createDatabase, execute, queryAll } from '../src/shared/db/createDatabase';
import { devSeedSql, schemaSql, seedSql } from './dbSql';
import { setGroupLeader } from './groupApi';

const codeOf = (call: () => unknown) => {
  try {
    call();
  } catch (error) {
    if (error instanceof ApiError) return `${error.status} ${error.code}`;
    throw error;
  }
  return 'ok';
};

test('ATT-48/49/50 읽기와 직접 입력은 동일한 회차·출석부를 사용한다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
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
      {
        enrollment_id: sheet.data.members[0].enrollment_id,
        status: 'PRESENT',
        record_id: null,
        version: null,
      },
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

test('ATT-67/70/71/44–46 HOST 제출은 승인 전까지 공식 출결을 만들지 않는다', async (context) => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  const group = queryAll<{
    id: number;
    activity_season_id: number;
    season_period_id: number;
    admin_id: number;
  }>(
    db,
    `
    SELECT g.id,g.activity_season_id,g.season_period_id,a.id AS admin_id
    FROM activity_group g JOIN admin_group_leader l ON l.current_group_id=g.id
    JOIN member_enrollment le ON le.id=l.enrollment_id JOIN admin a ON a.member_id=le.member_id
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
  // 제출 목록 API(ATT-43)는 명세에서 지워져 경로가 없다.
  assert.throws(
    () =>
      dispatch(
        db,
        'GET',
        `${base}/seasons/${group.activity_season_id}/submissions?status=PENDING`,
        undefined,
      ),
    (error) => error instanceof ApiError && error.code === 'ROUTE_NOT_FOUND',
  );
  const detail = dispatch(db, 'GET', `${base}/submissions/${submissionId}`, undefined) as {
    data: { status: string };
  };
  assert.equal(detail.data.status, 'PENDING');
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
  // 승인 대기 제출에 든 회원은 출결 기록이 없어도 명단에서 빼거나 구분을 바꿀 수 없다(ATT-22, ATT-21).
  const submitted = queryAll<{ id: number; member_id: number; version: number }>(
    db,
    `SELECT e.id, e.member_id, e.version FROM submission_item i
       JOIN member_enrollment e ON e.id = i.enrollment_id
      WHERE i.submission_id = ?
        AND NOT EXISTS (SELECT 1 FROM admin_group_leader l WHERE l.enrollment_id = e.id)
      LIMIT 1`,
    [submissionId],
  )[0];
  assert.ok(submitted);
  // 다른 이유로 막히지 않도록 이 회원의 출결 기록과 ADV 팀 소속을 비운다.
  execute(db, 'DELETE FROM attendance_record WHERE enrollment_id = ?', [submitted.id]);
  execute(
    db,
    "DELETE FROM group_membership WHERE enrollment_id = ? AND group_id IN (SELECT id FROM activity_group WHERE group_type = 'ADV_TEAM')",
    [submitted.id],
  );
  const enrollmentUri = `${base}/enrollments/${submitted.id}`;
  const season_role = queryAll<{ season_role: string }>(
    db,
    'SELECT season_role FROM member_enrollment WHERE id = ?',
    [submitted.id],
  )[0].season_role;
  for (const change of [
    () => dispatch(db, 'DELETE', enrollmentUri, { version: submitted.version }),
    () =>
      dispatch(db, 'PATCH', enrollmentUri, {
        version: submitted.version,
        season_role: season_role === 'BASE' ? 'ADV' : 'BASE',
        parallel_track: null,
      }),
  ]) {
    assert.throws(
      change,
      (error) =>
        error instanceof ApiError && error.status === 409 && error.code === 'ENROLLMENT_IN_USE',
    );
  }
  const roster = dispatch(
    db,
    'GET',
    `${base}/seasons/${group.activity_season_id}/enrollments`,
    undefined,
  ) as { data: { enrollments: { enrollment_id: number; has_attendance: boolean }[] } };
  assert.equal(
    roster.data.enrollments.find((row) => row.enrollment_id === submitted.id)?.has_attendance,
    true,
  );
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
  const scoresOfGroup = () => {
    dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
    const { data } = dispatch(
      db,
      'GET',
      `${base}/seasons/${group.activity_season_id}/scores`,
      undefined,
    ) as { data: SeasonScores };
    return data.rows.flatMap((row) =>
      row.study_groups
        .filter((item) => item.group_id === group.id)
        .map((item) => [
          row.enrollment_id,
          item.confirmed_round_count,
          item.present_count,
          row.total_score,
        ]),
    );
  };

  // 정정 흐름(출결 담당 결정 2026-12-19): 결석을 출석으로 바꾸려면 HOST 정정 제출과 사유 있는 승인을 거친다.
  const target = pending.data.members[0].enrollment_id;
  const recordOf = () =>
    queryAll<{ id: number; status: string; version: number; session_id: number }>(
      db,
      `SELECT r.id,r.status,r.version,r.session_id FROM attendance_record r
      JOIN attendance_session s ON s.id=r.session_id WHERE s.study_round_id=? AND r.enrollment_id=?`,
      [approved.data.study_round.study_round_id, target],
    )[0];
  const direct = (status: string) => {
    const record = recordOf();
    return (
      dispatch(db, 'PUT', `${base}/study/records`, {
        group_id: group.id,
        round_no: round,
        study_row: 'GENERAL',
        cells: [
          {
            enrollment_id: target,
            status,
            record_id: record.id,
            version: record.version,
            reason: '정정 흐름 확인용 사유',
          },
        ],
      }) as { data: { results: { result: string; error_code: string | null }[] } }
    ).data.results[0];
  };
  assert.equal(direct('ABSENT_STUDY').result, 'UPDATED');
  const blocked = direct('PRESENT');
  assert.deepEqual(
    [blocked.result, blocked.error_code],
    ['INVALID', 'SUBMISSION_EVIDENCE_REQUIRED'],
  );
  assert.equal(recordOf().status, 'ABSENT_STUDY');

  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: group.admin_id });
  const confirmedView = dispatch(db, 'GET', uri, undefined) as {
    data: { can_submit: boolean; blocked_reason: string | null };
  };
  assert.equal(confirmedView.data.can_submit, true);
  assert.equal(confirmedView.data.blocked_reason, null);
  const scoresBeforeCorrection = scoresOfGroup();
  assert.ok(scoresBeforeCorrection.some(([, confirmed]) => confirmed > 0));
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: group.admin_id });
  const correction = dispatch(db, 'PUT', uri, {
    data: {
      version: 2,
      held_on: week.start_date,
      items: pending.data.members.map(({ enrollment_id }) => ({
        enrollment_id,
        study_row: 'GENERAL',
        status: 'PRESENT',
      })),
    },
    photo: { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' },
  }) as { data: { submission_id: number; status: string; version: number } };
  assert.deepEqual(
    [correction.data.submission_id, correction.data.status, correction.data.version],
    [submissionId, 'PENDING', 3],
  );
  // 승인 전까지 공식 출결은 그대로다.
  assert.equal(recordOf().status, 'ABSENT_STUDY');
  // 정정 제출이 바꾼 진행일을 다시 고칠 때 채운다(승인된 진행일로 되돌리지 않는다).
  const setPendingDate = (heldOn: string) =>
    execute(db, 'UPDATE submission_item SET held_on=? WHERE submission_id=?', [
      heldOn,
      submissionId,
    ]);
  const nextDay = `${week.start_date.slice(0, 8)}${String(Number(week.start_date.slice(8)) + 1).padStart(2, '0')}`;
  setPendingDate(nextDay);
  const pendingView = dispatch(db, 'GET', uri, undefined) as {
    data: { suggested_held_on: string | null };
  };
  assert.equal(pendingView.data.suggested_held_on, nextDay);
  setPendingDate(week.start_date);

  // 승인 대기 중에도 이미 인정된 회차는 점수에 남는다.
  assert.deepEqual(scoresOfGroup(), scoresBeforeCorrection);

  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const approve = (reason?: string, overwrite = true) =>
    dispatch(db, 'PATCH', `${base}/submissions/${submissionId}/approve`, {
      version: 3,
      overwrite,
      reason,
    }) as {
      data: { status: string; applied_record_count: number; overwritten_record_count: number };
    };
  for (const reason of [undefined, '짧음'])
    assert.throws(
      () => approve(reason),
      (error) => error instanceof ApiError && error.code === 'INVALID_INPUT_VALUE',
    );
  assert.equal(recordOf().status, 'ABSENT_STUDY');
  // 상태가 다른 직접 입력 기록이 있으면 overwrite 없이 409다(ATT-46).
  assert.equal(
    codeOf(() => approve('사진으로 출석 확인함', false)),
    '409 SESSION_HAS_DIRECT_RECORDS',
  );
  // 상태가 같은 직접 입력 기록만 있으면 overwrite 없이 승인되고, 그 기록은 그대로 남는다.
  const kept = pending.data.members[1].enrollment_id;
  const sourceOf = (enrollmentId: number, source?: string) => {
    if (source)
      execute(db, 'UPDATE attendance_record SET source=? WHERE session_id=? AND enrollment_id=?', [
        source,
        recordOf().session_id,
        enrollmentId,
      ]);
    return queryAll<{ status: string; source: string; version: number }>(
      db,
      'SELECT status,source,version FROM attendance_record WHERE session_id=? AND enrollment_id=?',
      [recordOf().session_id, enrollmentId],
    )[0];
  };
  sourceOf(target, 'SUBMISSION');
  const keptBefore = sourceOf(kept, 'DIRECT');
  const approval = approve('사진으로 출석 확인함', false).data;
  assert.deepEqual(
    [approval.status, approval.applied_record_count, approval.overwritten_record_count],
    ['CONFIRMED', pending.data.members.length - 1, 0],
  );
  assert.deepEqual(sourceOf(kept), keptBefore);
  assert.equal(recordOf().status, 'PRESENT');
  // 사유는 상태가 바뀐 기록의 이력에만 남는다.
  const reasons = queryAll<{ enrollment_id: number; reason: string | null }>(
    db,
    `SELECT enrollment_id,reason FROM attendance_record_history WHERE id IN
      (SELECT MAX(id) FROM attendance_record_history WHERE session_id=? GROUP BY enrollment_id)`,
    [recordOf().session_id],
  );
  assert.deepEqual(
    reasons.map((row) => row.reason).sort(),
    [...pending.data.members.slice(1).map(() => null), '사진으로 출석 확인함'].sort(),
  );

  // 같은 제출을 승인 전으로 되돌려, 상태가 다른 직접 입력 기록을 덮어쓰는 승인을 확인한다(ATT-46).
  execute(db, "UPDATE attendance_submission SET status='PENDING',version=3 WHERE id=?", [
    submissionId,
  ]);
  execute(db, "UPDATE attendance_record SET status='ABSENT_STUDY' WHERE id=?", [recordOf().id]);
  sourceOf(target, 'DIRECT');
  const overwriteApproval = approve('사진으로 출석 확인함').data;
  assert.deepEqual(
    [
      overwriteApproval.status,
      overwriteApproval.applied_record_count,
      overwriteApproval.overwritten_record_count,
    ],
    ['CONFIRMED', pending.data.members.length - 1, 1],
  );
  const { status, source } = sourceOf(target);
  assert.deepEqual([status, source], ['PRESENT', 'SUBMISSION']);
  assert.deepEqual(sourceOf(kept), keptBefore);
});

test('직접 입력한 스터디 출석은 예전 팀별 점수 API(study-scores)에도 반영된다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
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
      record_id: null,
      version: null,
    })),
  });
  assert.equal(presentBefore(), before + sheet.data.members.length);
});

test('ATT-50 운영진의 직접 입력은 그 주가 지난 뒤에도 받는다', async (context) => {
  context.mock.timers.enable({ apis: ['Date'], now: new Date('2999-01-01T12:00:00+09:00') });
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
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
      {
        enrollment_id: sheet.data.members[0].enrollment_id,
        status: 'PRESENT',
        record_id: null,
        version: null,
      },
    ],
  }) as { data: { results: { result: string }[] } };
  assert.equal(update.data.results[0].result, 'CREATED');
});

test('ATT-70/71 운영 기간이 끝난 방학 스터디도 반기가 진행 중이면 HOST가 제출할 수 있다', async (context) => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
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
    SELECT g.id,g.season_period_id,a.id AS admin_id,s.semester_study_start_on
    FROM activity_group g JOIN admin_group_leader l ON l.current_group_id=g.id
    JOIN member_enrollment le ON le.id=l.enrollment_id JOIN admin a ON a.member_id=le.member_id
    JOIN activity_season s ON s.id=g.activity_season_id
    JOIN season_period p ON p.id=g.season_period_id
    WHERE s.status='ACTIVE' AND g.study_kind='GENERAL' AND p.period_type=?
      AND EXISTS (SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id) LIMIT 1`,
      [periodType],
    )[0];
  const group = studyOf('VACATION');
  assert.ok(group);
  // 이 HOST가 맡은 스터디는 끝난 방학 스터디뿐이다. 그래도 반기가 진행 중이면 담당 권한이 남는다.
  execute(
    db,
    `UPDATE admin_group_leader SET revoked_at=datetime('now')
      WHERE revoked_at IS NULL AND group_id<>? AND enrollment_id IN
        (SELECT e.id FROM member_enrollment e JOIN admin a ON a.member_id=e.member_id WHERE a.id=?)`,
    [group.id, group.admin_id],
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
      submission: { version: number | null };
      members: { enrollment_id: number }[];
    };
  };
  // 운영 기간 종료 뒤의 출결 정정을 HOST 정정 제출로 받는다(출결 담당 결정 2026-12-19).
  assert.equal(view.data.can_submit, true);
  assert.equal(view.data.blocked_reason, null);
  const submitted = dispatch(db, 'PUT', uri, {
    data: {
      version: view.data.submission.version,
      held_on: week.start_date,
      items: view.data.members.map(({ enrollment_id }) => ({
        enrollment_id,
        study_row: 'GENERAL',
        status: 'PRESENT',
      })),
    },
    photo: { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' },
  }) as { data: { status: string } };
  assert.equal(submitted.data.status, 'PENDING');
});

test('ATT-50 정정 사유는 글자 5자 이상 200자 이하만 받고, 진행일 변경 사유도 같다', async () => {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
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
  write({ status: 'PRESENT', record_id: null, version: null });
  const recordId = queryAll<{ id: number }>(
    db,
    'SELECT id FROM attendance_record WHERE enrollment_id=? ORDER BY id DESC LIMIT 1',
    [enrollmentId],
  )[0].id;
  const tooLong = '가'.repeat(201);

  const rejected = write({
    status: 'ABSENT_STUDY',
    record_id: recordId,
    version: 0,
    reason: tooLong,
  });
  assert.deepEqual(
    [rejected.data.results[0].result, rejected.data.results[0].error_code],
    ['INVALID', 'INVALID_INPUT_VALUE'],
  );
  assert.throws(
    () =>
      write(
        { status: 'PRESENT', record_id: recordId, version: 0, reason: tooLong },
        weeks[1].start_date,
      ),
    (error) => error instanceof ApiError && error.code === 'INVALID_INPUT_VALUE',
  );
  const accepted = write({
    status: 'ABSENT_STUDY',
    record_id: recordId,
    version: 0,
    reason: '가'.repeat(200),
  });
  assert.equal(accepted.data.results[0].result, 'UPDATED');
});

async function studyWriteSetup() {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const group = queryAll<{ id: number; season_period_id: number }>(
    db,
    `
    SELECT g.id,g.season_period_id FROM activity_group g
    JOIN activity_season s ON s.id=g.activity_season_id
    WHERE s.status='ACTIVE' AND g.group_type='STUDY' AND g.study_kind='GENERAL'
      AND EXISTS(SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id)
    LIMIT 1`,
  )[0];
  type Sheet = {
    data: {
      members: { enrollment_id: number }[];
      rounds: {
        round_no: number;
        study_round_id: number | null;
        can_direct_edit: boolean;
        cells: { enrollment_id: number; reason: string | null }[];
      }[];
    };
  };
  const sheet = () =>
    dispatch(
      db,
      'GET',
      `/api/v1/admin/attendance/study/groups/${group.id}/sheet`,
      undefined,
    ) as Sheet;
  const round = sheet().data.rounds.find((r) => r.study_round_id === null);
  const week = queryAll<{ id: number; start_date: string }>(
    db,
    'SELECT id, start_date FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1',
    [group.season_period_id],
  )[0];
  assert.ok(round && week);
  const enrollmentId = sheet().data.members[0].enrollment_id;
  const write = (cells: Record<string, unknown>[], extra: Record<string, unknown> = {}) =>
    dispatch(db, 'PUT', '/api/v1/admin/attendance/study/records', {
      group_id: group.id,
      round_no: round.round_no,
      study_row: 'GENERAL',
      held_on: week.start_date,
      cells,
      ...extra,
    }) as {
      data: {
        results: {
          result: string;
          error_code: string | null;
          record: { record_id: number; version: number } | null;
        }[];
      };
    };
  return { db, dispatch, group, sheet, round, week, enrollmentId, write };
}

test('ATT-50 지웠다 다시 만든 기록은 예전 record_id로 보내면 CONFLICT이고, 한쪽만 null이면 INVALID다', async () => {
  const { enrollmentId, write, sheet, round } = await studyWriteSetup();
  const created = write([
    { enrollment_id: enrollmentId, status: 'PRESENT', record_id: null, version: null },
  ]).data.results[0].record;
  assert.ok(created);
  write([
    {
      enrollment_id: enrollmentId,
      status: null,
      record_id: created.record_id,
      version: created.version,
      reason: '잘못 입력한 출석을 지움',
    },
  ]);
  // 지운 칸도 마지막 사유를 준다(ATT-48).
  const cleared = sheet().data.rounds.find((r) => r.round_no === round.round_no);
  assert.equal(
    cleared?.cells.find((c) => c.enrollment_id === enrollmentId)?.reason,
    '잘못 입력한 출석을 지움',
  );
  // SQLite는 마지막 id를 다시 쓰므로, 실제 DB처럼 새 id가 나오게 다른 칸을 먼저 만든다.
  const other = sheet().data.members[1].enrollment_id;
  write([{ enrollment_id: other, status: 'PRESENT', record_id: null, version: null }]);
  const recreated = write([
    { enrollment_id: enrollmentId, status: 'PRESENT', record_id: null, version: null },
  ]).data.results[0].record;
  assert.ok(recreated);
  assert.equal(recreated.version, created.version);
  assert.notEqual(recreated.record_id, created.record_id);

  const stale = write([
    {
      enrollment_id: enrollmentId,
      status: 'ABSENT_STUDY',
      record_id: created.record_id,
      version: created.version,
      reason: '예전 화면에서 보낸 정정',
    },
  ]).data.results[0];
  assert.deepEqual([stale.result, stale.error_code], ['CONFLICT', 'OPTIMISTIC_LOCK_CONFLICT']);
  const halfNull = write([
    {
      enrollment_id: enrollmentId,
      status: 'ABSENT_STUDY',
      record_id: recreated.record_id,
      version: null,
      reason: '버전을 빠뜨린 정정',
    },
  ]).data.results[0];
  assert.deepEqual([halfNull.result, halfNull.error_code], ['INVALID', 'INVALID_INPUT_VALUE']);
});

test('ATT-50 요청 안 회원 중복은 400, 같은 회차에 승인 대기 제출이 있으면 409 SUBMISSION_PENDING이다', async () => {
  const { db, group, sheet, round, week, enrollmentId, write } = await studyWriteSetup();
  const cell = { enrollment_id: enrollmentId, status: 'PRESENT', record_id: null, version: null };
  assert.throws(
    () => write([cell, cell]),
    (error) => error instanceof ApiError && error.status === 400,
  );
  execute(
    db,
    "INSERT INTO attendance_submission(group_id,week_id,round_no,status,submitted_at) VALUES (?,?,?,'PENDING',?)",
    [group.id, week.id, round.round_no, `${week.start_date}T12:00:00+09:00`],
  );
  assert.equal(
    sheet().data.rounds.find((r) => r.round_no === round.round_no)?.can_direct_edit,
    false,
  );
  assert.throws(
    () => write([cell]),
    (error) =>
      error instanceof ApiError && error.status === 409 && error.code === 'SUBMISSION_PENDING',
  );
});

test('ATT-50 진행일을 바꿀 때는 기록이 없는 칸까지 요청한 모든 칸에 사유가 있어야 한다', async () => {
  const { db, group, sheet, enrollmentId, write } = await studyWriteSetup();
  const created = write([
    { enrollment_id: enrollmentId, status: 'PRESENT', record_id: null, version: null },
  ]).data.results[0].record;
  assert.ok(created);
  const nextWeek = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1 OFFSET 1',
    [group.season_period_id],
  )[0];
  assert.ok(nextWeek);
  const other = sheet().data.members[1].enrollment_id;
  assert.throws(
    () =>
      write(
        [
          { enrollment_id: enrollmentId, status: 'PRESENT', ...created, reason: '진행일을 고침' },
          { enrollment_id: other, status: 'PRESENT', record_id: null, version: null },
        ],
        { held_on: nextWeek.start_date },
      ),
    (error) => error instanceof ApiError && error.status === 400,
  );
});

test('ATT-44/45 보관 기간이 지난 증빙은 주소 없이 만료로 주고 410이며, 충돌은 직접 입력과 상태가 다를 때만 센다', async (context) => {
  const { db, dispatch, group, sheet, round, week, enrollmentId, write } = await studyWriteSetup();
  const other = sheet().data.members[1].enrollment_id;
  write([{ enrollment_id: enrollmentId, status: 'PRESENT', record_id: null, version: null }]);
  write([{ enrollment_id: other, status: 'ABSENT_STUDY', record_id: null, version: null }]);
  execute(
    db,
    "INSERT INTO attendance_submission(group_id,week_id,round_no,status,submitted_at) VALUES (?,?,?,'PENDING',?)",
    [group.id, week.id, round.round_no, `${week.start_date}T12:00:00+09:00`],
  );
  const submissionId = queryAll<{ id: number }>(
    db,
    'SELECT MAX(id) AS id FROM attendance_submission',
  )[0].id;
  for (const id of [enrollmentId, other])
    execute(
      db,
      "INSERT INTO submission_item(submission_id,slot_key,round_no,study_row,enrollment_id,status) VALUES (?,?,?,'GENERAL',?,'PRESENT')",
      [submissionId, `R${round.round_no}:GENERAL`, round.round_no, id],
    );
  execute(
    db,
    "INSERT INTO submission_evidence(submission_id,evidence_type,s3_key,content_type,file_size,created_at) VALUES (?,'PHOTO','data:image/png;base64,AA==','image/png',1,datetime('now','-7 months'))",
    [submissionId],
  );
  const uri = `/api/v1/admin/attendance/submissions/${submissionId}`;
  const detail = dispatch(db, 'GET', uri, undefined) as {
    data: {
      direct_conflict_count: number;
      items: { enrollment_id: number; has_direct_conflict: boolean }[];
      evidences: {
        photo: { evidence_id: number; url: string | null; is_expired: boolean } | null;
      };
    };
  };
  const conflictOf = (id: number) =>
    detail.data.items.find((item) => item.enrollment_id === id)?.has_direct_conflict;
  assert.deepEqual([conflictOf(enrollmentId), conflictOf(other)], [false, true]);
  assert.equal(detail.data.direct_conflict_count, 1);
  const photo = detail.data.evidences.photo;
  assert.ok(photo);
  assert.deepEqual([photo.is_expired, photo.url], [true, null]);
  assert.throws(
    () => dispatch(db, 'GET', `${uri}/evidences/${photo.evidence_id}/url`, undefined),
    (error) =>
      error instanceof ApiError && error.status === 410 && error.code === 'EVIDENCE_EXPIRED',
  );

  // 8월 31일의 6개월 전은 2월 말일이다. 3월 1일에 올린 증빙은 아직 보관 기간 안이다.
  context.mock.timers.enable({ apis: ['Date'], now: new Date('2026-08-31T12:00:00+09:00') });
  execute(db, "UPDATE submission_evidence SET created_at='2026-03-01 03:00:00' WHERE id=?", [
    photo.evidence_id,
  ]);
  const monthEnd = dispatch(db, 'GET', uri, undefined) as typeof detail;
  assert.equal(monthEnd.data.evidences.photo?.is_expired, false);
});

/** 운영지원팀으로 로그인한 임시 DB와, 진행 중 반기의 스터디 그룹 하나. */
async function studyFixture(kind: 'GENERAL' | 'MENMEN', seed = seedSql) {
  const db = createDatabase(await initSqlJs(), schemaSql, seed);
  const dispatch = createRouter(MOCK_ROUTES).dispatch;
  dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const group = queryAll<{ id: number; season_period_id: number }>(
    db,
    `SELECT g.id,g.season_period_id FROM activity_group g
    JOIN activity_season s ON s.id=g.activity_season_id
    WHERE s.status='ACTIVE' AND g.group_type='STUDY' AND g.study_kind=?
      AND EXISTS(SELECT 1 FROM group_membership gm WHERE gm.group_id=g.id)
    ORDER BY (SELECT COUNT(*) FROM study_round r WHERE r.group_id=g.id) DESC LIMIT 1`,
    [kind],
  )[0];
  assert.ok(group);
  const sheet = () =>
    (
      dispatch(db, 'GET', `/api/v1/admin/attendance/study/groups/${group.id}/sheet`, undefined) as {
        data: {
          members: { enrollment_id: number }[];
          rounds: {
            round_no: number;
            study_round_id: number | null;
            held_on: string | null;
            week: { week_id: number } | null;
            can_direct_edit: boolean;
          }[];
        };
      }
    ).data;
  const put = (body: Record<string, unknown>) =>
    dispatch(db, 'PUT', '/api/v1/admin/attendance/study/records', {
      group_id: group.id,
      ...body,
    }) as { data: { results: { result: string }[] } };
  return { db, dispatch, group, sheet, put };
}

test('ATT-50 유효한 칸이 없으면 회차를 만들지 않고, 달력에 없는 진행일은 400이다', async () => {
  const { db, group, sheet, put } = await studyFixture('GENERAL');
  const { members, rounds } = sheet();
  const round = rounds.find((r) => r.study_round_id === null);
  const weeks = queryAll<{ start_date: string; end_date: string }>(
    db,
    'SELECT start_date,end_date FROM season_week WHERE period_id=? ORDER BY week_no DESC',
    [group.season_period_id],
  );
  assert.ok(round && weeks.length > 1);
  const cell = { enrollment_id: members[0].enrollment_id, record_id: null, version: null };
  const request = (heldOn: string, status: string) =>
    put({
      round_no: round.round_no,
      study_row: 'GENERAL',
      held_on: heldOn,
      cells: [{ ...cell, status }],
    });
  assert.equal(request(weeks[0].start_date, 'LATE').data.results[0].result, 'INVALID');
  assert.equal(
    queryAll(db, 'SELECT id FROM study_round WHERE group_id=? AND round_no=?', [
      group.id,
      round.round_no,
    ]).length,
    0,
  );
  // 앞 요청이 회차를 남기지 않아, 다른 날짜의 첫 입력이 진행일 변경으로 취급되지 않는다.
  assert.equal(request(weeks[1].start_date, 'PRESENT').data.results[0].result, 'CREATED');

  // 두 달에 걸친 주차에서는 'MM-32'가 문자열 비교로는 주차 안에 든다.
  const crossing = weeks.find((w) => w.start_date.slice(0, 7) !== w.end_date.slice(0, 7));
  const next = sheet().rounds.find((r) => r.study_round_id === null);
  assert.ok(crossing && next);
  assert.throws(
    () =>
      put({
        round_no: next.round_no,
        study_row: 'GENERAL',
        held_on: `${crossing.start_date.slice(0, 8)}32`,
        cells: [{ ...cell, status: 'PRESENT' }],
      }),
    (error) => error instanceof ApiError && error.code === 'INVALID_INPUT_VALUE',
  );
});

test('ATT-48/50 멘멘은 휴강 주차와 대응 주차가 없는 회차를 직접 입력할 수 없다', async () => {
  const { db, group, sheet, put } = await studyFixture('MENMEN');
  const before = sheet();
  const first = before.rounds[0];
  const last = before.rounds.at(-1);
  assert.ok(first.study_round_id !== null && first.week && last && last.study_round_id === null);
  const cells = [
    {
      enrollment_id: before.members[0].enrollment_id,
      status: 'PRESENT',
      record_id: null,
      version: null,
    },
  ];
  // 아직 진행하지 않은 주차 하나가 휴강이 되면 마지막 회차는 방학 안에 대응 주차가 없다.
  execute(
    db,
    `UPDATE season_week SET is_void=1 WHERE id=(SELECT id FROM season_week
      WHERE period_id=? AND is_void=0 ORDER BY week_no DESC LIMIT 1)`,
    [group.season_period_id],
  );
  const unassigned = sheet().rounds.at(-1);
  assert.deepEqual(
    [unassigned?.week, unassigned?.held_on, unassigned?.can_direct_edit],
    [null, null, false],
  );
  assert.throws(
    () => put({ round_no: last.round_no, study_row: 'MENMEN', cells }),
    (error) => error instanceof ApiError && error.code === 'INVALID_INPUT_VALUE',
  );

  // 이미 진행한 회차의 주차가 휴강이 되면 그 회차는 409다.
  execute(db, 'UPDATE season_week SET is_void=1 WHERE id=?', [first.week.week_id]);
  const voided = sheet().rounds[0];
  assert.deepEqual([voided.week?.week_id, voided.can_direct_edit], [first.week.week_id, false]);
  assert.throws(
    () => put({ round_no: 1, study_row: 'MENMEN', cells }),
    (error) => error instanceof ApiError && error.code === 'SEASON_WEEK_VOIDED',
  );
});

test('ATT-71 멘멘은 같은 주에 다른 회차가 있으면 409 MENMEN_WEEKLY_ROUND_EXCEEDED다', async (context) => {
  const { db, dispatch, group, sheet } = await studyFixture('MENMEN');
  const rounds = sheet().rounds;
  const open = rounds.find((r) => r.study_round_id === null);
  assert.ok(rounds[0].study_round_id !== null && open?.held_on);
  // 진행한 1회차의 진행일을 아직 제출하지 않은 회차의 주차로 옮겨 두 회차가 한 주에 겹치게 한다.
  execute(db, 'UPDATE study_round SET held_on=? WHERE id=?', [
    open.held_on,
    rounds[0].study_round_id,
  ]);
  context.mock.timers.enable({ apis: ['Date'], now: new Date(`${open.held_on}T12:00:00+09:00`) });
  assert.throws(
    () =>
      dispatch(
        db,
        'PUT',
        `/api/v1/admin/attendance/leader/groups/${group.id}/rounds/${open.round_no}/submission`,
        { data: { version: null, items: [] } },
      ),
    (error) => error instanceof ApiError && error.code === 'MENMEN_WEEKLY_ROUND_EXCEEDED',
  );
});

test('ATT-48 구성원은 기수 내림차순이고 반기 역할을 주며, 활동 주차는 스터디 시작 주차부터 휴강을 빼고 센다', async () => {
  const { db, group, dispatch } = await studyFixture('MENMEN');
  const sheet = () =>
    (
      dispatch(db, 'GET', `/api/v1/admin/attendance/study/groups/${group.id}/sheet`, undefined) as {
        data: {
          group: { activity_first_week: { week_id: number } };
          members: { term: number; name: string; season_role: string }[];
          rounds: { week: { week_id: number; activity_week_no: number | null } | null }[];
        };
      }
    ).data;
  const { members, rounds } = sheet();
  assert.ok(new Set(members.map((m) => m.term)).size > 1);
  assert.deepEqual(
    members.map((m) => m.term),
    members.map((m) => m.term).sort((a, b) => b - a),
  );
  assert.ok(members.every((m) => ['BASE', 'ADV', 'COMPLETED'].includes(m.season_role)));
  assert.deepEqual(
    rounds.slice(0, 3).map((r) => r.week?.activity_week_no),
    [1, 2, 3],
  );

  // 스터디 시작일을 둘째 주로 옮기면 그 주가 활동 1주차다.
  const weeks = queryAll<{ id: number; start_date: string }>(
    db,
    'SELECT id,start_date FROM season_week WHERE period_id=? ORDER BY week_no',
    [group.season_period_id],
  );
  execute(
    db,
    `UPDATE activity_season SET vacation_study_start_on=? WHERE id=
      (SELECT activity_season_id FROM activity_group WHERE id=?)`,
    [weeks[1].start_date, group.id],
  );
  const moved = sheet();
  assert.equal(moved.group.activity_first_week.week_id, weeks[1].id);
  const numberOf = (weekId: number) =>
    sheet().rounds.find((r) => r.week?.week_id === weekId)?.week?.activity_week_no;
  assert.equal(numberOf(weeks[1].id), 1);
  // 진행한 3회차의 주차가 휴강이 되면 그 주차는 번호가 없다.
  execute(db, 'UPDATE season_week SET is_void=1 WHERE id=?', [weeks[2].id]);
  assert.equal(numberOf(weeks[2].id), null);
});

test('ATT-48 승인된 회차의 빈 칸은 미제출 결석이고, 운영 기간이 끝나면 결석은 계획 회차에서 출석을 뺀 수다', async (context) => {
  // 승인된 제출은 개발용 시드에 있다.
  const { db, group, dispatch } = await studyFixture('MENMEN', `${seedSql}\n${devSeedSql}`);
  const sheet = () =>
    (
      dispatch(db, 'GET', `/api/v1/admin/attendance/study/groups/${group.id}/sheet`, undefined) as {
        data: {
          summary: { planned_sessions: number };
          members: { enrollment_id: number; present_count: number; absent_count: number }[];
          rounds: {
            display_status: string;
            cells: {
              enrollment_id: number;
              study_row: string;
              session_id: number;
              is_missing_submission: boolean;
              effective_status: string | null;
            }[];
          }[];
        };
      }
    ).data;
  context.mock.timers.enable({ apis: ['Date'], now: new Date('2026-08-20T12:00:00+09:00') });
  const round = sheet().rounds[0];
  assert.equal(round.display_status, 'CONFIRMED');
  const target = round.cells.find(
    (c) => c.study_row === 'MENMEN' && c.effective_status === 'PRESENT',
  );
  assert.ok(target);
  execute(db, 'DELETE FROM attendance_record WHERE session_id=? AND enrollment_id=?', [
    target.session_id,
    target.enrollment_id,
  ]);
  const cell = sheet().rounds[0].cells.find(
    (c) => c.study_row === 'MENMEN' && c.enrollment_id === target.enrollment_id,
  );
  assert.deepEqual([cell?.is_missing_submission, cell?.effective_status], [true, 'ABSENT_STUDY']);

  // 방학 스터디는 학기 스터디 시작일에 끝난다.
  context.mock.timers.setTime(new Date('2026-09-07T12:00:00+09:00').getTime());
  const ended = sheet();
  for (const member of ended.members)
    assert.equal(member.absent_count, ended.summary.planned_sessions - member.present_count);
});

test('ATT-44/71 제출 항목은 멘멘, 친바 순이고 제출 일시는 +09:00이다', async (context) => {
  const { db, group, dispatch, sheet } = await studyFixture('MENMEN');
  const open = sheet().rounds.find((r) => r.study_round_id === null);
  assert.ok(open?.held_on);
  context.mock.timers.enable({ apis: ['Date'], now: new Date(`${open.held_on}T12:00:00+09:00`) });
  const base = '/api/v1/admin/attendance';
  const created = dispatch(
    db,
    'PUT',
    `${base}/leader/groups/${group.id}/rounds/${open.round_no}/submission`,
    {
      data: {
        version: null,
        // 친바를 먼저 보내도 상세는 멘멘부터 준다.
        items: ['CHINBA', 'MENMEN'].flatMap((study_row) =>
          sheet().members.map(({ enrollment_id }) => ({
            enrollment_id,
            study_row,
            status: 'PRESENT',
          })),
        ),
      },
      photo: { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' },
      pdf: { type: 'application/pdf', size: 1, dataUrl: 'data:application/pdf;base64,AA==' },
    },
  ) as { data: { submission_id: number } };
  const detail = dispatch(
    db,
    'GET',
    `${base}/submissions/${created.data.submission_id}`,
    undefined,
  ) as {
    data: { submitted_at: string; items: { study_row: string; name: string }[] };
  };
  assert.equal(detail.data.submitted_at, `${open.held_on}T12:00:00+09:00`);
  const rows = detail.data.items.map((item) => item.study_row);
  assert.deepEqual(
    rows,
    [...rows].sort((a, b) => Number(a === 'CHINBA') - Number(b === 'CHINBA')),
  );
  const names = detail.data.items.filter((i) => i.study_row === 'MENMEN').map((i) => i.name);
  assert.deepEqual(
    names,
    [...names].sort((a, b) => a.localeCompare(b, 'ko')),
  );
});

test('ATT-71 제출 오류는 명세의 에러 코드로 구분하고, 숫자가 아닌 경로 값은 INVALID_PARAMETER_TYPE이다', async (context) => {
  const { db, group, dispatch, sheet } = await studyFixture('GENERAL');
  const { members, rounds } = sheet();
  const round = rounds.find((r) => r.study_round_id === null);
  const week = queryAll<{ start_date: string }>(
    db,
    'SELECT start_date FROM season_week WHERE period_id=? ORDER BY week_no LIMIT 1',
    [group.season_period_id],
  )[0];
  assert.ok(round && week);
  // 로그인한 계정을 이 그룹의 스터디장으로 둔다.
  setGroupLeader(
    db,
    group.id,
    queryAll<{ member_id: number }>(db, 'SELECT member_id FROM admin WHERE id=1')[0].member_id,
  );
  context.mock.timers.enable({
    apis: ['Date'],
    now: new Date(`${week.start_date}T12:00:00+09:00`),
  });
  const base = '/api/v1/admin/attendance';
  const uri = `${base}/leader/groups/${group.id}/rounds/${round.round_no}/submission`;
  const items = members.map(({ enrollment_id }) => ({
    enrollment_id,
    study_row: 'GENERAL',
    status: 'PRESENT',
  }));
  const data = { version: null, held_on: week.start_date, items };
  const photo = { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' };
  const submit = (body: unknown) => codeOf(() => dispatch(db, 'PUT', uri, body));
  assert.equal(submit({ photo }), '400 MISSING_PARAMETER');
  assert.equal(
    submit({ data: { held_on: data.held_on, items }, photo }),
    '400 INVALID_INPUT_VALUE',
  );
  assert.equal(submit({ data: { ...data, note: '메모' }, photo }), '400 INVALID_INPUT_VALUE');
  assert.equal(
    submit({ data: { ...data, items: [{ ...items[0], note: '메모' }, ...items.slice(1)] }, photo }),
    '400 INVALID_INPUT_VALUE',
  );
  assert.equal(
    submit({
      data: { ...data, items: [{ ...items[0], enrollment_id: -1 }, ...items.slice(1)] },
      photo,
    }),
    '400 SUBMISSION_ITEM_NOT_MEMBER',
  );
  assert.equal(submit({ data, photo: { ...photo, type: 'text/plain' } }), '400 INVALID_FILE_TYPE');
  assert.equal(
    submit({ data, photo: { ...photo, size: 5 * 1024 * 1024 + 1 } }),
    '400 FILE_SIZE_EXCEEDED',
  );
  assert.equal(submit({ data, photo }), 'ok');

  const get = (path: string) => codeOf(() => dispatch(db, 'GET', `${base}${path}`, undefined));
  for (const path of [
    '/study/groups/abc/sheet',
    '/study/groups/abc/rounds',
    `/leader/groups/${group.id}/rounds/abc/submission`,
    '/submissions/abc',
    '/submissions/1/evidences/abc/url',
  ])
    assert.equal(get(path), '400 INVALID_PARAMETER_TYPE', path);
});

test('ATT-50/71/46 정정 흐름: 거부된 진행일 변경은 남지 않고, 결석→출석은 새 사진이 필요하며, 승인은 제출한 진행일을 쓴다', async (context) => {
  const { db, group, dispatch, sheet, put } = await studyFixture('GENERAL');
  const { members, rounds } = sheet();
  const round = rounds.find((r) => r.study_round_id === null);
  const weeks = queryAll<{ start_date: string; end_date: string }>(
    db,
    'SELECT start_date,end_date FROM season_week WHERE period_id=? ORDER BY week_no',
    [group.season_period_id],
  );
  assert.ok(round && weeks.length > 1);
  // 다른 회차가 쓰지 않은 날짜를 고른다(같은 날 2회 규칙을 피한다).
  const freeDate = (week: { start_date: string }) => {
    for (let offset = 0; offset < 7; offset += 1) {
      const date = new Date(`${week.start_date}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + offset);
      const day = date.toISOString().slice(0, 10);
      if (
        !queryAll(db, 'SELECT 1 FROM study_round WHERE group_id=? AND held_on=?', [group.id, day])
          .length
      )
        return day;
    }
    throw new Error('빈 날짜가 없다');
  };
  const [firstDay, movedDay] = [freeDate(weeks[0]), freeDate(weeks[1])];
  setGroupLeader(
    db,
    group.id,
    queryAll<{ member_id: number }>(db, 'SELECT member_id FROM admin WHERE id=1')[0].member_id,
  );
  context.mock.timers.enable({
    apis: ['Date'],
    now: new Date(`${weeks[1].end_date}T12:00:00+09:00`),
  });
  const base = '/api/v1/admin/attendance';
  const uri = `${base}/leader/groups/${group.id}/rounds/${round.round_no}/submission`;
  const photo = { type: 'image/png', size: 1, dataUrl: 'data:image/png;base64,AA==' };
  const saved = () =>
    queryAll<{ id: number; version: number; status: string }>(
      db,
      'SELECT id,version,status FROM attendance_submission WHERE group_id=? AND round_no=?',
      [group.id, round.round_no],
    )[0];
  const submit = (heldOn: string, firstStatus: string, file?: typeof photo) =>
    dispatch(db, 'PUT', uri, {
      data: {
        version: saved()?.version ?? null,
        held_on: heldOn,
        items: members.map(({ enrollment_id }, index) => ({
          enrollment_id,
          study_row: 'GENERAL',
          status: index === 0 ? firstStatus : 'PRESENT',
        })),
      },
      ...(file ? { photo: file } : {}),
    });
  const approve = (reason?: string) =>
    dispatch(db, 'PATCH', `${base}/submissions/${saved().id}/approve`, {
      version: saved().version,
      overwrite: false,
      reason,
    });
  const heldOn = () =>
    queryAll<{ held_on: string }>(
      db,
      'SELECT held_on FROM study_round WHERE group_id=? AND round_no=?',
      [group.id, round.round_no],
    )[0].held_on;
  submit(firstDay, 'ABSENT_STUDY', photo);
  // 제출 주차가 끝난 뒤 낸 제출은 바뀌는 기록이 없어도 사유가 있어야 승인된다(ATT-46).
  assert.equal(
    codeOf(() => approve()),
    '400 INVALID_INPUT_VALUE',
  );
  assert.equal(saved().status, 'PENDING');
  approve('보강 일정 사전 연락 확인');
  assert.deepEqual(
    queryAll<{ reason: string | null }>(
      db,
      `SELECT DISTINCT h.reason FROM attendance_record_history h
       JOIN attendance_session s ON s.id=h.session_id JOIN study_round sr ON sr.id=s.study_round_id
       WHERE sr.group_id=? AND sr.round_no=?`,
      [group.id, round.round_no],
    ),
    [{ reason: '보강 일정 사전 연락 확인' }],
  );
  assert.equal(heldOn(), firstDay);

  // 진행일 변경과 결석→출석을 함께 보내면 요청 전체가 거부되고 진행일도 그대로다.
  const records = queryAll<{ enrollment_id: number; record_id: number; version: number }>(
    db,
    `SELECT r.enrollment_id,r.id AS record_id,r.version FROM attendance_record r
     JOIN attendance_session s ON s.id=r.session_id JOIN study_round sr ON sr.id=s.study_round_id
     WHERE sr.group_id=? AND sr.round_no=?`,
    [group.id, round.round_no],
  );
  assert.equal(
    codeOf(() =>
      put({
        round_no: round.round_no,
        study_row: 'GENERAL',
        held_on: movedDay,
        cells: records.map((record) => ({
          ...record,
          status: 'PRESENT',
          reason: '진행일을 잘못 적음',
        })),
      }),
    ),
    '400 INVALID_INPUT_VALUE',
  );
  assert.equal(heldOn(), firstDay);

  // 결석을 출석으로 바꾸는 정정 제출은 새 사진이 있어야 한다(ATT-71).
  assert.equal(
    codeOf(() => submit(firstDay, 'PRESENT')),
    '400 SUBMISSION_EVIDENCE_REQUIRED',
  );
  assert.equal(saved().status, 'CONFIRMED');

  // 진행일을 다른 주로 바꾼 정정 제출도 상세와 승인이 제출한 진행일을 쓴다(ATT-44, ATT-46).
  submit(movedDay, 'PRESENT', photo);
  const detail = dispatch(db, 'GET', `${base}/submissions/${saved().id}`, undefined) as {
    data: { held_on: string };
  };
  assert.equal(detail.data.held_on, movedDay);
  approve('사진으로 출석 확인');
  assert.equal(heldOn(), movedDay);
});

test('ATT-46/50 ATTENDANCE_STUDY_WRITE가 회수된 계정은 승인도 직접 정정도 403이고 기록이 그대로다', async () => {
  const { db, dispatch, group, sheet, round, week, enrollmentId, write } = await studyWriteSetup();
  const created = write([
    { enrollment_id: enrollmentId, status: 'PRESENT', record_id: null, version: null },
  ]).data.results[0].record;
  assert.ok(created);
  const pendingRound = sheet().data.rounds.find(
    (r) => r.study_round_id === null && r.round_no !== round.round_no,
  );
  assert.ok(pendingRound);
  execute(
    db,
    "INSERT INTO attendance_submission(group_id,week_id,round_no,status,submitted_at) VALUES (?,?,?,'PENDING',?)",
    [group.id, week.id, pendingRound.round_no, `${week.start_date}T12:00:00+09:00`],
  );
  const submission = queryAll<{ id: number; version: number }>(
    db,
    'SELECT id, version FROM attendance_submission WHERE group_id=? AND round_no=?',
    [group.id, pendingRound.round_no],
  )[0];
  execute(
    db,
    `INSERT INTO admin_permission_override(admin_id,permission,effect,granted_by,created_at)
     VALUES (1,'ATTENDANCE_STUDY_WRITE','REVOKE',1,CURRENT_TIMESTAMP)
     ON CONFLICT(admin_id,permission) DO UPDATE SET effect='REVOKE'`,
  );
  const snapshot = () => [
    queryAll(db, 'SELECT * FROM attendance_record ORDER BY id'),
    queryAll(db, 'SELECT * FROM attendance_submission ORDER BY id'),
  ];
  const before = snapshot();
  const isDenied = (error: unknown) =>
    error instanceof ApiError && error.status === 403 && error.code === 'ACCESS_DENIED';

  assert.throws(
    () =>
      dispatch(db, 'PATCH', `/api/v1/admin/attendance/submissions/${submission.id}/approve`, {
        version: submission.version,
      }),
    isDenied,
  );
  assert.throws(
    () =>
      write([
        {
          enrollment_id: enrollmentId,
          status: 'ABSENT_STUDY',
          record_id: created.record_id,
          version: created.version,
          reason: '권한 없이 보낸 정정',
        },
      ]),
    isDenied,
  );
  assert.deepEqual(snapshot(), before);
});
