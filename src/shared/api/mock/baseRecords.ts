import type { Database } from 'sql.js';

import type { OverviewStatus } from '@/entities/attendance/model/attendanceOverviewDto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import type { PeriodTypeValue } from '@/entities/cohort/model/seasonDto';
import { queryAll } from '@/shared/db/createDatabase';

type BaseRecordStatus = Exclude<OverviewStatus, 'ABSENT_STUDY'>;

/** ERD 출결 상태를 화면 상태로 바꾼다. BASE와 ADV가 함께 쓴다. */
export const STATUS_OF: Record<BaseRecordStatus, AttendanceStatus> = {
  PRESENT: 'present',
  LATE: 'late',
  EARLY_LEAVE: 'earlyLeave',
  EXCUSED_ABSENCE: 'absent',
  APPROVED_ABSENCE: 'excusedAbsent',
  REMOTE: 'remote',
  UNEXCUSED_LATE: 'unexcusedLate',
  UNEXCUSED_ABSENCE: 'unexcusedAbsent',
};

interface SessionRow extends Record<string, unknown> {
  id: number;
  track: string;
  week_no: number;
  period_type: PeriodTypeValue;
  is_void: number;
  end_date: string;
}

/** 공통 주차, 부문별 BASE 출석부. statuses는 회원 id → 출결 상태이고, 기록이 없는 회원은 없다. */
export interface BaseSession extends SessionRow {
  statuses: ReadonlyMap<number, AttendanceStatus>;
}

/** 반기의 BASE 출석부를 공통 주차 순서로 읽는다. 점수(ATT-72)와 출결 종합(ATT-79)이 함께 쓴다. */
export function loadBaseSessions(db: Database, seasonId: number): BaseSession[] {
  const records = queryAll<{ session_id: number; member_id: number; status: BaseRecordStatus }>(
    db,
    `SELECT r.session_id, e.member_id, r.status
       FROM attendance_record r
       JOIN attendance_session s ON s.id = r.session_id
       JOIN member_enrollment e ON e.id = r.enrollment_id
      WHERE s.activity_type = 'BASE' AND s.activity_season_id = ?`,
    [seasonId],
  );
  return queryAll<SessionRow>(
    db,
    `SELECT s.id, s.track, w.week_no, p.period_type, w.is_void, w.end_date
       FROM attendance_session s
       JOIN season_week w ON w.id = s.week_id
       JOIN season_period p ON p.id = w.period_id
      WHERE s.activity_type = 'BASE' AND s.activity_season_id = ?
      ORDER BY w.week_no`,
    [seasonId],
  ).map((session) => ({
    ...session,
    statuses: new Map(
      records
        .filter((record) => record.session_id === session.id)
        .map((record) => [record.member_id, STATUS_OF[record.status]]),
    ),
  }));
}

/** 회원의 BASE 기록이 있는 부문. */
export const recordedBaseTracks = (
  sessions: readonly BaseSession[],
  memberId: number,
): ReadonlySet<string> =>
  new Set(sessions.filter((item) => item.statuses.has(memberId)).map((item) => item.track));

/** 점수에 넣을 회원의 한 부문 주차(ATT-72). quitOn은 병행 부문일 때만 준다. */
export const countedBaseWeeks = (
  sessions: readonly BaseSession[],
  track: string,
  memberId: number,
  quitOn: string | null,
  today: string,
): { weekNo: number; status: AttendanceStatus | null; isClosed: boolean }[] =>
  sessions.flatMap((session) => {
    if (session.track !== track || session.is_void || isAfterParallelQuit(session.end_date, quitOn))
      return [];
    const status = session.statuses.get(memberId) ?? null;
    const isClosed = session.end_date < today;
    return status || isClosed ? [{ weekNo: session.week_no, status, isClosed }] : [];
  });

/**
 * 포기일부터는 병행 부문 출결을 세지 않는다(ATT-72).
 * shortcut: 세션에 날짜가 없어 주차로 가른다. 포기일이 든 주차부터 뺀다. 세션 날짜가 생기면 날짜로 비교한다.
 */
export const isAfterParallelQuit = (
  weekEndDate: string | undefined,
  quitOn: string | null,
): boolean => quitOn !== null && weekEndDate !== undefined && weekEndDate >= quitOn;
