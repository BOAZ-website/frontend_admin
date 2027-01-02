/**
 * 출결 칸(회원 한 명의 한 주차)의 요청 확인, 판정, 저장. BASE(ATT-37·38)와 ADV(ATT-41·42·46·85·86)가 같이 쓴다.
 * 고를 수 있는 상태(allowed)만 활동마다 다르다.
 */
import type { Database } from 'sql.js';

import {
  REASON_MAX_LENGTH,
  REASON_MIN_LETTERS,
  reasonLetterCount,
} from '@/entities/attendance/model/reason';
import { execute, queryAll } from '@/shared/db/createDatabase';

import { ApiError } from './router';
import { readBody, rejectUnknownFields } from './validate';

/** 백엔드가 아는 출결 상태 전체. 이 밖의 글자는 칸이 아니라 요청 전체를 400으로 거절한다. */
const KNOWN_STATUSES: readonly string[] = [
  'PRESENT',
  'LATE',
  'EARLY_LEAVE',
  'EXCUSED_ABSENCE',
  'APPROVED_ABSENCE',
  'REMOTE',
  'UNEXCUSED_LATE',
  'UNEXCUSED_ABSENCE',
  'ABSENT_STUDY',
];

interface CellRecord<S extends string> {
  record_id: number;
  status: S;
  source: 'DIRECT' | 'SUBMISSION';
  version: number;
}

export interface StoredRecord<S extends string> extends CellRecord<S> {
  modifier: string | null;
  recorded_by: number | null;
}

interface CellResult<S extends string> {
  enrollment_id: number;
  result: 'CREATED' | 'UPDATED' | 'DELETED' | 'UNCHANGED' | 'CONFLICT' | 'INVALID';
  error_code: 'INVALID_INPUT_VALUE' | 'OPTIMISTIC_LOCK_CONFLICT' | null;
  record: CellRecord<S> | null;
}

export interface CellInput {
  enrollment_id: number;
  status: string | null | undefined;
  record_id: number | null | undefined;
  version: number | null | undefined;
  reason: string | null;
}

const invalidBody = () => new ApiError(400, 'INVALID_INPUT_VALUE', '입력값이 올바르지 않습니다.');

/** 출석부 하나의 기록. 등록 id → 기록. */
export function recordsOf<S extends string>(
  db: Database,
  sessionId: number,
): Map<number, StoredRecord<S>> {
  const rows = queryAll<StoredRecord<S> & Record<string, unknown> & { enrollment_id: number }>(
    db,
    `SELECT enrollment_id, id AS record_id, status, modifier, source, recorded_by, version
       FROM attendance_record WHERE session_id = ? AND enrollment_id IS NOT NULL`,
    [sessionId],
  );
  return new Map(rows.map((row) => [row.enrollment_id, row]));
}

/** 출석부 하나에서 칸마다 가장 최근 변경 이력의 사유. 등록 id → 사유. 지운 칸도 마지막 사유를 준다. */
export function lastReasonsOf(db: Database, sessionId: number): Map<number, string | null> {
  const rows = queryAll<{ enrollment_id: number; reason: string | null }>(
    db,
    `SELECT enrollment_id, reason FROM attendance_record_history
      WHERE id IN (SELECT MAX(id) FROM attendance_record_history WHERE session_id = ? GROUP BY enrollment_id)`,
    [sessionId],
  );
  return new Map(rows.map((row) => [row.enrollment_id, row.reason]));
}

export const toRecord = <S extends string>(
  record: StoredRecord<S> | undefined,
): CellRecord<S> | null =>
  record
    ? {
        record_id: record.record_id,
        status: record.status,
        source: record.source,
        version: record.version,
      }
    : null;

/** 주차 하나의 출결 집계. 명단에 없는 회원의 기록은 세지 않는다. */
export function summaryOf<S extends string>(
  roster: readonly { enrollment_id: number }[],
  records: ReadonlyMap<number, Pick<StoredRecord<S>, 'status'>>,
  allowed: readonly S[],
) {
  const statuses = roster.flatMap((row) => records.get(row.enrollment_id)?.status ?? []);
  return {
    total_count: roster.length,
    recorded_count: statuses.length,
    unrecorded_count: roster.length - statuses.length,
    status_counts: allowed
      .map((status) => ({ status, count: statuses.filter((item) => item === status).length }))
      .filter((item) => item.count > 0),
  };
}

export function requiredId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw invalidBody();
  return value;
}

const nullableId = (value: unknown): number | null | undefined =>
  value === undefined || value === null ? value : requiredId(value);

export function parseCell(value: unknown): CellInput {
  const cell = readBody(value);
  rejectUnknownFields(cell, ['enrollment_id', 'status', 'reason', 'record_id', 'version']);
  const { status, reason = null } = cell;
  if (
    status !== undefined &&
    status !== null &&
    !(typeof status === 'string' && KNOWN_STATUSES.includes(status))
  )
    throw invalidBody();
  if (reason !== null && typeof reason !== 'string') throw invalidBody();
  return {
    enrollment_id: requiredId(cell.enrollment_id),
    status,
    record_id: nullableId(cell.record_id),
    version: nullableId(cell.version),
    reason,
  };
}

/** 칸이 없거나 같은 회원이 두 번 있으면 400이다. */
export function assertCellList(cells: readonly CellInput[]): void {
  if (cells.length === 0 || new Set(cells.map((cell) => cell.enrollment_id)).size !== cells.length)
    throw invalidBody();
}

const snapshotOf = (record: StoredRecord<string> | undefined): string | null =>
  record
    ? JSON.stringify({
        status: record.status,
        modifier: record.modifier,
        source: record.source,
        recorded_by: record.recorded_by,
        version: record.version,
      })
    : null;

/** 바뀐 칸 하나의 변경 이력을 남긴다. */
export function insertHistory(
  db: Database,
  entry: {
    sessionId: number;
    enrollmentId: number;
    before: StoredRecord<string> | undefined;
    after: StoredRecord<string> | undefined;
    reason: string | null;
    actorId: number;
  },
): void {
  const { sessionId, enrollmentId, before, after, reason, actorId } = entry;
  execute(
    db,
    `INSERT INTO attendance_record_history
       (record_id, session_id, enrollment_id, action, before_json, after_json, reason, actor_admin_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      before?.record_id ?? after?.record_id ?? null,
      sessionId,
      enrollmentId,
      !after ? 'DELETE' : before ? 'UPDATE' : 'CREATE',
      snapshotOf(before),
      snapshotOf(after),
      reason,
      actorId,
    ],
  );
}

/** 직접 입력 칸 하나를 판정하고 저장한다. */
export function writeCell<S extends string>(
  db: Database,
  target: {
    sessionId: number;
    /** 명단에 있고 입력할 수 있는 회원인지 */
    isEditable: boolean;
    cell: CellInput;
    actorId: number;
    allowed: readonly S[];
  },
): CellResult<S> {
  const { sessionId, isEditable, cell, actorId, allowed } = target;
  const { enrollment_id, status, record_id, version, reason } = cell;
  const before = recordsOf<S>(db, sessionId).get(enrollment_id);
  const result = (
    outcome: CellResult<S>['result'],
    error_code: CellResult<S>['error_code'],
    record: StoredRecord<S> | undefined,
  ): CellResult<S> => ({ enrollment_id, result: outcome, error_code, record: toRecord(record) });

  if (
    !isEditable ||
    status === undefined ||
    (status !== null && !allowed.some((item) => item === status)) ||
    record_id === undefined ||
    version === undefined ||
    (record_id === null) !== (version === null) ||
    (reason !== null && [...reason].length > REASON_MAX_LENGTH)
  )
    return result('INVALID', 'INVALID_INPUT_VALUE', undefined);
  if (record_id !== (before?.record_id ?? null) || version !== (before?.version ?? null))
    return result('CONFLICT', 'OPTIMISTIC_LOCK_CONFLICT', before);
  if (status === (before?.status ?? null)) return result('UNCHANGED', null, before);
  if (before && reasonLetterCount(reason ?? '') < REASON_MIN_LETTERS)
    return result('INVALID', 'INVALID_INPUT_VALUE', before);

  if (status === null)
    execute(db, 'DELETE FROM attendance_record WHERE id = ?', [before?.record_id ?? null]);
  else if (before)
    execute(
      db,
      `UPDATE attendance_record
          SET status = ?, source = 'DIRECT', recorded_by = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`,
      [status, actorId, before.record_id],
    );
  else
    execute(
      db,
      `INSERT INTO attendance_record (session_id, enrollment_id, status, source, recorded_by, updated_at)
       VALUES (?, ?, ?, 'DIRECT', ?, CURRENT_TIMESTAMP)`,
      [sessionId, enrollment_id, status, actorId],
    );
  const after = recordsOf<S>(db, sessionId).get(enrollment_id);
  insertHistory(db, {
    sessionId,
    enrollmentId: enrollment_id,
    before,
    after,
    reason: before ? (reason?.trim() ?? null) : null,
    actorId,
  });
  return result(!after ? 'DELETED' : before ? 'UPDATED' : 'CREATED', null, after);
}
