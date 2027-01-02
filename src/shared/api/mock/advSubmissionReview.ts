/** ADV 제출의 상세(ATT-44)와 승인(ATT-46). 경로는 스터디와 같아 studyAttendanceRoutes.ts가 그룹 종류를 보고 부른다. */
import type { Database } from 'sql.js';

import type {
  AdvRecord,
  AdvStatus,
  AdvSubmissionDetail,
} from '@/entities/attendance/api/advAttendanceApi';
import { isValidReason } from '@/entities/attendance/model/reason';
import { execute, queryAll } from '@/shared/db/createDatabase';

import {
  advScheduleOf,
  type AdvSubmissionRow,
  type AdvTeamRow,
  ensureAdvSession,
} from './advAttendance';
import { insertHistory, recordsOf, type StoredRecord, toRecord } from './attendanceCells';
import { ApiError } from './router';
import { type SeasonRow, seasonRowOrThrow } from './seasonQueries';
import { evidenceOf, isLateSubmission, kstIso, submissionActor } from './submissionEvidence';
import type { Body } from './validate';

export interface SavedSubmission extends AdvSubmissionRow {
  round_no: number | null;
  submitted_by: number | null;
  submitted_by_snapshot: string | null;
  reviewed_by_snapshot: string | null;
  reviewed_at: string | null;
}

interface ItemRow extends Record<string, unknown> {
  item_id: number;
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  status: AdvStatus;
}

interface ReviewContext {
  season: SeasonRow;
  team: AdvTeamRow & { deleted_at: string | null };
  items: ItemRow[];
}

function contextOf(db: Database, saved: SavedSubmission): ReviewContext {
  // 삭제한 팀의 제출도 조회할 수 있어 deleted_at으로 거르지 않는다.
  const team = queryAll<ReviewContext['team']>(
    db,
    'SELECT id, activity_season_id, name, track, deleted_at FROM activity_group WHERE id = ?',
    [saved.group_id],
  )[0];
  const items = queryAll<ItemRow>(
    db,
    `SELECT i.id AS item_id, i.enrollment_id, u.id AS member_id, u.name, u.name_suffix, i.status
       FROM submission_item i JOIN member_enrollment e ON e.id = i.enrollment_id
       JOIN member u ON u.id = e.member_id
      WHERE i.submission_id = ? ORDER BY u.name, u.name_suffix, i.enrollment_id`,
    [saved.id],
  );
  return { season: seasonRowOrThrow(db, team.activity_season_id), team, items };
}

const isDirectConflict = (record: AdvRecord | null | undefined, status: AdvStatus): boolean =>
  record?.source === 'DIRECT' && record.status !== status;

function savedRecordsOf(
  db: Database,
  saved: SavedSubmission,
): Map<number, StoredRecord<AdvStatus>> {
  const session = queryAll<{ id: number }>(
    db,
    "SELECT id FROM attendance_session WHERE activity_type = 'ADV' AND group_id = ? AND week_id = ?",
    [saved.group_id, saved.week_id],
  )[0];
  return session ? recordsOf<AdvStatus>(db, session.id) : new Map();
}

export function advSubmissionDetailOf(db: Database, saved: SavedSubmission): AdvSubmissionDetail {
  const { season, team, items } = contextOf(db, saved);
  const schedule = advScheduleOf(db, season);
  const week = schedule.weeks.find((item) => item.id === saved.week_id);
  if (!week) throw new Error(`제출의 주차를 찾지 못했습니다: ${saved.id}`);
  const records = savedRecordsOf(db, saved);
  const details = items.map((item) => {
    const record = toRecord(records.get(item.enrollment_id));
    return {
      ...item,
      slot_key: 'ADV' as const,
      study_row: null,
      existing_record: record,
      has_direct_conflict: isDirectConflict(record, item.status),
    };
  });
  const isPending = saved.status === 'PENDING';
  return {
    submission_id: saved.id,
    status: saved.status,
    version: saved.version,
    is_reviewable: isPending,
    group: { group_id: team.id, name: team.name, group_type: 'ADV_TEAM', study_kind: null },
    week: {
      week_id: week.id,
      week_no: week.week_no,
      activity_week_no: schedule.activityNoOf(week),
      start_date: week.start_date,
      end_date: week.end_date,
    },
    round_no: null,
    held_on: null,
    submitted_by: submissionActor(saved.submitted_by_snapshot),
    submitted_at: kstIso(Date.parse(saved.submitted_at)),
    reviewed_by: isPending ? null : submissionActor(saved.reviewed_by_snapshot),
    reviewed_at:
      isPending || saved.reviewed_at === null ? null : kstIso(Date.parse(saved.reviewed_at)),
    is_late: isLateSubmission(saved.submitted_at, week.end_date),
    direct_conflict_count: details.filter((item) => item.has_direct_conflict).length,
    items: details,
    evidences: { photo: evidenceOf(db, saved.id).photo, pdf: null },
  };
}

function assertApprovable(
  db: Database,
  saved: SavedSubmission,
  { season, team }: ReviewContext,
  version: unknown,
): void {
  if (season.status === 'ARCHIVED')
    throw new ApiError(409, 'SEASON_ARCHIVED', '종료된 반기는 수정할 수 없습니다.');
  if (team.deleted_at !== null || saved.status !== 'PENDING')
    throw new ApiError(409, 'SUBMISSION_NOT_PENDING', '검토 대기 제출만 승인할 수 있습니다.');
  if (version !== saved.version)
    throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '제출 버전이 일치하지 않습니다.');
  if (!evidenceOf(db, saved.id).photo)
    throw new ApiError(400, 'SUBMISSION_EVIDENCE_REQUIRED', '제출 증빙이 필요합니다.');
}

/** 제출 항목 하나를 공식 기록으로 반영한다. 상태와 기록자가 모두 같으면 그대로 둔다. */
function applyItem(
  db: Database,
  target: {
    sessionId: number;
    item: ItemRow;
    submittedBy: number | null;
    reviewerId: number;
    reason: string | null;
  },
): void {
  const { sessionId, item, submittedBy, reviewerId, reason } = target;
  const before = recordsOf<AdvStatus>(db, sessionId).get(item.enrollment_id);
  if (before?.status === item.status && before.recorded_by === submittedBy) return;
  execute(
    db,
    `INSERT INTO attendance_record (session_id, enrollment_id, status, source, recorded_by, updated_at)
     VALUES (?, ?, ?, 'SUBMISSION', ?, CURRENT_TIMESTAMP)
     ON CONFLICT (session_id, enrollment_id) DO UPDATE
       SET status = excluded.status, source = excluded.source, recorded_by = excluded.recorded_by,
           updated_at = CURRENT_TIMESTAMP, version = attendance_record.version + 1`,
    [sessionId, item.enrollment_id, item.status, submittedBy],
  );
  insertHistory(db, {
    sessionId,
    enrollmentId: item.enrollment_id,
    before,
    after: recordsOf<AdvStatus>(db, sessionId).get(item.enrollment_id),
    reason: before && before.status !== item.status ? reason : null,
    actorId: reviewerId,
  });
}

export function approveAdvSubmission(
  db: Database,
  saved: SavedSubmission,
  data: Body,
  actor: { id: number; name: string },
) {
  const context = contextOf(db, saved);
  assertApprovable(db, saved, context, data.version);
  const records = savedRecordsOf(db, saved);
  const recordAt = (item: ItemRow) => records.get(item.enrollment_id);
  const overwritten = context.items.filter((item) => isDirectConflict(recordAt(item), item.status));
  if (overwritten.length > 0 && data.overwrite !== true)
    throw new ApiError(409, 'SESSION_HAS_DIRECT_RECORDS', '직접 입력 기록을 확인해 주세요.');
  // 지각 제출이라도 바뀌는 기록이 없으면 사유를 받지 않는다. 스터디와 다르다(ATT-46).
  const isChanging = context.items.some((item) => {
    const record = recordAt(item);
    return record !== undefined && record.status !== item.status;
  });
  const reason = isValidReason(data.reason) ? data.reason.trim() : null;
  if (isChanging && reason === null)
    throw new ApiError(400, 'INVALID_INPUT_VALUE', '사유를 5자 이상 200자 이하로 입력해 주세요.');

  // 같은 상태로 직접 입력한 기록은 그대로 둔다.
  const applied = context.items.filter(
    (item) => recordAt(item)?.source !== 'DIRECT' || overwritten.includes(item),
  );
  const sessionId = ensureAdvSession(db, context.season.id, saved.week_id, {
    groupId: saved.group_id,
  });
  for (const item of applied)
    applyItem(db, {
      sessionId,
      item,
      submittedBy: saved.submitted_by,
      reviewerId: actor.id,
      reason,
    });
  const reviewedAt = kstIso(Date.now());
  execute(
    db,
    "UPDATE attendance_submission SET status = 'CONFIRMED', version = version + 1, reviewed_by = ?, reviewed_at = ? WHERE id = ?",
    [actor.id, reviewedAt, saved.id],
  );
  return {
    submission_id: saved.id,
    status: 'CONFIRMED',
    version: saved.version + 1,
    reviewed_by: { admin_id: actor.id, name: actor.name },
    reviewed_at: reviewedAt,
    study_round: null,
    sessions: [{ session_id: sessionId, study_row: null }],
    applied_record_count: applied.length,
    overwritten_record_count: overwritten.length,
  };
}
