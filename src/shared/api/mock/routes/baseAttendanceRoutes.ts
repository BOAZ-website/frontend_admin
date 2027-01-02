/**
 * BASE 출석부 임시 API.
 *   GET .../base/sheet     ATT-37 출석부 조회
 *   PUT .../base/records   ATT-38 출결 저장
 */
import type { Database } from 'sql.js';

import type {
  BaseEditBlockedReason,
  BaseSheet,
  BaseStatus,
  SaveBaseRecordsResponse,
} from '@/entities/attendance/api/baseAttendanceApi';
import { baseTeamId } from '@/entities/study-team/model/db';
import { isTrack, type Track } from '@/entities/track/model/track';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import {
  assertCellList,
  type CellInput,
  parseCell,
  recordsOf,
  requiredId,
  type StoredRecord,
  summaryOf,
  toRecord,
  writeCell,
} from '../attendanceCells';
import { ApiError, type MockRoute } from '../router';
import {
  activityWeekNosOf,
  firstWeeksOf,
  periodWeekNoOf,
  type SeasonRow,
  seasonRowOrThrow,
  weekOfDate,
  type WeekRow,
  weekRowsOf,
} from '../seasonQueries';
import { idQuery, readBody, rejectUnknownFields } from '../validate';
import { requireAny } from './adminAccountRoutes';
import { seasonOfWeek } from './seasonRoutes';

const BASE = '/api/v1/admin/attendance/base';

const ALLOWED_STATUSES: readonly BaseStatus[] = [
  'PRESENT',
  'LATE',
  'EARLY_LEAVE',
  'EXCUSED_ABSENCE',
  'APPROVED_ABSENCE',
  'UNEXCUSED_LATE',
  'UNEXCUSED_ABSENCE',
];
const BLOCKED_MESSAGES: Record<BaseEditBlockedReason, string> = {
  SEASON_ARCHIVED: '종료된 반기는 수정할 수 없습니다.',
  SEASON_NOT_ACTIVE: '진행 중인 반기에서만 입력할 수 있습니다.',
  BASE_NOT_STARTED: 'BASE 활동이 시작되기 전 주차에는 출결을 입력할 수 없습니다.',
  SEASON_WEEK_VOIDED: '해당 주차는 공통 휴강으로 지정되어 출결을 입력하거나 승인할 수 없습니다.',
};

const invalidBody = () => new ApiError(400, 'INVALID_INPUT_VALUE', '입력값이 올바르지 않습니다.');
const invalidParameter = () => new ApiError(400, 'INVALID_PARAMETER', '잘못된 요청 값 입니다.');
const invalidTrack = () =>
  new ApiError(400, 'INVALID_TRACK_SELECTION', '지원 부문을 올바르게 선택해주세요.');
const invalidType = (name: string) =>
  new ApiError(400, 'INVALID_PARAMETER_TYPE', `파라미터 '${name}'의 값이 올바르지 않습니다.`);

function trackQuery(query: URLSearchParams): Track {
  const value = query.get('track');
  if (!value) throw new ApiError(400, 'MISSING_PARAMETER', '요청 파라미터가 누락되었습니다.');
  if (value === 'ALL') throw invalidTrack();
  if (!isTrack(value)) throw invalidType('track');
  return value;
}

/** BASE 시작일이 든 공통 주차 번호. */
const firstBaseWeekNo = (season: SeasonRow, weeks: readonly WeekRow[]): number =>
  weekOfDate(weeks, season.base_start_on)?.week_no ?? Infinity;

function blockedReasonOf(
  season: SeasonRow,
  week: WeekRow,
  weeks: readonly WeekRow[],
): BaseEditBlockedReason | null {
  if (season.status === 'ARCHIVED') return 'SEASON_ARCHIVED';
  if (season.status !== 'ACTIVE') return 'SEASON_NOT_ACTIVE';
  if (week.week_no < firstBaseWeekNo(season, weeks)) return 'BASE_NOT_STARTED';
  return week.is_void === 1 ? 'SEASON_WEEK_VOIDED' : null;
}

interface RosterRow extends Record<string, unknown> {
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
  is_parallel: number;
}

/** 부문의 BASE 명단. */
const rosterOf = (db: Database, seasonId: number, track: Track): RosterRow[] =>
  queryAll<RosterRow>(
    db,
    `SELECT e.id AS enrollment_id, u.id AS member_id, u.name, u.name_suffix, u.term,
            e.parallel_track IS ?2 AS is_parallel
       FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.activity_season_id = ?1 AND e.deleted_at IS NULL AND e.season_role = 'BASE'
        AND (u.track = ?2 OR e.parallel_track = ?2)
      ORDER BY is_parallel, u.term DESC, u.name, u.name_suffix`,
    [seasonId, track],
  );

interface SessionRow extends Record<string, unknown> {
  id: number;
  held_on: string | null;
}

const sessionOf = (db: Database, weekId: number, track: Track): SessionRow | undefined =>
  queryAll<SessionRow>(
    db,
    "SELECT id, held_on FROM attendance_session WHERE activity_type = 'BASE' AND week_id = ? AND track = ?",
    [weekId, track],
  )[0];

/** 그 주차의 BASE 활동 날짜. */
const plannedDateOf = (db: Database, weekId: number, track: Track): string | null =>
  queryAll<{ held_on: string }>(
    db,
    'SELECT held_on FROM base_week_dates WHERE week_id = ? AND track = ?',
    [weekId, track],
  )[0]?.held_on ?? null;

const cellKey = (sessionId: number, enrollmentId: number) => `${sessionId}:${enrollmentId}`;

/** 그 반기·부문 출석부에서 칸마다 가장 최근 변경 이력의 사유. 지운 칸도 마지막 사유를 준다. */
function lastReasonsOf(db: Database, seasonId: number, track: Track): Map<string, string | null> {
  const rows = queryAll<{ session_id: number; enrollment_id: number; reason: string | null }>(
    db,
    `SELECT session_id, enrollment_id, reason FROM attendance_record_history
      WHERE id IN (
        SELECT MAX(h.id)
          FROM attendance_record_history h JOIN attendance_session s ON s.id = h.session_id
         WHERE s.activity_type = 'BASE' AND s.activity_season_id = ? AND s.track = ?
         GROUP BY h.session_id, h.enrollment_id)`,
    [seasonId, track],
  );
  return new Map(rows.map((row) => [cellKey(row.session_id, row.enrollment_id), row.reason]));
}

function baseSheetOf(db: Database, query: URLSearchParams): BaseSheet {
  const seasonId = idQuery(query, 'season_id');
  const weekId = idQuery(query, 'week_id');
  const track = trackQuery(query);
  if (seasonId === null && weekId === null) throw invalidParameter();
  const selected = weekId === null ? null : seasonOfWeek(db, weekId);
  if (selected && seasonId !== null && selected.season.id !== seasonId) throw invalidParameter();
  const season = selected?.season ?? seasonRowOrThrow(db, Number(seasonId));

  const allWeeks = weekRowsOf(db, season.id);
  const first = {
    ...firstWeeksOf(season, allWeeks),
    base: { week_no: firstBaseWeekNo(season, allWeeks) },
  };
  const roster = rosterOf(db, season.id, track);
  const reasons = lastReasonsOf(db, season.id, track);
  const today = todayKst();
  const weeks = allWeeks
    .filter((week) => weekId === null || week.id === weekId)
    .map((week) => {
      const session = sessionOf(db, week.id, track);
      return {
        week,
        session,
        records: session
          ? recordsOf<BaseStatus>(db, session.id)
          : new Map<number, StoredRecord<BaseStatus>>(),
      };
    });
  return {
    season: { season_id: season.id, status: season.status },
    track,
    allowed_statuses: [...ALLOWED_STATUSES],
    weeks: weeks.map(({ week, session, records }) => {
      const blocked = blockedReasonOf(season, week, allWeeks);
      return {
        week_id: week.id,
        week_no: week.week_no,
        activity_week_no: activityWeekNosOf(first, week, allWeeks).base,
        period_type: week.period_type,
        period_week_no: periodWeekNoOf(allWeeks, week),
        start_date: week.start_date,
        end_date: week.end_date,
        is_void: week.is_void === 1,
        is_current: week.start_date <= today && today <= week.end_date,
        is_closed: today > week.end_date,
        session: {
          session_id: session?.id ?? null,
          held_on: session ? session.held_on : plannedDateOf(db, week.id, track),
        },
        can_edit: blocked === null,
        edit_blocked_reason: blocked,
        summary: summaryOf(roster, records, ALLOWED_STATUSES),
      };
    }),
    rows: roster.map((row) => ({
      enrollment_id: row.enrollment_id,
      member_id: row.member_id,
      name: row.name,
      name_suffix: row.name_suffix,
      term: row.term,
      is_parallel: row.is_parallel === 1,
      cells: weeks.map(({ week, session, records }) => ({
        week_id: week.id,
        record: toRecord(records.get(row.enrollment_id)),
        reason: (session && reasons.get(cellKey(session.id, row.enrollment_id))) ?? null,
      })),
    })),
  };
}

function parseRecordsBody(value: unknown): { weekId: number; track: Track; cells: CellInput[] } {
  const body = readBody(value);
  rejectUnknownFields(body, ['week_id', 'track', 'cells']);
  const weekId = requiredId(body.week_id);
  const { track } = body;
  if (typeof track !== 'string' || (track !== 'ALL' && !isTrack(track))) throw invalidBody();
  if (!Array.isArray(body.cells)) throw invalidBody();
  const cells = body.cells.map(parseCell);
  if (!isTrack(track)) throw invalidTrack();
  assertCellList(cells);
  return { weekId, track, cells };
}

function saveRecords(db: Database, body: unknown, actorId: number): SaveBaseRecordsResponse {
  const { weekId, track, cells } = parseRecordsBody(body);
  const { week, season } = seasonOfWeek(db, weekId);
  const blocked = blockedReasonOf(season, week, weekRowsOf(db, season.id));
  if (blocked) throw new ApiError(409, blocked, BLOCKED_MESSAGES[blocked]);

  const roster = rosterOf(db, season.id, track);
  execute(
    db,
    `INSERT INTO attendance_session (activity_season_id, activity_type, week_id, track, held_on)
     VALUES (?, 'BASE', ?, ?, ?) ON CONFLICT DO NOTHING`,
    [season.id, weekId, track, plannedDateOf(db, weekId, track)],
  );
  const session = sessionOf(db, weekId, track);
  if (!session) throw new Error(`BASE 출석부를 만들지 못했습니다: ${weekId}, ${track}`);
  const enrollmentIds = new Set(roster.map((row) => row.enrollment_id));
  const results = cells.map((cell) =>
    writeCell(db, {
      sessionId: session.id,
      isEditable: enrollmentIds.has(cell.enrollment_id),
      cell,
      actorId,
      allowed: ALLOWED_STATUSES,
    }),
  );
  return {
    session: { session_id: session.id, held_on: session.held_on },
    summary: summaryOf(roster, recordsOf<BaseStatus>(db, session.id), ALLOWED_STATUSES),
    results,
  };
}

export const baseAttendanceRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: `${BASE}/sheet`,
    summary: 'ATT-37 BASE 출석부 조회',
    handler: ({ db, query }) => {
      requireAny(db, 'ATTENDANCE_BASE_READ');
      return { status: 200, data: baseSheetOf(db, query) };
    },
  },
  {
    method: 'PUT',
    pattern: `${BASE}/records`,
    summary: 'ATT-38 BASE 출결 입력',
    audit: {
      action: 'ATTENDANCE_EDIT',
      targetType: 'TEAM',
      // 대상은 그 반기의 BASE 트랙이다. 요청 검사가 끝난 뒤(result가 있을 때) 본문에서 읽는다.
      targets: ({ db, body }, result) => {
        if (result === undefined) return [];
        const { weekId, track } = parseRecordsBody(body);
        return [baseTeamId(seasonOfWeek(db, weekId).season.id, track)];
      },
      detail: () => ({ group: 'BASE' }),
    },
    handler: ({ db, body }) => {
      const actor = requireAny(db, 'ATTENDANCE_BASE_WRITE');
      return { status: 200, data: saveRecords(db, body, actor.id) };
    },
  },
];
