import type { Database } from 'sql.js';

import { isValidReason } from '@/entities/attendance/model/reason';
import { isStudyPeriodEnded, studyResultOf } from '@/entities/score-rule/model/studyScore';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { isFullAccessAccount } from '../fullAccessAccount';
import { ApiError, type MockRoute } from '../router';
import { seasonRowOrThrow, seasonWeeksOf } from '../seasonQueries';
import { readBody } from '../validate';
import { requireAny } from './adminAccountRoutes';

const BASE = '/api/v1/admin/attendance';
const allowedStatuses = ['PRESENT', 'ABSENT_STUDY'] as const;
const ok = <T>(data: T) => ({ status: 200, data });
const invalid = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);
/** 경로의 숫자 값. 숫자가 아니면 400 INVALID_PARAMETER_TYPE이다(api-common 공통 에러). */
function pathId(value: string): number {
  if (!/^\d+$/.test(value))
    throw new ApiError(400, 'INVALID_PARAMETER_TYPE', '경로 값의 형식이 올바르지 않습니다.');
  return Number(value);
}
/** 요청 DTO에 없는 필드가 오면 400이다(ATT-71). */
function rejectUnknownFields(body: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(body).find((key) => !allowed.includes(key));
  if (unknown) throw invalid(`'${unknown}'는 요청에 없는 필드입니다.`);
}

/** 제출 주차가 끝난 다음 날부터 낸 제출인지(한국 시간, ATT-44). */
const isLateSubmission = (submittedAt: string, weekEnd: string): boolean =>
  new Date(new Date(submittedAt).getTime() + 9 * 3600000).toISOString().slice(0, 10) > weekEnd;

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
  vacation_study_start_on: string | null;
  semester_study_start_on: string | null;
  period_end_date: string;
}
interface Week extends Record<string, unknown> {
  week_id: number;
  week_no: number;
  start_date: string;
  end_date: string;
  is_void: number;
  /** 그룹이 속한 기간(방학·학기)의 주차면 1. 멘멘 회차는 이 주차에만 대응한다. */
  in_period: number;
  /** 스터디 활동 주차. 스터디 시작 주차부터 휴강을 빼고 센다. 휴강이거나 시작 전이면 null(ATT-48). */
  activity_week_no: number | null;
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
/** 한국 시각 ISO 문자열(`+09:00`). 명세의 일시 칸 형식이다. */
const kstIso = (time: number) =>
  `${new Date(time + 9 * 3_600_000).toISOString().slice(0, 19)}+09:00`;
/** 증빙 보관 기간(ATT-45 설계요약 기본안 6개월). 지나면 파일이 없는 것으로 본다. */
const EVIDENCE_RETENTION_MONTHS = 6;
const EVIDENCE_URL_TTL_MS = 300_000;
function isEvidenceExpired(createdAt: string): boolean {
  const limit = new Date(`${todayKst()}T00:00:00Z`);
  const day = limit.getUTCDate();
  // 6개월 전 달에 같은 날짜가 없으면(8월 31일 → 2월) 그 달 말일로 맞춘다. 0일은 전달 말일이다.
  limit.setUTCMonth(limit.getUTCMonth() - EVIDENCE_RETENTION_MONTHS, 1);
  const lastDay = new Date(Date.UTC(limit.getUTCFullYear(), limit.getUTCMonth() + 1, 0));
  limit.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  // created_at은 UTC(SQLite CURRENT_TIMESTAMP)라 한국 날짜로 바꿔 비교한다.
  const createdKst = new Date(Date.parse(`${createdAt.replace(' ', 'T')}Z`) + 9 * 3600000);
  return createdKst.toISOString().slice(0, 10) < limit.toISOString().slice(0, 10);
}
const studyRows = (group: StudyGroup): StudyRow[] =>
  group.study_kind === 'MENMEN' ? ['MENMEN', 'CHINBA'] : ['GENERAL'];

function groupOf(db: Database, groupId: unknown): StudyGroup {
  const group = queryAll<StudyGroup>(
    db,
    `
    SELECT g.id, g.activity_season_id, g.season_period_id, g.name, g.track, g.study_kind,
           g.planned_sessions, p.period_type, s.status AS season_status,
           s.vacation_study_start_on, s.semester_study_start_on, p.end_date AS period_end_date
    FROM activity_group g JOIN activity_season s ON s.id = g.activity_season_id
    JOIN season_period p ON p.id = g.season_period_id
    WHERE g.id = ? AND g.group_type = 'STUDY' AND g.deleted_at IS NULL
  `,
    [Number(groupId)],
  )[0];
  if (!group) {
    // 그룹은 있는데 스터디가 아니면 400이다(ATT-48, ATT-49).
    if (
      queryAll(db, 'SELECT 1 FROM activity_group WHERE id = ? AND deleted_at IS NULL', [
        Number(groupId),
      ]).length
    )
      throw invalid('스터디 그룹이 아닙니다.');
    throw new ApiError(404, 'GROUP_NOT_FOUND', '스터디 그룹을 찾을 수 없습니다.');
  }
  return group;
}

function membersOf(db: Database, group: StudyGroup) {
  return queryAll<{
    enrollment_id: number;
    member_id: number;
    name: string;
    name_suffix: string | null;
    term: number;
    season_role: 'BASE' | 'ADV' | 'COMPLETED';
  }>(
    db,
    `
    SELECT e.id AS enrollment_id, u.id AS member_id, u.name, u.name_suffix, u.term, e.season_role
    FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id
    JOIN member u ON u.id = e.member_id
    WHERE gm.group_id = ? AND e.deleted_at IS NULL AND u.deleted_at IS NULL
    ORDER BY u.term DESC, u.name, e.id
  `,
    [group.id],
  ).map((member) => ({ ...member, study_rows: studyRows(group) }));
}

function weeksOf(db: Database, group: StudyGroup): Week[] {
  // 조회 결과에는 activity_week_no가 없고 아래에서 채운다.
  const weeks = queryAll<Week>(
    db,
    `
    SELECT id AS week_id, week_no, start_date, end_date, is_void, period_id = ? AS in_period
    FROM season_week WHERE activity_season_id = ?
      AND (period_id = ? OR (? = 'VACATION' AND start_date < (
        SELECT semester_study_start_on FROM activity_season WHERE id = ?
      )))
    ORDER BY week_no
  `,
    [
      group.season_period_id,
      group.activity_season_id,
      group.season_period_id,
      group.period_type,
      group.activity_season_id,
    ],
  );
  // 활동 1주차는 소속 기간의 스터디 시작일이 속한 공통 주차다(ATT-48).
  const startOn =
    group.period_type === 'VACATION'
      ? group.vacation_study_start_on
      : group.semester_study_start_on;
  const first = Math.max(
    0,
    weeks.findIndex((w) => !!startOn && w.start_date <= startOn && startOn <= w.end_date),
  );
  let count = 0;
  return weeks.map((week, index) => ({
    ...week,
    activity_week_no: index < first || week.is_void ? null : ++count,
  }));
}

/** 달력에 있는 YYYY-MM-DD인지. 2026-07-32 같은 값을 거른다. */
const isRealDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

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
    ORDER BY status = 'PENDING' DESC, id DESC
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
    // 멘멘 n회차는 그룹 기간의 스터디 시작 주차부터 휴강을 뺀 n번째 주차다. 밀려서 기간을 넘으면 대응 주차가 없다(ATT-49).
    const mappedWeek =
      group.study_kind === 'MENMEN'
        ? weeks.filter((w) => w.in_period && w.activity_week_no !== null)[index]
        : undefined;
    const held_on = stored?.held_on ?? pendingDate ?? heldOnFor(mappedWeek);
    const weekOf = (date: string | null | undefined) =>
      date ? weeks.find((w) => w.start_date <= date && date <= w.end_date) : undefined;
    // 이미 진행일이 정해진 멘멘 회차는 그 진행일의 주차를 따른다(ATT-50).
    const week =
      (group.study_kind === 'MENMEN' ? weekOf(stored?.held_on) : undefined) ??
      mappedWeek ??
      weekOf(held_on);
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
        // 승인된 회차라도 공식 기록이 없는 칸은 미제출 결석이다(ATT-48).
        const is_missing_submission = !record && submission?.status !== 'PENDING' && is_closed;
        return {
          enrollment_id: member.enrollment_id,
          study_row,
          session_id,
          record,
          // 지운 칸도 마지막 사유를 준다(ATT-48).
          reason:
            session_id === null
              ? null
              : (queryAll<{ reason: string | null }>(
                  db,
                  'SELECT reason FROM attendance_record_history WHERE session_id = ? AND enrollment_id = ? ORDER BY id DESC LIMIT 1',
                  [session_id, member.enrollment_id],
                )[0]?.reason ?? null),
          effective_status:
            record?.status ?? (is_missing_submission ? ('ABSENT_STUDY' as const) : null),
          is_missing_submission,
        };
      }),
    );
    const required = cells.filter((cell) => cell.study_row !== 'CHINBA');
    const direct =
      required.length > 0 && required.every((cell) => cell.record?.source === 'DIRECT');
    // 정정 제출이 승인 대기여도 승인으로 생긴 기록이 있으면 공식 인정된 회차다(ATT-71).
    const confirmed =
      submission?.status === 'CONFIRMED' ||
      direct ||
      cells.some((cell) => cell.record?.source === 'SUBMISSION');
    return {
      round_no,
      study_round_id: stored?.id ?? null,
      held_on,
      week: week
        ? {
            week_id: week.week_id,
            week_no: week.week_no,
            activity_week_no: week.activity_week_no,
          }
        : null,
      is_closed,
      // 같은 회차에 승인 대기 제출이 있으면 승인부터 한다(ATT-48, ATT-50 SUBMISSION_PENDING).
      // 멘멘은 대응 주차가 없거나 그 주차가 휴강이면 입력할 수 없다(ATT-48).
      can_direct_edit:
        group.season_status === 'ACTIVE' &&
        submission?.status !== 'PENDING' &&
        (group.study_kind !== 'MENMEN' || (!!week && !week.is_void)),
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
  if (group.season_status === 'ARCHIVED')
    throw new ApiError(409, 'SEASON_ARCHIVED', '종료된 반기는 수정할 수 없습니다.');
  if (group.season_status !== 'ACTIVE')
    throw new ApiError(409, 'SEASON_NOT_ACTIVE', '진행 중인 반기만 수정할 수 있습니다.');
  const roundNo = Number(input.round_no);
  if (!Number.isInteger(roundNo) || roundNo < 1 || roundNo > group.planned_sessions)
    throw invalid('회차 번호가 범위를 벗어났습니다.');
  const studyRow = studyRows(group).find((row) => row === input.study_row);
  if (!studyRow || !Array.isArray(input.cells) || input.cells.length === 0)
    throw invalid('출결 행과 셀이 필요합니다.');
  const cellIds = input.cells.map((value) => Number(readBody(value).enrollment_id));
  if (new Set(cellIds).size !== cellIds.length) throw invalid('같은 회원이 두 번 들어 있습니다.');
  if (group.study_kind === 'MENMEN' && input.held_on !== undefined)
    throw invalid('멘멘 진행일은 서버가 정합니다.');
  const members = new Set(membersOf(db, group).map((m) => m.enrollment_id));
  const existing = roundsOf(db, group)[roundNo - 1];
  if (existing.submission.status === 'PENDING')
    throw new ApiError(
      409,
      'SUBMISSION_PENDING',
      '승인 대기 중인 제출이 있습니다. 먼저 검토해 주세요.',
    );
  const heldOn =
    group.study_kind === 'MENMEN' ? existing.held_on : (input.held_on ?? existing.held_on);
  const heldWeek = isRealDate(heldOn)
    ? weeksOf(db, group).find((w) => w.start_date <= heldOn && heldOn <= w.end_date)
    : undefined;
  // 멘멘 회차가 휴강으로 밀려 대응 주차가 없을 때도 진행일이 없어 여기서 400이다(ATT-50).
  if (!isRealDate(heldOn) || !heldWeek) throw invalid('스터디 기간 내 진행일이 필요합니다.');
  if (group.study_kind === 'MENMEN' && heldWeek.is_void)
    throw new ApiError(409, 'SEASON_WEEK_VOIDED', '공통 휴강 주차입니다.');
  if (group.study_kind === 'GENERAL') enforceSameDayLimit(db, group.id, roundNo, heldOn);
  const changingDate = existing.study_round_id !== null && heldOn !== existing.held_on;
  if (changingDate) {
    // ATT-50: 진행일을 바꾸면 요청한 모든 칸에 사유가 있어야 한다.
    if (!input.cells.every((value) => isValidReason(readBody(value).reason)))
      throw invalid('진행일을 정정할 때 모든 기존 기록에 사유를 입력해야 합니다.');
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
      if (
        patch.version !== recorded.record?.version ||
        patch.record_id !== recorded.record?.record_id
      )
        throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '출결 기록 버전이 일치하지 않습니다.');
      // 결석→출석은 칸에서 거부되므로, 진행일만 바뀌지 않게 요청 전체를 거부한다.
      if (recorded.record?.status === 'ABSENT_STUDY' && patch.status === 'PRESENT')
        throw invalid('결석을 출석으로 바꾸려면 스터디장이 사진을 붙여 다시 제출해야 합니다.');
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
  const isNewSession = !existing.cells.some(
    (cell) => cell.study_row === studyRow && cell.session_id !== null,
  );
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
    // record_id와 version은 둘 다 null이거나 둘 다 값이어야 한다(ATT-50).
    if (
      cell.record_id === undefined ||
      cell.version === undefined ||
      (cell.record_id === null) !== (cell.version === null)
    )
      return result('INVALID', 'INVALID_INPUT_VALUE');
    // 지웠다 다시 만든 기록은 version이 0부터 다시 시작하므로 record_id까지 본다.
    if (
      cell.record_id !== (before?.record_id ?? null) ||
      cell.version !== (before?.version ?? null)
    )
      return result('CONFLICT', 'OPTIMISTIC_LOCK_CONFLICT');
    if ((before?.status ?? null) === cell.status && (!changingDate || !before))
      return result('UNCHANGED', null);
    // 결석을 출석으로 바꾸려면 HOST 정정 제출과 승인을 거친다(ATT-50, 출결 담당 결정 2026-12-19).
    if (before?.status === 'ABSENT_STUDY' && cell.status === 'PRESENT')
      return result('INVALID', 'SUBMISSION_EVIDENCE_REQUIRED');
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
  // 반영된 칸이 없으면 이 요청이 새로 만든 출석부와 회차를 남기지 않는다(ATT-50).
  const isApplied = results.some((r) => ['CREATED', 'UPDATED', 'DELETED'].includes(r.result));
  if (!isApplied) {
    if (isNewSession) execute(db, 'DELETE FROM attendance_session WHERE id = ?', [sessionId]);
    if (existing.study_round_id === null)
      execute(db, 'DELETE FROM study_round WHERE id = ?', [roundId]);
  }
  const updated = roundsOf(db, group)[roundNo - 1];
  return ok({
    study_round: {
      study_round_id: updated.study_round_id,
      round_no: roundNo,
      held_on: updated.held_on,
    },
    session: { session_id: isApplied || !isNewSession ? sessionId : null, study_row: studyRow },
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
      const group = groupOf(db, pathId(params.groupId));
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
      const group = groupOf(db, pathId(params.groupId));
      const rounds = roundsOf(db, group);
      const confirmed_round_count = rounds.filter((r) => r.confirmed).length;
      const first = weeksOf(db, group).find((w) => w.activity_week_no === 1);
      // 반기 종료가 아니라 스터디 운영 기간 종료로 최종 판정한다(ATT-72).
      const isEnded =
        group.season_status === 'ARCHIVED' ||
        isStudyPeriodEnded(
          group.period_type,
          group.semester_study_start_on,
          group.period_end_date,
          todayKst(),
        );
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
        // 운영 기간이 끝나면 계획 회차에서 출석을 뺀 수다(ATT-72).
        const absent_count = isEnded
          ? Math.max(0, group.planned_sessions - present_count)
          : cells.filter(
              (c) =>
                (c.confirmed || c.is_missing_submission) && c.effective_status === 'ABSENT_STUDY',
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
            // 공식 인정된 회차의 빈 칸은 그 회차로 이미 셌다.
            roundCount:
              confirmed_round_count +
              cells.filter((c) => c.is_missing_submission && !c.confirmed).length,
            isFinal: isEnded,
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
  const group = groupOf(db, pathId(groupId));
  if (
    !isFullAccessAccount(actor) &&
    !queryAll(
      db,
      `SELECT 1 FROM admin_group_leader l JOIN member_enrollment e ON e.id = l.enrollment_id
        JOIN activity_season s ON s.id = l.activity_season_id AND s.status = 'ACTIVE'
        WHERE l.current_group_id = ? AND e.member_id = ?`,
      [group.id, actor.member_id],
    ).length
  ) {
    throw new ApiError(403, 'ACCESS_DENIED', '담당 그룹만 확인할 수 있습니다.');
  }
  // 운영 기간이 끝나도 반기가 진행 중이면 제출할 수 있다(ATT-70, ATT-71, 출결 담당 결정 2026-12-19).
  const roundNo = pathId(round);
  if (!Number.isSafeInteger(roundNo) || roundNo < 1 || roundNo > group.planned_sessions)
    throw invalid('회차 번호가 범위를 벗어났습니다.');
  const rounds = roundsOf(db, group);
  return { actor, group, roundNo, current: rounds[roundNo - 1], rounds };
}

function evidenceOf(db: Database, submissionId: number | null) {
  const evidence = submissionId
    ? queryAll<{
        evidence_id: number;
        evidence_type: 'PHOTO' | 'PDF';
        content_type: string;
        file_size: number;
        url: string;
        created_at: string;
      }>(
        db,
        `SELECT id AS evidence_id,evidence_type,content_type,file_size,s3_key AS url,created_at
    FROM submission_evidence WHERE submission_id = ? AND replaced_at IS NULL`,
        [submissionId],
      )
    : [];
  const of = (type: 'PHOTO' | 'PDF') => {
    const item = evidence.find((e) => e.evidence_type === type);
    if (!item) return null;
    // 보관 기간이 지나면 오류 없이 url을 비우고 is_expired로 알린다(ATT-44).
    const is_expired = isEvidenceExpired(item.created_at);
    return {
      evidence_id: item.evidence_id,
      content_type: item.content_type,
      file_size: item.file_size,
      uploaded_at: kstIso(Date.parse(`${item.created_at.replace(' ', 'T')}Z`)),
      url: is_expired ? null : item.url,
      url_expires_at: is_expired ? null : kstIso(Date.now() + EVIDENCE_URL_TTL_MS),
      is_expired,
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
      const { group, roundNo, current, rounds } = leaderContext(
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
      const pendingHeldOn =
        submission?.status === 'PENDING'
          ? queryAll<{ held_on: string | null }>(
              db,
              'SELECT held_on FROM submission_item WHERE submission_id = ? LIMIT 1',
              [submission.submission_id],
            )[0]?.held_on
          : null;
      const blocked_reason =
        group.season_status !== 'ACTIVE'
          ? 'SEASON_NOT_ACTIVE'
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
              week_id: week.week_id,
              week_no: week.week_no,
              start_date: week.start_date,
              end_date: week.end_date,
              is_void: !!week.is_void,
              activity_week_no: week.activity_week_no,
              period_week_no: weeks.indexOf(week) + 1,
            }
          : null,
        // 정정 제출이 검토를 기다리면 그 진행일을 채운다. 승인된 진행일을 채우면 다시 낼 때 예전 날짜로 돌아간다.
        suggested_held_on:
          pendingHeldOn ??
          current.held_on ??
          (week && group.study_kind === 'GENERAL' ? today : null),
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
            week && submission ? isLateSubmission(submission.submitted_at, week.end_date) : null,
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
      const { actor, group, roundNo, current, rounds } = leaderContext(
        db,
        params.groupId,
        params.roundNo,
        true,
      );
      const input = readBody(body);
      if (input.data === undefined)
        throw new ApiError(400, 'MISSING_PARAMETER', '제출 내용(data)이 없습니다.');
      const data = readBody(input.data);
      rejectUnknownFields(data, ['version', 'held_on', 'items']);
      if (data.version === undefined) throw invalid('version이 필요합니다.');
      const before = submissionOf(db, group.id, roundNo);
      if (group.season_status !== 'ACTIVE')
        throw new ApiError(409, 'SEASON_NOT_ACTIVE', '진행 중인 반기만 제출할 수 있습니다.');
      if (data.version !== (before?.version ?? null))
        throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '제출 버전이 일치하지 않습니다.');
      if (group.study_kind === 'MENMEN' && data.held_on !== undefined)
        throw invalid('멘멘 진행일은 서버에서 정합니다.');
      const heldOn = group.study_kind === 'MENMEN' ? current.held_on : data.held_on;
      const weeks = weeksOf(db, group);
      const week = isRealDate(heldOn)
        ? weeks.find((w) => w.start_date <= heldOn && heldOn <= w.end_date)
        : undefined;
      if (!week || !isRealDate(heldOn)) throw invalid('스터디 기간 내 진행일이 필요합니다.');
      // 멘멘은 같은 그룹, 같은 주차에 한 회차만 제출한다(ATT-71).
      if (
        group.study_kind === 'MENMEN' &&
        rounds.some(
          (r) =>
            r.round_no !== roundNo &&
            r.week?.week_id === week.week_id &&
            (r.study_round_id !== null || r.submission.submission_id !== null),
        )
      )
        throw new ApiError(
          409,
          'MENMEN_WEEKLY_ROUND_EXCEEDED',
          '멘멘은 한 주에 한 번만 제출할 수 있습니다.',
        );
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
        rejectUnknownFields(item, ['enrollment_id', 'study_row', 'status']);
        if (!members.has(enrollment))
          throw new ApiError(
            400,
            'SUBMISSION_ITEM_NOT_MEMBER',
            '구성원 출결 항목이 올바르지 않습니다.',
          );
        if (!row || !status || keys.has(key))
          throw invalid('구성원 출결 항목이 올바르지 않습니다.');
        keys.add(key);
        return { enrollment, row, status };
      });
      const oldEvidence = evidenceOf(db, before?.submission_id ?? null);
      const photo = input.photo === undefined ? null : readBody(input.photo);
      const pdf = input.pdf === undefined ? null : readBody(input.pdf);
      // 공식 기록이 결석인 칸을 출석으로 바꾸는 정정 제출은 새 사진이 있어야 한다(ATT-71).
      const isAbsentToPresent = items.some(
        (item) =>
          item.status === 'PRESENT' &&
          current.cells.find((c) => c.enrollment_id === item.enrollment && c.study_row === item.row)
            ?.record?.status === 'ABSENT_STUDY',
      );
      if (!photo && (!oldEvidence.photo || isAbsentToPresent))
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
        const fileMessage = '증빙 파일 형식이나 크기가 올바르지 않습니다.';
        if (
          typeof file.type !== 'string' ||
          !types.includes(file.type) ||
          typeof file.dataUrl !== 'string'
        )
          throw new ApiError(400, 'INVALID_FILE_TYPE', fileMessage);
        if (typeof file.size !== 'number' || file.size < 0) throw invalid(fileMessage);
        if (file.size > 5 * 1024 * 1024) throw new ApiError(400, 'FILE_SIZE_EXCEEDED', fileMessage);
        bytes += file.size;
      }
      if (bytes > 6 * 1024 * 1024)
        throw new ApiError(400, 'FILE_SIZE_EXCEEDED', '요청 파일 합계는 6MB 이하여야 합니다.');
      const now = kstIso(Date.now());
      if (before)
        execute(
          db,
          // 승인된 제출을 다시 내면 같은 행을 승인 대기로 되돌린다(ATT-71 정정 제출).
          "UPDATE attendance_submission SET status='PENDING',week_id=?,submitted_by=?,submitted_at=?,version=version+1 WHERE id=?",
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
          activity_week_no: week.activity_week_no,
        },
        item_count: items.length,
        evidences: evidenceOf(db, saved.submission_id),
      });
    },
  },
);

function reviewContext(db: Database, submissionId: string, write: boolean) {
  const actor = requireAny(db, write ? 'ATTENDANCE_STUDY_WRITE' : 'ATTENDANCE_STUDY_READ');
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
    pathId(submissionId),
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
  // 일반 스터디는 제출한 진행일을 쓴다. 정정 제출이 진행일을 바꿨을 수 있다(ATT-44, ATT-46).
  const heldOn =
    queryAll<{ held_on: string | null }>(
      db,
      'SELECT held_on FROM submission_item WHERE submission_id=? LIMIT 1',
      [saved.id],
    )[0]?.held_on ?? round.held_on;
  return { actor, saved, group, round, week, items, heldOn };
}
studyAttendanceRoutes.push(
  {
    method: 'GET',
    pattern: `${BASE}/submissions/:submissionId`,
    summary: 'ATT-44 스터디 제출 상세',
    handler: ({ db, params }) => {
      const { saved, group, round, week, items, heldOn } = reviewContext(
        db,
        params.submissionId,
        false,
      );
      const members = membersOf(db, group);
      // 항목은 스터디 행(멘멘, 친바, 일반) → 이름 순이다(ATT-44).
      const rowOrder = ['MENMEN', 'CHINBA', 'GENERAL'];
      const details = items
        .map((item) => {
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
            // ATT-44: 직접 입력 기록이 있고 상태가 다를 때만 충돌로 센다.
            has_direct_conflict: record?.source === 'DIRECT' && record.status !== item.status,
          };
        })
        .sort(
          (a, b) =>
            rowOrder.indexOf(a.study_row) - rowOrder.indexOf(b.study_row) ||
            a.name.localeCompare(b.name, 'ko'),
        );
      return ok({
        submission_id: saved.id,
        status: saved.status,
        version: saved.version,
        is_reviewable: saved.status === 'PENDING',
        group: {
          group_id: group.id,
          name: group.name,
          group_type: 'STUDY',
          study_kind: group.study_kind,
        },
        // 제출이 속한 주차다. 정정 제출이 진행일을 옮기면 회차의 공식 주차와 다를 수 있다.
        week: {
          ...round.week,
          week_id: week.week_id,
          week_no: week.week_no,
          activity_week_no: week.activity_week_no,
          start_date: week.start_date,
          end_date: week.end_date,
        },
        round_no: saved.round_no,
        held_on: heldOn,
        submitted_by: submissionActor(saved.submitted_by_snapshot),
        submitted_at: saved.submitted_at,
        reviewed_by: submissionActor(saved.reviewed_by_snapshot),
        reviewed_at: saved.reviewed_at,
        is_late: isLateSubmission(saved.submitted_at, week.end_date),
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
      const { actor, saved, group, round, week, items, heldOn } = reviewContext(
        db,
        params.submissionId,
        true,
      );
      const data = readBody(body);
      if (group.season_status === 'ARCHIVED')
        throw new ApiError(409, 'SEASON_ARCHIVED', '종료된 반기는 수정할 수 없습니다.');
      if (group.season_status !== 'ACTIVE')
        throw new ApiError(409, 'SEASON_NOT_ACTIVE', '진행 중인 반기만 승인할 수 있습니다.');
      if (saved.status !== 'PENDING')
        throw new ApiError(409, 'SUBMISSION_NOT_PENDING', '검토 대기 제출만 승인할 수 있습니다.');
      if (data.version !== saved.version)
        throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '제출 버전이 일치하지 않습니다.');
      if (group.study_kind === 'MENMEN' && week.is_void)
        throw new ApiError(409, 'SEASON_WEEK_VOIDED', '공통 휴강 주차입니다.');
      if (!heldOn || heldOn < week.start_date || heldOn > week.end_date)
        throw invalid('제출 주차 내 진행일이 필요합니다.');
      if (group.study_kind === 'GENERAL') enforceSameDayLimit(db, group.id, saved.round_no, heldOn);
      // 멘멘은 같은 주에 공식 회차가 이미 있으면 승인하지 않는다(ATT-46).
      if (
        group.study_kind === 'MENMEN' &&
        roundsOf(db, group).some(
          (r) => r.round_no !== saved.round_no && r.confirmed && r.week?.week_id === week.week_id,
        )
      )
        throw new ApiError(
          409,
          'MENMEN_WEEKLY_ROUND_EXCEEDED',
          '멘멘은 한 주에 한 번만 인정됩니다.',
        );
      const evidence = evidenceOf(db, saved.id);
      if (
        !evidence.photo ||
        (group.study_kind === 'MENMEN' && saved.round_no < group.planned_sessions && !evidence.pdf)
      )
        throw new ApiError(400, 'SUBMISSION_EVIDENCE_REQUIRED', '제출 증빙이 필요합니다.');
      const recordAt = (item: (typeof items)[number]) =>
        round.cells.find(
          (c) => c.study_row === item.study_row && c.enrollment_id === item.enrollment_id,
        )?.record;
      const isChanged = (item: (typeof items)[number]) => {
        const record = recordAt(item);
        return !!record && record.status !== item.status;
      };
      // ATT-46
      const directItems = items.filter((item) => recordAt(item)?.source === 'DIRECT');
      const overwritten = directItems.filter(isChanged);
      const applied = items.filter((item) => !directItems.includes(item) || isChanged(item));
      if (overwritten.length && data.overwrite !== true)
        throw new ApiError(409, 'SESSION_HAS_DIRECT_RECORDS', '직접 입력 기록을 확인해 주세요.');
      // ATT-46
      const isLate = isLateSubmission(saved.submitted_at, week.end_date);
      if ((isLate || items.some(isChanged)) && !isValidReason(data.reason))
        throw invalid('사유를 5자 이상 200자 이하로 입력해 주세요.');
      const reason = isValidReason(data.reason) ? data.reason.trim() : null;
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
        for (const item of applied.filter((i) => i.study_row === studyRow)) {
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
            'INSERT INTO attendance_record_history(record_id,session_id,enrollment_id,action,before_json,after_json,reason,actor_admin_id) VALUES (?,?,?,?,?,?,?,?)',
            [
              current?.record_id ?? null,
              sessionId,
              item.enrollment_id,
              old ? 'UPDATE' : 'CREATE',
              old ? JSON.stringify(old) : null,
              JSON.stringify(current),
              isChanged(item) || (isLate && !old) ? reason : null,
              actor.id,
            ],
          );
        }
        return { session_id: sessionId, study_row: studyRow };
      });
      const reviewedAt = kstIso(Date.now());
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
        applied_record_count: applied.length,
        overwritten_record_count: overwritten.length,
      });
    },
  },
);

/** 담당 ADV 팀(ATT-67). 시험 계정은 진행 중인 반기의 모든 팀이다. */
function leaderAdvGroupsOf(db: Database, actor: ReturnType<typeof requireAny>) {
  const teams = queryAll<{
    id: number;
    name: string;
    track: string;
    season_id: number;
    member_count: number;
  }>(
    db,
    `SELECT g.id, g.name, g.track, g.activity_season_id AS season_id,
            (SELECT COUNT(*) FROM group_membership m JOIN member_enrollment e
                 ON e.id = m.enrollment_id AND e.deleted_at IS NULL WHERE m.group_id = g.id) AS member_count
       FROM activity_group g JOIN activity_season s ON s.id = g.activity_season_id
      WHERE g.deleted_at IS NULL AND g.group_type = 'ADV_TEAM' AND s.status = 'ACTIVE'
        AND (? OR g.id IN (SELECT l.current_group_id FROM admin_group_leader l
          JOIN member_enrollment e ON e.id = l.enrollment_id WHERE e.member_id = ?))
      ORDER BY g.name, g.id`,
    [isFullAccessAccount(actor) ? 1 : 0, actor.member_id],
  );
  return teams.map((team) => {
    const season = seasonRowOrThrow(db, team.season_id);
    const weeks = seasonWeeksOf(db, season);
    const week = weeks.find((item) => item.is_current);
    const lastAdvWeekNo = weeks
      .filter((item) => week && item.week_no <= week.week_no)
      .map((item) => item.activity_week_nos.adv)
      .filter((no) => no !== null)
      .at(-1);
    const entryNo = season.adv_leader_entry_from_week_no;
    const isOpen = entryNo !== null && lastAdvWeekNo !== undefined && lastAdvWeekNo >= entryNo;
    return {
      group_id: team.id,
      name: team.name,
      group_type: 'ADV_TEAM',
      study_kind: null,
      planned_sessions: null,
      track: team.track,
      season: { season_id: season.id, name: season.name },
      period_type: null,
      member_count: team.member_count,
      suggested_round_no: null,
      current_target: week
        ? {
            week_id: week.week_id,
            week_no: week.week_no,
            activity_week_no: week.activity_week_nos.adv,
            round_no: null,
            is_closed: week.is_closed,
            // shortcut: ADV 제출은 아직 옛 경로라 상태가 없다. ATT-68·69로 옮길 때 채운다.
            submission_status: null,
            can_submit: isOpen,
            blocked_reason: isOpen ? null : 'LEADER_ENTRY_NOT_OPEN',
          }
        : null,
    };
  });
}

studyAttendanceRoutes.push({
  method: 'GET',
  pattern: `${BASE}/leader/groups`,
  summary: 'ATT-67 HOST 담당 그룹 목록(ADV 팀 → 스터디)',
  handler: ({ db }) => {
    const actor = requireAny(
      db,
      'ATTENDANCE_STUDY_ENTRY_OWN_GROUP_READ',
      'ATTENDANCE_ADV_ENTRY_OWN_GROUP_READ',
    );
    const today = todayKst();
    const groups = queryAll<{ id: number; season_name: string }>(
      db,
      `
      SELECT g.id,s.name AS season_name FROM activity_group g
      JOIN activity_season s ON s.id=g.activity_season_id
      WHERE g.deleted_at IS NULL AND g.group_type='STUDY' AND s.status='ACTIVE'
        AND (? OR g.id IN (SELECT l.current_group_id FROM admin_group_leader l
          JOIN member_enrollment e ON e.id=l.enrollment_id WHERE e.member_id=?))
      ORDER BY g.name,g.id`,
      [isFullAccessAccount(actor) ? 1 : 0, actor.member_id],
    );
    return ok([
      ...leaderAdvGroupsOf(db, actor),
      ...groups.map(({ id, season_name }) => {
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
                  activity_week_no: week.activity_week_no,
                  round_no: round.round_no,
                  is_closed: week.end_date < today,
                  submission_status: status,
                  can_submit: blockedReason === null,
                  blocked_reason: blockedReason,
                }
              : null,
        };
      }),
    ]);
  },
});

studyAttendanceRoutes.push({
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
      created_at: string;
    }>(
      db,
      `
      SELECT id AS evidence_id,submission_id,evidence_type,content_type,file_size,s3_key AS url,replaced_at IS NULL AS is_current,created_at
      FROM submission_evidence WHERE id=? AND submission_id=?`,
      [pathId(params.evidenceId), saved.id],
    )[0];
    if (!evidence) throw new ApiError(404, 'EVIDENCE_NOT_FOUND', '증빙을 찾을 수 없습니다.');
    if (isEvidenceExpired(evidence.created_at))
      throw new ApiError(410, 'EVIDENCE_EXPIRED', '보관 기간이 지나 파일을 볼 수 없습니다.');
    return ok({
      evidence_id: evidence.evidence_id,
      submission_id: evidence.submission_id,
      evidence_type: evidence.evidence_type,
      content_type: evidence.content_type,
      file_size: evidence.file_size,
      url: evidence.url,
      is_current: !!evidence.is_current,
      url_expires_at: kstIso(Date.now() + EVIDENCE_URL_TTL_MS),
    });
  },
});

function submissionActor(snapshot: string | null): { admin_id: number; name: string } | null {
  return snapshot === null ? null : (JSON.parse(snapshot) as { admin_id: number; name: string });
}
