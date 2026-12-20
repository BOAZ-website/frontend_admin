import type { Database } from 'sql.js';

import {
  isStudyPeriodEnded,
  studyMinSessionsOf,
  studyResultOf,
} from '@/entities/score-rule/model/studyScore';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { isFullAccessAccount } from '../fullAccessAccount';
import { ApiError, type MockRoute } from '../router';
import { syncStudyStorage } from '../studyStorage';
import { readBody } from '../validate';
import { requireAny } from './adminAccountRoutes';

const BASE = '/api/v1/admin/attendance';
const allowedStatuses = ['PRESENT', 'ABSENT_STUDY'] as const;
const ok = <T>(data: T) => ({ status: 200, data });
const invalid = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);

type StudyRow = 'GENERAL' | 'MENMEN' | 'CHINBA';
type StudyStatus = (typeof allowedStatuses)[number];
interface StudyGroup extends Record<string, unknown> {
  id: number;
  activity_season_id: number;
  season_period_id: number;
  name: string;
  track: string | null;
  study_kind: 'GENERAL' | 'MENMEN';
  period_type: 'VACATION' | 'SEMESTER';
  planned_sessions: number;
  season_status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  semester_study_start_on: string | null;
  period_end_date: string;
}
interface Week extends Record<string, unknown> {
  week_id: number;
  week_no: number;
  start_date: string;
  end_date: string;
  is_void: number;
}
interface RecordRow extends Record<string, unknown> {
  record_id: number;
  status: StudyStatus;
  source: 'DIRECT' | 'SUBMISSION';
  version: number;
}
interface Submission extends Record<string, unknown> {
  submission_id: number;
  status: 'PENDING' | 'CONFIRMED';
  version: number;
  submitted_at: string;
}
/** 정정 사유: 공백·특수문자·이모지를 뺀 글자 5자 이상, 전체 200자 이하(ATT-50). */
const isValidReason = (value: unknown): value is string =>
  typeof value === 'string' &&
  (value.trim().match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 5 &&
  [...value.trim()].length <= 200;
const studyRows = (group: StudyGroup): StudyRow[] =>
  group.study_kind === 'MENMEN' ? ['MENMEN', 'CHINBA'] : ['GENERAL'];

function groupOf(db: Database, groupId: unknown): StudyGroup {
  syncStudyStorage(db);
  const group = queryAll<StudyGroup>(
    db,
    `
    SELECT g.id, g.activity_season_id, g.season_period_id, g.name, g.track, g.study_kind,
           g.planned_sessions, p.period_type, s.status AS season_status,
           s.semester_study_start_on, p.end_date AS period_end_date
    FROM activity_group g JOIN activity_season s ON s.id = g.activity_season_id
    JOIN season_period p ON p.id = g.season_period_id
    WHERE g.id = ? AND g.group_type = 'STUDY' AND g.deleted_at IS NULL
  `,
    [Number(groupId)],
  )[0];
  if (!group) throw new ApiError(404, 'GROUP_NOT_FOUND', '스터디 그룹을 찾을 수 없습니다.');
  return group;
}

function membersOf(db: Database, group: StudyGroup) {
  return queryAll<{
    enrollment_id: number;
    member_id: number;
    name: string;
    name_suffix: string | null;
    term: number;
  }>(
    db,
    `
    SELECT e.id AS enrollment_id, u.rowid AS member_id, u.name, u.name_suffix, u.term
    FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id
    JOIN users u ON u.id = e.member_id
    WHERE gm.group_id = ? AND e.deleted_at IS NULL AND u.deleted_at IS NULL
    ORDER BY u.term, u.name, e.id
  `,
    [group.id],
  ).map((member) => ({ ...member, study_rows: studyRows(group) }));
}

function weeksOf(db: Database, group: StudyGroup): Week[] {
  return queryAll<Week>(
    db,
    `
    SELECT id AS week_id, week_no, start_date, end_date, is_void
    FROM season_week WHERE activity_season_id = ?
      AND (period_id = ? OR (? = 'VACATION' AND start_date < (
        SELECT semester_study_start_on FROM activity_season WHERE id = ?
      )))
    ORDER BY week_no
  `,
    [group.activity_season_id, group.season_period_id, group.period_type, group.activity_season_id],
  );
}

function enforceSameDayLimit(db: Database, groupId: number, roundNo: number, heldOn: string) {
  const dates = queryAll<{ held_on: string; count: number }>(
    db,
    `
    SELECT held_on, COUNT(*) AS count FROM (
      SELECT round_no, held_on FROM study_round WHERE group_id=?
      UNION
      SELECT s.round_no, i.held_on
      FROM attendance_submission s JOIN submission_item i ON i.submission_id=s.id
      WHERE s.group_id=? AND s.status='PENDING' AND i.held_on IS NOT NULL
    )
    WHERE round_no<>? GROUP BY held_on
  `,
    [groupId, groupId, roundNo],
  );
  const onDate = dates.find((d) => d.held_on === heldOn)?.count ?? 0;
  if (onDate >= 2 || (onDate === 1 && dates.some((d) => d.held_on !== heldOn && d.count >= 2))) {
    throw new ApiError(
      409,
      'STUDY_WEEKLY_ROUND_LIMIT_EXCEEDED',
      '같은 날 두 회차를 진행할 수 있는 날짜는 스터디 기간에 한 번입니다.',
    );
  }
}

function recordOf(db: Database, sessionId: number, enrollmentId: number): RecordRow | null {
  return (
    queryAll<RecordRow>(
      db,
      `
    SELECT id AS record_id, status, source, version FROM attendance_record
    WHERE session_id = ? AND enrollment_id = ?
  `,
      [sessionId, enrollmentId],
    )[0] ?? null
  );
}

function submissionOf(db: Database, groupId: number, roundNo: number): Submission | null {
  return (
    queryAll<Submission>(
      db,
      `
    SELECT id AS submission_id, status, version, submitted_at FROM attendance_submission
    WHERE group_id = ? AND round_no = ?
  `,
      [groupId, roundNo],
    )[0] ?? null
  );
}

function roundsOf(db: Database, group: StudyGroup) {
  const members = membersOf(db, group);
  const weeks = weeksOf(db, group);
  const today = todayKst();
  const configuredDay = group.track
    ? queryAll<{ day_of_week: string }>(
        db,
        'SELECT day_of_week FROM season_base_weekday WHERE activity_season_id=? AND track=?',
        [group.activity_season_id, group.track],
      )[0]?.day_of_week
    : undefined;
  const targetDay = [
    'SUNDAY',
    'MONDAY',
    'TUESDAY',
    'WEDNESDAY',
    'THURSDAY',
    'FRIDAY',
    'SATURDAY',
  ].indexOf(configuredDay ?? '');
  const heldOnFor = (week: Week | undefined) => {
    if (!week) return null;
    const date = new Date(`${week.start_date}T00:00:00Z`);
    if (targetDay >= 0)
      date.setUTCDate(date.getUTCDate() + ((targetDay - date.getUTCDay() + 7) % 7));
    return date.toISOString().slice(0, 10);
  };
  return Array.from({ length: group.planned_sessions }, (_, index) => {
    const round_no = index + 1;
    const stored = queryAll<{ id: number; held_on: string }>(
      db,
      'SELECT id, held_on FROM study_round WHERE group_id = ? AND round_no = ?',
      [group.id, round_no],
    )[0];
    const submission = submissionOf(db, group.id, round_no);
    const pendingDate = submission
      ? queryAll<{ held_on: string | null }>(
          db,
          'SELECT held_on FROM submission_item WHERE submission_id = ? LIMIT 1',
          [submission.submission_id],
        )[0]?.held_on
      : null;
    const mappedWeek =
      group.study_kind === 'MENMEN' ? weeks.filter((w) => !w.is_void)[index] : undefined;
    const held_on = stored?.held_on ?? pendingDate ?? heldOnFor(mappedWeek);
    const week =
      mappedWeek ??
      (held_on ? weeks.find((w) => w.start_date <= held_on && held_on <= w.end_date) : undefined);
    const sessions = stored
      ? queryAll<{ id: number; study_row: StudyRow }>(
          db,
          'SELECT id, study_row FROM attendance_session WHERE study_round_id = ?',
          [stored.id],
        )
      : [];
    const is_closed = !!week && week.end_date < today;
    const cells = members.flatMap((member) =>
      member.study_rows.map((study_row) => {
        const session_id = sessions.find((s) => s.study_row === study_row)?.id ?? null;
        const record = session_id === null ? null : recordOf(db, session_id, member.enrollment_id);
        const is_missing_submission = !record && !submission && is_closed;
        return {
          enrollment_id: member.enrollment_id,
          study_row,
          session_id,
          record,
          reason: record
            ? (queryAll<{ reason: string | null }>(
                db,
                'SELECT reason FROM attendance_record_history WHERE record_id = ? ORDER BY id DESC LIMIT 1',
                [record.record_id],
              )[0]?.reason ?? null)
            : null,
          effective_status:
            record?.status ?? (is_missing_submission ? ('ABSENT_STUDY' as const) : null),
          is_missing_submission,
        };
      }),
    );
    const required = cells.filter((cell) => cell.study_row !== 'CHINBA');
    const direct =
      required.length > 0 && required.every((cell) => cell.record?.source === 'DIRECT');
    const confirmed = submission?.status === 'CONFIRMED' || direct;
    return {
      round_no,
      study_round_id: stored?.id ?? null,
      held_on,
      week: week
        ? {
            week_id: week.week_id,
            week_no: week.week_no,
            activity_week_no: weeks.indexOf(week) + 1,
          }
        : null,
      is_closed,
      can_direct_edit: group.season_status === 'ACTIVE',
      display_status:
        submission?.status ??
        (direct
          ? 'DIRECT_COMPLETED'
          : cells.some((cell) => cell.record?.source === 'DIRECT')
            ? 'DIRECT_PARTIAL'
            : is_closed
              ? 'NOT_SUBMITTED'
              : 'PLANNED'),
      submission: {
        submission_id: submission?.submission_id ?? null,
        status: submission?.status ?? null,
        version: submission?.version ?? null,
      },
      cells,
      confirmed,
    };
  });
}

function directWrite(db: Database, input: Record<string, unknown>) {
  const actor = requireAny(db, 'ATTENDANCE_STUDY_WRITE');
  const group = groupOf(db, input.group_id);
  if (group.season_status !== 'ACTIVE')
    throw new ApiError(409, 'SEASON_NOT_ACTIVE', '진행 중인 반기만 수정할 수 있습니다.');
  const roundNo = Number(input.round_no);
  if (!Number.isInteger(roundNo) || roundNo < 1 || roundNo > group.planned_sessions)
    throw invalid('회차 번호가 범위를 벗어났습니다.');
  const studyRow = studyRows(group).find((row) => row === input.study_row);
  if (!studyRow || !Array.isArray(input.cells) || input.cells.length === 0)
    throw invalid('출결 행과 셀이 필요합니다.');
  const members = new Set(membersOf(db, group).map((m) => m.enrollment_id));
  const existing = roundsOf(db, group)[roundNo - 1];
  const heldOn =
    group.study_kind === 'MENMEN' ? existing.held_on : (input.held_on ?? existing.held_on);
  if (
    typeof heldOn !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(heldOn) ||
    !weeksOf(db, group).some((w) => w.start_date <= heldOn && heldOn <= w.end_date)
  )
    throw invalid('스터디 기간 내 진행일이 필요합니다.');
  if (group.study_kind === 'GENERAL') enforceSameDayLimit(db, group.id, roundNo, heldOn);
  const changingDate = existing.study_round_id !== null && heldOn !== existing.held_on;
  if (changingDate) {
    const patches = new Map(
      input.cells.map((value) => {
        const cell = readBody(value);
        return [Number(cell.enrollment_id), cell] as const;
      }),
    );
    for (const recorded of existing.cells.filter((cell) => cell.record)) {
      const patch = patches.get(recorded.enrollment_id);
      if (
        !patch ||
        !isValidReason(patch.reason) ||
        (patch.status !== null && !allowedStatuses.some((status) => status === patch.status))
      )
        throw invalid('진행일을 정정할 때 모든 기존 기록에 사유를 입력해야 합니다.');
      if (patch.version !== recorded.record?.version)
        throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '출결 기록 버전이 일치하지 않습니다.');
    }
    execute(db, 'UPDATE study_round SET held_on=? WHERE id=?', [heldOn, existing.study_round_id]);
  }
  execute(
    db,
    'INSERT INTO study_round (group_id, round_no, held_on) VALUES (?, ?, ?) ON CONFLICT(group_id, round_no) DO NOTHING',
    [group.id, roundNo, heldOn],
  );
  const roundId = queryAll<{ id: number }>(
    db,
    'SELECT id FROM study_round WHERE group_id = ? AND round_no = ?',
    [group.id, roundNo],
  )[0].id;
  execute(
    db,
    `INSERT INTO attendance_session(activity_season_id, activity_type, study_round_id, study_row)
    VALUES (?,'STUDY',?,?) ON CONFLICT DO NOTHING`,
    [group.activity_season_id, roundId, studyRow],
  );
  const sessionId = queryAll<{ id: number }>(
    db,
    'SELECT id FROM attendance_session WHERE study_round_id = ? AND study_row = ?',
    [roundId, studyRow],
  )[0].id;
  const results = input.cells.map((value) => {
    const cell = readBody(value);
    const enrollmentId = Number(cell.enrollment_id);
    const before = recordOf(db, sessionId, enrollmentId);
    const result = (outcome: string, error_code: string | null, record = before) => ({
      enrollment_id: enrollmentId,
      result: outcome,
      error_code,
      record,
    });
    if (
      !members.has(enrollmentId) ||
      (cell.status !== null && !allowedStatuses.some((status) => status === cell.status))
    )
      return result('INVALID', 'INVALID_INPUT_VALUE');
    if (cell.version !== (before?.version ?? null))
      return result('CONFLICT', 'OPTIMISTIC_LOCK_CONFLICT');
    if ((before?.status ?? null) === cell.status && (!changingDate || !before))
      return result('UNCHANGED', null);
    const reason = typeof cell.reason === 'string' ? cell.reason.trim() : '';
    if (before && !isValidReason(reason)) return result('INVALID', 'INVALID_INPUT_VALUE');
    if (cell.status === null)
      execute(db, 'DELETE FROM attendance_record WHERE id = ?', [before?.record_id ?? null]);
    else if (before)
      execute(
        db,
        "UPDATE attendance_record SET status = ?,source = 'DIRECT',recorded_by=?,version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [String(cell.status), actor.id, before.record_id],
      );
    else
      execute(
        db,
        "INSERT INTO attendance_record(session_id,enrollment_id,status,source,recorded_by,updated_at) VALUES (?,?,?,'DIRECT',?,CURRENT_TIMESTAMP)",
        [sessionId, enrollmentId, String(cell.status), actor.id],
      );
    const after = recordOf(db, sessionId, enrollmentId);
    execute(
      db,
      `INSERT INTO attendance_record_history(record_id,session_id,enrollment_id,action,before_json,after_json,reason,actor_admin_id)
      VALUES (?,?,?,?,?,?,?,?)`,
      [
        before?.record_id ?? after?.record_id ?? null,
        sessionId,
        enrollmentId,
        !after ? 'DELETE' : before ? 'UPDATE' : 'CREATE',
        before ? JSON.stringify({ ...before, held_on: existing.held_on }) : null,
        after ? JSON.stringify({ ...after, held_on: heldOn }) : null,
        before ? reason || null : null,
        actor.id,
      ],
    );
    return result(!after ? 'DELETED' : before ? 'UPDATED' : 'CREATED', null, after);
  });
  const updated = roundsOf(db, group)[roundNo - 1];
  return ok({
    study_round: { study_round_id: roundId, round_no: roundNo, held_on: heldOn },
    session: { session_id: sessionId, study_row: studyRow },
    is_direct_completed: updated.display_status === 'DIRECT_COMPLETED',
    required_count: updated.cells.filter((cell) => cell.study_row !== 'CHINBA').length,
    recorded_count: updated.cells.filter((cell) => cell.study_row !== 'CHINBA' && cell.record)
      .length,
    results,
  });
}

export const studyAttendanceRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: `${BASE}/study/groups/:groupId/rounds`,
    summary: 'ATT-49 스터디 회차 목록',
    handler: ({ db, params }) => {
      requireAny(db, 'ATTENDANCE_STUDY_READ', 'ATTENDANCE_STUDY_WRITE');
      const group = groupOf(db, params.groupId);
      const rounds = roundsOf(db, group);
      return ok({
        group_id: group.id,
        study_kind: group.study_kind,
        period_type: group.period_type,
        summary: {
          planned_sessions: group.planned_sessions,
          confirmed_round_count: rounds.filter((r) => r.confirmed).length,
        },
        rounds: rounds.map(
          ({ round_no, study_round_id, held_on, week, is_closed, display_status, submission }) => ({
            round_no,
            study_round_id,
            held_on,
            week,
            is_closed,
            display_status,
            submission,
          }),
        ),
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/study/groups/:groupId/sheet`,
    summary: 'ATT-48 스터디 출결표',
    handler: ({ db, params }) => {
      requireAny(db, 'ATTENDANCE_STUDY_READ', 'ATTENDANCE_STUDY_WRITE');
      const group = groupOf(db, params.groupId);
      const rounds = roundsOf(db, group);
      const confirmed_round_count = rounds.filter((r) => r.confirmed).length;
      const first = weeksOf(db, group)[0];
      const members = membersOf(db, group).map((member) => {
        const cells = rounds.flatMap((r) =>
          r.cells
            .filter((c) => c.enrollment_id === member.enrollment_id && c.study_row !== 'CHINBA')
            .map((c) => ({ ...c, confirmed: r.confirmed })),
        );
        const present_count = cells.filter(
          (c) => c.confirmed && c.effective_status === 'PRESENT',
        ).length;
        const missing_submission_count = cells.filter((c) => c.is_missing_submission).length;
        const absent_count = cells.filter(
          (c) => (c.confirmed || c.is_missing_submission) && c.effective_status === 'ABSENT_STUDY',
        ).length;
        return {
          ...member,
          present_count,
          absent_count,
          missing_submission_count,
          attendance_rate: (100 * present_count) / group.planned_sessions,
          study_result: studyResultOf({
            presentCount: present_count,
            plannedSessions: group.planned_sessions,
            roundCount: confirmed_round_count + missing_submission_count,
            heldCount: confirmed_round_count,
            // 반기 종료가 아니라 스터디 운영 기간 종료로 최종 판정한다(ATT-72).
            isFinal:
              group.season_status === 'ARCHIVED' ||
              isStudyPeriodEnded(
                group.period_type,
                group.semester_study_start_on,
                group.period_end_date,
                todayKst(),
              ),
            minSessions: studyMinSessionsOf(group.period_type),
          }),
        };
      });
      return ok({
        group: {
          group_id: group.id,
          name: group.name,
          track: group.track,
          study_kind: group.study_kind,
          period_type: group.period_type,
          season_status: group.season_status,
          activity_first_week: first ? { week_id: first.week_id, week_no: first.week_no } : null,
        },
        allowed_statuses: allowedStatuses,
        summary: {
          planned_sessions: group.planned_sessions,
          evaluation_count: group.planned_sessions,
          confirmed_round_count,
        },
        members,
        rounds: rounds.map(
          ({
            round_no,
            study_round_id,
            held_on,
            week,
            is_closed,
            display_status,
            submission,
            cells,
            can_direct_edit,
          }) => ({
            round_no,
            study_round_id,
            held_on,
            week,
            is_closed,
            display_status,
            submission,
            cells,
            can_direct_edit,
          }),
        ),
        pending_submissions: queryAll<{
          submission_id: number;
          round_no: number;
          version: number;
          submitted_at: string;
          submitted_by_snapshot: string;
        }>(
          db,
          `SELECT s.id AS submission_id, s.round_no, s.version, s.submitted_at, s.submitted_by_snapshot
            FROM attendance_submission s
            WHERE s.group_id = ? AND s.status = 'PENDING' ORDER BY s.submitted_at, s.id`,
          [group.id],
        ).map(({ submitted_by_snapshot, ...pending }) => ({
          ...pending,
          submitted_by: submissionActor(submitted_by_snapshot),
        })),
      });
    },
  },
  {
    method: 'PUT',
    pattern: `${BASE}/study/records`,
    audit: {
      action: 'ATTENDANCE_EDIT',
      targetType: 'TEAM',
      targets: (request) => [String(readBody(request.body).group_id)],
      detail: () => ({ group: 'STUDY' }),
    },
    summary: 'ATT-50 스터디 출결 직접 입력',
    handler: ({ db, body }) => directWrite(db, readBody(body)),
  },
];

function leaderContext(db: Database, groupId: string, round: string, write: boolean) {
  const actor = requireAny(
    db,
    write ? 'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_WRITE' : 'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ',
  );
  const group = groupOf(db, groupId);
  if (
    !isFullAccessAccount(actor) &&
    !queryAll(
      db,
      `SELECT 1 FROM admin_group_leader a JOIN study_legacy_group lg ON lg.legacy_team_id = a.group_id WHERE lg.group_id = ? AND a.admin_id = ?`,
      [group.id, actor.id],
    ).length
  ) {
    throw new ApiError(403, 'ACCESS_DENIED', '담당 그룹만 확인할 수 있습니다.');
  }
  // 운영 기간이 끝나면 조회는 되고 제출은 권한 조건으로 막는다(ATT-70 PERIOD_ENDED, ATT-71 403).
  const periodEnded = isStudyPeriodEnded(
    group.period_type,
    group.semester_study_start_on,
    group.period_end_date,
    todayKst(),
  );
  if (write && periodEnded)
    throw new ApiError(403, 'ACCESS_DENIED', '운영 기간이 끝난 스터디는 제출할 수 없습니다.');
  const roundNo = Number(round);
  if (!Number.isSafeInteger(roundNo) || roundNo < 1 || roundNo > group.planned_sessions)
    throw invalid('회차 번호가 범위를 벗어났습니다.');
  const rounds = roundsOf(db, group);
  return { actor, group, roundNo, current: rounds[roundNo - 1], rounds, periodEnded };
}

function evidenceOf(db: Database, submissionId: number | null) {
  const evidence = submissionId
    ? queryAll<{
        evidence_id: number;
        evidence_type: 'PHOTO' | 'PDF';
        content_type: string;
        file_size: number;
        url: string;
      }>(
        db,
        `SELECT id AS evidence_id,evidence_type,content_type,file_size,s3_key AS url
    FROM submission_evidence WHERE submission_id = ? AND replaced_at IS NULL`,
        [submissionId],
      )
    : [];
  const of = (type: 'PHOTO' | 'PDF') => {
    const item = evidence.find((e) => e.evidence_type === type);
    if (!item) return null;
    return {
      evidence_id: item.evidence_id,
      content_type: item.content_type,
      file_size: item.file_size,
      url: item.url,
      url_expires_at: new Date(Date.now() + 300_000).toISOString(),
    };
  };
  return { photo: of('PHOTO'), pdf: of('PDF') };
}

const LEADER_ROUND_PATH = `${BASE}/leader/groups/:groupId/rounds/:roundNo/submission`;
studyAttendanceRoutes.push(
  {
    method: 'GET',
    pattern: LEADER_ROUND_PATH,
    summary: 'ATT-70 HOST 스터디 회차 제출 조회',
    handler: ({ db, params }) => {
      const { group, roundNo, current, rounds, periodEnded } = leaderContext(
        db,
        params.groupId,
        params.roundNo,
        false,
      );
      const today = todayKst();
      const weeks = weeksOf(db, group);
      const week = current.week
        ? weeks.find((w) => w.week_id === current.week?.week_id)
        : group.study_kind === 'GENERAL'
          ? weeks.find((w) => w.start_date <= today && today <= w.end_date)
          : undefined;
      const submission = submissionOf(db, group.id, roundNo);
      const blocked_reason =
        group.season_status !== 'ACTIVE'
          ? 'SEASON_NOT_ACTIVE'
          : periodEnded
            ? 'PERIOD_ENDED'
            : submission?.status === 'CONFIRMED'
              ? 'SUBMISSION_ALREADY_CONFIRMED'
              : group.study_kind === 'MENMEN' && week?.is_void
                ? 'SEASON_WEEK_VOIDED'
                : week && week.start_date > today
                  ? 'WEEK_NOT_STARTED'
                  : null;
      return ok({
        group: {
          group_id: group.id,
          name: group.name,
          study_kind: group.study_kind,
          planned_sessions: group.planned_sessions,
        },
        round_no: roundNo,
        suggested_round_no:
          rounds.find((r) => !r.confirmed && !r.submission.submission_id)?.round_no ?? roundNo,
        week: week
          ? {
              ...week,
              is_void: !!week.is_void,
              activity_week_no: weeks.indexOf(week) + 1,
              period_week_no: weeks.indexOf(week) + 1,
            }
          : null,
        suggested_held_on:
          current.held_on ?? (week && group.study_kind === 'GENERAL' ? today : null),
        display_status: current.display_status,
        is_closed: current.is_closed,
        can_submit: blocked_reason === null && (group.study_kind !== 'MENMEN' || !!week),
        blocked_reason,
        allowed_statuses: allowedStatuses,
        pdf_required: group.study_kind === 'MENMEN' && roundNo < group.planned_sessions,
        submission: {
          ...current.submission,
          submitted_at: submission?.submitted_at ?? null,
          is_late:
            week && submission
              ? new Date(new Date(submission.submitted_at).getTime() + 9 * 3600000)
                  .toISOString()
                  .slice(0, 10) > week.end_date
              : null,
        },
        members: membersOf(db, group).map((member) => ({
          ...member,
          present_count: rounds.filter(
            (r) =>
              r.confirmed &&
              r.cells.some(
                (c) =>
                  c.enrollment_id === member.enrollment_id &&
                  c.study_row !== 'CHINBA' &&
                  c.effective_status === 'PRESENT',
              ),
          ).length,
          items: submission
            ? queryAll(
                db,
                `SELECT study_row,status FROM submission_item WHERE submission_id=? AND enrollment_id=?`,
                [submission.submission_id, member.enrollment_id],
              )
            : [],
        })),
        evidences: evidenceOf(db, submission?.submission_id ?? null),
      });
    },
  },
  {
    method: 'PUT',
    pattern: LEADER_ROUND_PATH,
    audit: {
      action: 'ATTENDANCE_SUBMIT',
      targetType: 'TEAM',
      targets: (request) => [request.params.groupId],
      detail: () => ({ group: 'STUDY' }),
    },
    summary: 'ATT-71 HOST 스터디 회차 제출',
    handler: ({ db, params, body }) => {
      const { actor, group, roundNo, current } = leaderContext(
        db,
        params.groupId,
        params.roundNo,
        true,
      );
      const input = readBody(body);
      const data = readBody(input.data);
      const before = submissionOf(db, group.id, roundNo);
      if (group.season_status !== 'ACTIVE')
        throw new ApiError(409, 'SEASON_NOT_ACTIVE', '진행 중인 반기만 제출할 수 있습니다.');
      if (before?.status === 'CONFIRMED')
        throw new ApiError(409, 'SUBMISSION_ALREADY_CONFIRMED', '이미 승인된 제출입니다.');
      if (data.version !== (before?.version ?? null))
        throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '제출 버전이 일치하지 않습니다.');
      if (group.study_kind === 'MENMEN' && data.held_on !== undefined)
        throw invalid('멘멘 진행일은 서버에서 정합니다.');
      const heldOn = group.study_kind === 'MENMEN' ? current.held_on : data.held_on;
      const weeks = weeksOf(db, group);
      const week =
        typeof heldOn === 'string'
          ? weeks.find((w) => w.start_date <= heldOn && heldOn <= w.end_date)
          : undefined;
      if (!week || typeof heldOn !== 'string') throw invalid('스터디 기간 내 진행일이 필요합니다.');
      if (group.study_kind === 'GENERAL') enforceSameDayLimit(db, group.id, roundNo, heldOn);
      if (week.start_date > todayKst())
        throw new ApiError(409, 'WEEK_NOT_STARTED', '아직 시작하지 않은 주차입니다.');
      if (group.study_kind === 'MENMEN' && week.is_void)
        throw new ApiError(409, 'SEASON_WEEK_VOIDED', '공통 휴강 주차입니다.');
      const members = new Set(membersOf(db, group).map((m) => m.enrollment_id));
      const rows = studyRows(group);
      if (!Array.isArray(data.items) || data.items.length !== members.size * rows.length)
        throw invalid('전원 출결을 입력해야 합니다.');
      const keys = new Set<string>();
      const items = data.items.map((value) => {
        const item = readBody(value);
        const enrollment = Number(item.enrollment_id);
        const row = rows.find((r) => r === item.study_row);
        const status = allowedStatuses.find((s) => s === item.status);
        const key = `${enrollment}:${row}`;
        if (!members.has(enrollment) || !row || !status || keys.has(key))
          throw invalid('구성원 출결 항목이 올바르지 않습니다.');
        keys.add(key);
        return { enrollment, row, status };
      });
      const oldEvidence = evidenceOf(db, before?.submission_id ?? null);
      const photo = input.photo === undefined ? null : readBody(input.photo);
      const pdf = input.pdf === undefined ? null : readBody(input.pdf);
      if (!photo && !oldEvidence.photo)
        throw new ApiError(400, 'SUBMISSION_EVIDENCE_REQUIRED', '사진을 첨부해 주세요.');
      if (
        group.study_kind === 'MENMEN' &&
        roundNo < group.planned_sessions &&
        !pdf &&
        !oldEvidence.pdf
      )
        throw new ApiError(400, 'SUBMISSION_EVIDENCE_REQUIRED', 'PDF를 첨부해 주세요.');
      const files = [
        ['PHOTO', photo],
        ['PDF', pdf],
      ] as const;
      let bytes = 0;
      for (const [kind, file] of files) {
        if (!file) continue;
        const types =
          kind === 'PHOTO' ? ['image/jpeg', 'image/png', 'image/webp'] : ['application/pdf'];
        if (
          typeof file.type !== 'string' ||
          !types.includes(file.type) ||
          typeof file.size !== 'number' ||
          file.size < 0 ||
          file.size > 5 * 1024 * 1024 ||
          typeof file.dataUrl !== 'string'
        )
          throw invalid('증빙 파일 형식이나 크기가 올바르지 않습니다.');
        bytes += file.size;
      }
      if (bytes > 6 * 1024 * 1024) throw invalid('요청 파일 합계는 6MB 이하여야 합니다.');
      const now = new Date().toISOString();
      if (before)
        execute(
          db,
          'UPDATE attendance_submission SET week_id=?,submitted_by=?,submitted_at=?,version=version+1 WHERE id=?',
          [week.week_id, actor.id, now, before.submission_id],
        );
      else
        execute(
          db,
          `INSERT INTO attendance_submission(group_id,week_id,round_no,status,submitted_by,submitted_at) VALUES (?,?,?,'PENDING',?,?)`,
          [group.id, week.week_id, roundNo, actor.id, now],
        );
      const saved = submissionOf(db, group.id, roundNo)!;
      execute(db, 'DELETE FROM submission_item WHERE submission_id=?', [saved.submission_id]);
      for (const item of items)
        execute(
          db,
          `INSERT INTO submission_item(submission_id,slot_key,round_no,held_on,study_row,enrollment_id,status) VALUES (?,?,?,?,?,?,?)`,
          [
            saved.submission_id,
            `R${roundNo}:${item.row}`,
            roundNo,
            group.study_kind === 'GENERAL' ? heldOn : null,
            item.row,
            item.enrollment,
            item.status,
          ],
        );
      for (const [kind, file] of files) {
        if (!file) continue;
        execute(
          db,
          'UPDATE submission_evidence SET replaced_at=? WHERE submission_id=? AND evidence_type=? AND replaced_at IS NULL',
          [now, saved.submission_id, kind],
        );
        execute(
          db,
          'INSERT INTO submission_evidence(submission_id,evidence_type,s3_key,content_type,file_size) VALUES (?,?,?,?,?)',
          [saved.submission_id, kind, String(file.dataUrl), String(file.type), Number(file.size)],
        );
      }
      return ok({
        ...saved,
        round_no: roundNo,
        held_on: heldOn,
        week: {
          week_id: week.week_id,
          week_no: week.week_no,
          activity_week_no: weeks.indexOf(week) + 1,
        },
        item_count: items.length,
        evidences: evidenceOf(db, saved.submission_id),
      });
    },
  },
);

function reviewContext(db: Database, submissionId: string, write: boolean) {
  const actor = requireAny(db, write ? 'ATTENDANCE_STUDY_WRITE' : 'ATTENDANCE_STUDY_READ');
  syncStudyStorage(db);
  const saved = queryAll<{
    id: number;
    group_id: number;
    round_no: number;
    week_id: number;
    status: 'PENDING' | 'CONFIRMED';
    version: number;
    submitted_at: string;
    submitted_by: number | null;
    submitted_by_snapshot: string;
    reviewed_by: number | null;
    reviewed_by_snapshot: string | null;
    reviewed_at: string | null;
  }>(db, 'SELECT * FROM attendance_submission WHERE id=? AND round_no IS NOT NULL', [
    Number(submissionId),
  ])[0];
  if (!saved) throw new ApiError(404, 'SUBMISSION_NOT_FOUND', '제출을 찾을 수 없습니다.');
  const group = groupOf(db, saved.group_id);
  const round = roundsOf(db, group)[saved.round_no - 1];
  const week = weeksOf(db, group).find((w) => w.week_id === saved.week_id);
  if (!round || !week) throw invalid('제출에 연결된 회차 또는 주차를 찾을 수 없습니다.');
  const items = queryAll<{
    item_id: number;
    slot_key: string;
    study_row: StudyRow;
    enrollment_id: number;
    status: StudyStatus;
  }>(
    db,
    'SELECT id AS item_id,slot_key,study_row,enrollment_id,status FROM submission_item WHERE submission_id=?',
    [saved.id],
  );
  return { actor, saved, group, round, week, items };
}
studyAttendanceRoutes.push(
  {
    method: 'GET',
    pattern: `${BASE}/submissions/:submissionId`,
    summary: 'ATT-44 스터디 제출 상세',
    handler: ({ db, params }) => {
      const { saved, group, round, week, items } = reviewContext(db, params.submissionId, false);
      const members = membersOf(db, group);
      const details = items.map((item) => {
        const member = members.find((m) => m.enrollment_id === item.enrollment_id);
        const record =
          round.cells.find(
            (c) => c.enrollment_id === item.enrollment_id && c.study_row === item.study_row,
          )?.record ?? null;
        return {
          ...item,
          member_id: member?.member_id ?? null,
          name: member?.name ?? '',
          name_suffix: member?.name_suffix ?? null,
          existing_record: record,
          has_direct_conflict: record?.source === 'DIRECT',
        };
      });
      return ok({
        submission_id: saved.id,
        status: saved.status,
        version: saved.version,
        is_reviewable: saved.status === 'PENDING' && group.season_status === 'ACTIVE',
        group: {
          group_id: group.id,
          name: group.name,
          group_type: 'STUDY',
          study_kind: group.study_kind,
        },
        week: { ...round.week, start_date: week.start_date, end_date: week.end_date },
        round_no: saved.round_no,
        held_on: round.held_on,
        submitted_by: submissionActor(saved.submitted_by_snapshot),
        submitted_at: saved.submitted_at,
        reviewed_by: submissionActor(saved.reviewed_by_snapshot),
        reviewed_at: saved.reviewed_at,
        is_late:
          new Date(new Date(saved.submitted_at).getTime() + 9 * 3600000)
            .toISOString()
            .slice(0, 10) > week.end_date,
        direct_conflict_count: details.filter((item) => item.has_direct_conflict).length,
        items: details,
        evidences: evidenceOf(db, saved.id),
      });
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/submissions/:submissionId/approve`,
    audit: {
      action: 'ATTENDANCE_EDIT',
      targetType: 'TEAM',
      targets: (request) => [String(request.params.submissionId)],
      detail: () => ({ group: 'STUDY' }),
    },
    summary: 'ATT-46 스터디 제출 승인',
    handler: ({ db, params, body }) => {
      const { actor, saved, group, round, week, items } = reviewContext(
        db,
        params.submissionId,
        true,
      );
      const data = readBody(body);
      if (group.season_status !== 'ACTIVE')
        throw new ApiError(409, 'SEASON_NOT_ACTIVE', '진행 중인 반기만 승인할 수 있습니다.');
      if (saved.status !== 'PENDING')
        throw new ApiError(409, 'SUBMISSION_NOT_PENDING', '검토 대기 제출만 승인할 수 있습니다.');
      if (data.version !== saved.version)
        throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '제출 버전이 일치하지 않습니다.');
      if (group.study_kind === 'MENMEN' && week.is_void)
        throw new ApiError(409, 'SEASON_WEEK_VOIDED', '공통 휴강 주차입니다.');
      const heldOn = round.held_on;
      if (!heldOn || heldOn < week.start_date || heldOn > week.end_date)
        throw invalid('제출 주차 내 진행일이 필요합니다.');
      if (group.study_kind === 'GENERAL') enforceSameDayLimit(db, group.id, saved.round_no, heldOn);
      const evidence = evidenceOf(db, saved.id);
      if (
        !evidence.photo ||
        (group.study_kind === 'MENMEN' && saved.round_no < group.planned_sessions && !evidence.pdf)
      )
        throw new ApiError(400, 'SUBMISSION_EVIDENCE_REQUIRED', '제출 증빙이 필요합니다.');
      const direct = round.cells.filter(
        (c) =>
          c.record?.source === 'DIRECT' &&
          items.some((i) => i.study_row === c.study_row && i.enrollment_id === c.enrollment_id),
      );
      if (direct.length && data.overwrite !== true)
        throw new ApiError(409, 'SESSION_HAS_DIRECT_RECORDS', '직접 입력 기록을 확인해 주세요.');
      execute(
        db,
        'INSERT INTO study_round(group_id,round_no,held_on) VALUES (?,?,?) ON CONFLICT(group_id,round_no) DO UPDATE SET held_on=excluded.held_on',
        [group.id, saved.round_no, heldOn],
      );
      const roundId = queryAll<{ id: number }>(
        db,
        'SELECT id FROM study_round WHERE group_id=? AND round_no=?',
        [group.id, saved.round_no],
      )[0].id;
      const sessions = studyRows(group).map((studyRow) => {
        execute(
          db,
          "INSERT INTO attendance_session(activity_season_id,activity_type,study_round_id,study_row) VALUES (?,'STUDY',?,?) ON CONFLICT DO NOTHING",
          [group.activity_season_id, roundId, studyRow],
        );
        const sessionId = queryAll<{ id: number }>(
          db,
          'SELECT id FROM attendance_session WHERE study_round_id=? AND study_row=?',
          [roundId, studyRow],
        )[0].id;
        for (const item of items.filter((i) => i.study_row === studyRow)) {
          const old = recordOf(db, sessionId, item.enrollment_id);
          execute(
            db,
            `INSERT INTO attendance_record(session_id,enrollment_id,status,source,recorded_by,updated_at) VALUES (?,?,?,'SUBMISSION',?,CURRENT_TIMESTAMP)
          ON CONFLICT(session_id,enrollment_id) DO UPDATE SET status=excluded.status,source=excluded.source,recorded_by=excluded.recorded_by,updated_at=CURRENT_TIMESTAMP,version=attendance_record.version+1`,
            [sessionId, item.enrollment_id, item.status, saved.submitted_by],
          );
          const current = recordOf(db, sessionId, item.enrollment_id);
          execute(
            db,
            'INSERT INTO attendance_record_history(record_id,session_id,enrollment_id,action,before_json,after_json,actor_admin_id) VALUES (?,?,?,?,?,?,?)',
            [
              current?.record_id ?? null,
              sessionId,
              item.enrollment_id,
              old ? 'UPDATE' : 'CREATE',
              old ? JSON.stringify(old) : null,
              JSON.stringify(current),
              actor.id,
            ],
          );
        }
        return { session_id: sessionId, study_row: studyRow };
      });
      const reviewedAt = new Date().toISOString();
      execute(
        db,
        `UPDATE attendance_submission SET status='CONFIRMED',version=version+1,reviewed_by=?,reviewed_at=? WHERE id=?`,
        [actor.id, reviewedAt, saved.id],
      );
      return ok({
        submission_id: saved.id,
        status: 'CONFIRMED',
        version: saved.version + 1,
        reviewed_by: { admin_id: actor.id, name: actor.name },
        reviewed_at: reviewedAt,
        study_round: { study_round_id: roundId, round_no: saved.round_no, held_on: heldOn },
        sessions,
        applied_record_count: items.length,
        overwritten_record_count: direct.length,
      });
    },
  },
);

studyAttendanceRoutes.push({
  method: 'GET',
  pattern: `${BASE}/leader/groups`,
  summary: 'ATT-67 HOST 담당 스터디 그룹 목록',
  handler: ({ db }) => {
    const actor = requireAny(
      db,
      'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ',
      'ATTENDANCE_ADV_ENTRY_OWN_GROUP_READ',
    );
    syncStudyStorage(db);
    const today = todayKst();
    const groups = queryAll<{ id: number; season_name: string }>(
      db,
      `
      SELECT g.id,s.name AS season_name FROM activity_group g
      JOIN activity_season s ON s.id=g.activity_season_id
      WHERE g.deleted_at IS NULL AND g.group_type='STUDY' AND s.status='ACTIVE'
        AND (? OR g.id IN (SELECT lg.group_id FROM admin_group_leader l
          JOIN study_legacy_group lg ON lg.legacy_team_id=l.group_id WHERE l.admin_id=?))
      ORDER BY g.name,g.id`,
      [isFullAccessAccount(actor) ? 1 : 0, actor.id],
    );
    return ok(
      groups.map(({ id, season_name }) => {
        const group = groupOf(db, id);
        const weeks = weeksOf(db, group);
        const week = weeks.find((w) => w.start_date <= today && today <= w.end_date);
        const rounds = roundsOf(db, group);
        const round =
          (week && rounds.find((r) => r.week?.week_id === week.week_id && !r.confirmed)) ??
          rounds.find((r) => !r.confirmed);
        const status = round?.submission.status ?? null;
        const blockedReason =
          group.study_kind === 'MENMEN' && week?.is_void
            ? 'SEASON_WEEK_VOIDED'
            : status === 'CONFIRMED'
              ? 'SUBMISSION_ALREADY_CONFIRMED'
              : null;
        return {
          group_id: group.id,
          name: group.name,
          group_type: 'STUDY',
          study_kind: group.study_kind,
          planned_sessions: group.planned_sessions,
          track: group.track,
          season: { season_id: group.activity_season_id, name: season_name },
          period_type: group.period_type,
          member_count: membersOf(db, group).length,
          suggested_round_no: round?.round_no ?? null,
          current_target:
            week && round
              ? {
                  week_id: week.week_id,
                  week_no: week.week_no,
                  activity_week_no: week.is_void
                    ? null
                    : weeks.filter((w) => !w.is_void && w.week_no <= week.week_no).length,
                  round_no: round.round_no,
                  is_closed: week.end_date < today,
                  submission_status: status,
                  can_submit: blockedReason === null,
                  blocked_reason: blockedReason,
                }
              : null,
        };
      }),
    );
  },
});

studyAttendanceRoutes.push(
  {
    method: 'GET',
    pattern: `${BASE}/seasons/:seasonId/submissions`,
    summary: 'ATT-43 스터디 제출 목록',
    handler: ({ db, params, query }) => {
      requireAny(db, 'ATTENDANCE_STUDY_READ');
      syncStudyStorage(db);
      const seasonId = Number(params.seasonId);
      if (!queryAll(db, 'SELECT 1 FROM activity_season WHERE id=?', [seasonId]).length)
        throw new ApiError(404, 'SEASON_NOT_FOUND', '반기를 찾을 수 없습니다.');
      const values = (key: string) => query.getAll(key).flatMap((entry) => entry.split(','));
      const statuses = values('status');
      const types = values('group_type');
      const ids = values('group_id');
      const weekId = query.get('week_id');
      const page = Number(query.get('page') ?? 1);
      const size = Number(query.get('size') ?? 20);
      if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > 100 ||
        statuses.some((s) => s !== 'PENDING' && s !== 'CONFIRMED') ||
        types.some((t) => t !== 'STUDY' && t !== 'ADV_TEAM')
      )
        throw invalid('목록 조회 조건이 올바르지 않습니다.');
      const rows = queryAll<{
        id: number;
        status: 'PENDING' | 'CONFIRMED';
        group_id: number;
        week_id: number;
      }>(
        db,
        `
      SELECT sub.id,sub.status,sub.group_id,sub.week_id FROM attendance_submission sub
      JOIN activity_group g ON g.id=sub.group_id
      WHERE g.activity_season_id=? AND g.group_type='STUDY' AND g.deleted_at IS NULL
      ORDER BY CASE sub.status WHEN 'PENDING' THEN 0 ELSE 1 END,sub.submitted_at,sub.id`,
        [seasonId],
      ).filter(
        (row) =>
          (!types.length || types.includes('STUDY')) &&
          (!ids.length || ids.includes(String(row.group_id))) &&
          (!weekId || weekId === String(row.week_id)),
      );
      const selected = rows.filter((r) => !statuses.length || statuses.includes(r.status));
      const start = (page - 1) * size;
      const submissions = selected.slice(start, start + size).map(({ id }) => {
        const { saved, group, round, week, items } = reviewContext(db, String(id), false);
        const evidence = evidenceOf(db, id);
        return {
          submission_id: id,
          status: saved.status,
          version: saved.version,
          group: {
            group_id: group.id,
            name: group.name,
            group_type: 'STUDY',
            study_kind: group.study_kind,
          },
          week: { ...round.week, start_date: week.start_date, end_date: week.end_date },
          round_no: saved.round_no,
          held_on: round.held_on,
          item_count: items.length,
          has_photo: !!evidence.photo,
          has_pdf: !!evidence.pdf,
          has_direct_records: round.cells.some((c) => c.record?.source === 'DIRECT'),
          submitted_by: submissionActor(saved.submitted_by_snapshot),
          submitted_at: saved.submitted_at,
          reviewed_by: submissionActor(saved.reviewed_by_snapshot),
          reviewed_at: saved.reviewed_at,
          is_late:
            new Date(new Date(saved.submitted_at).getTime() + 9 * 3600000)
              .toISOString()
              .slice(0, 10) > week.end_date,
        };
      });
      return ok({
        status_counts: ['PENDING', 'CONFIRMED'].map((status) => ({
          status,
          count: rows.filter((r) => r.status === status).length,
        })),
        submissions,
        current_page: page,
        total_pages: Math.ceil(selected.length / size),
        size,
        current_size: submissions.length,
        total_size: selected.length,
        has_next: start + size < selected.length,
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/submissions/:submissionId/evidences/:evidenceId/url`,
    summary: 'ATT-45 스터디 제출 증빙 URL',
    handler: ({ db, params }) => {
      const { saved } = reviewContext(db, params.submissionId, false);
      const evidence = queryAll<{
        evidence_id: number;
        submission_id: number;
        evidence_type: string;
        content_type: string;
        file_size: number;
        url: string;
        is_current: number;
      }>(
        db,
        `
      SELECT id AS evidence_id,submission_id,evidence_type,content_type,file_size,s3_key AS url,replaced_at IS NULL AS is_current
      FROM submission_evidence WHERE id=? AND submission_id=?`,
        [Number(params.evidenceId), saved.id],
      )[0];
      if (!evidence) throw new ApiError(404, 'EVIDENCE_NOT_FOUND', '증빙을 찾을 수 없습니다.');
      return ok({
        ...evidence,
        is_current: !!evidence.is_current,
        url_expires_at: new Date(Date.now() + 300_000).toISOString(),
      });
    },
  },
);

function submissionActor(snapshot: string | null): { admin_id: number; name: string } | null {
  return snapshot === null ? null : (JSON.parse(snapshot) as { admin_id: number; name: string });
}
