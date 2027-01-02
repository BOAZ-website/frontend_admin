/** 임시 DB의 ADV, BASE 출결 칸과 회원 이력 쓰기. */
import type { Database } from 'sql.js';

import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { execute, queryAll } from '@/shared/db/createDatabase';

interface AttendanceRecordWrite {
  teamId: string;
  weekId: string;
  memberId: string;
  subType: string;
  status: AttendanceStatus;
  /** undefined면 기존 비고를 유지한다. */
  memo: string | null | undefined;
}

/** 출결 한 칸을 저장한다. 있으면 고치고 없으면 만든다. */
export function saveAttendanceRecord(db: Database, write: AttendanceRecordWrite): void {
  const key = [write.teamId, write.weekId, write.memberId, write.subType];
  const where = 'WHERE team_id = ? AND week_id = ? AND member_id = ? AND sub_type = ?';
  if (queryAll(db, `SELECT 1 FROM attendance_records ${where}`, key).length === 0) {
    execute(
      db,
      `INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status, memo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [...key, write.status, write.memo ?? null],
    );
    return;
  }
  execute(
    db,
    `UPDATE attendance_records SET status = ?, memo = CASE WHEN ? THEN ? ELSE memo END ${where}`,
    [write.status, write.memo === undefined ? 0 : 1, write.memo ?? null, ...key],
  );
}

/**
 * 회원의 기수·부문별 이력(member_history) 행 id. 이미 있으면 그 행을 쓰고, 없으면 만든다.
 * member_history는 (member_id, term, track)이 유일하므로 id를 새로 지어 넣으면 시드 행과 충돌한다.
 */
export function ensureMemberProfile(
  db: Database,
  userId: number,
  term: number,
  track: string,
  name: string,
): string {
  const existing = queryAll<{ id: string }>(
    db,
    'SELECT id FROM member_history WHERE member_id = ? AND term = ? AND track = ?',
    [userId, term, track],
  )[0];
  if (existing) return existing.id;
  const id = `member_${userId}_${term}_${track}`;
  execute(
    db,
    'INSERT INTO member_history (id, member_id, term, track, name) VALUES (?, ?, ?, ?, ?)',
    [id, userId, term, track, name],
  );
  return id;
}
