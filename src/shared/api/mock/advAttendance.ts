/**
 * ADV 출결의 조회와 판정. 출석부(ATT-41·42), 팀장 입력(ATT-67~69), 제출 검토(ATT-44·46)가 같이 쓴다.
 * 그룹 id는 activity_group.id, 회원은 등록 id(member_enrollment.id)로 다룬다.
 */
import type { Database } from 'sql.js';

import type {
  AdvEditBlockedReason,
  AdvMember,
  AdvStatus,
  AdvSubmissionStatus,
} from '@/entities/attendance/api/advAttendanceApi';
import type {
  AdvLeaderBlockedReason,
  AdvLeaderStatus,
  AdvLeaderTarget,
} from '@/entities/attendance/api/advLeaderApi';
import type { Track } from '@/entities/track/model/track';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import type { StoredRecord } from './attendanceCells';
import { ApiError } from './router';
import {
  activityWeekNosOf,
  firstWeeksOf,
  type SeasonRow,
  weekOfDate,
  type WeekRow,
  weekRowsOf,
} from './seasonQueries';

/** 팀장이 낼 수 있는 상태(ATT-68·69). */
export const ADV_LEADER_STATUSES: readonly AdvLeaderStatus[] = [
  'PRESENT',
  'LATE',
  'EARLY_LEAVE',
  'EXCUSED_ABSENCE',
  'REMOTE',
  'UNEXCUSED_LATE',
  'UNEXCUSED_ABSENCE',
];
/** 운영지원팀이 고를 수 있는 상태(ATT-41·42). */
export const ADV_STATUSES: readonly AdvStatus[] = [
  'PRESENT',
  'LATE',
  'EARLY_LEAVE',
  'EXCUSED_ABSENCE',
  'APPROVED_ABSENCE',
  'REMOTE',
  'UNEXCUSED_LATE',
  'UNEXCUSED_ABSENCE',
];

export const ADV_BLOCKED_MESSAGES: Readonly<
  Record<AdvEditBlockedReason | AdvLeaderBlockedReason, string>
> = {
  SEASON_ARCHIVED: '종료된 반기는 수정할 수 없습니다.',
  SEASON_NOT_ACTIVE: '진행 중인 반기에서만 입력할 수 있습니다.',
  SUBMISSION_PENDING: '승인 대기 중인 제출이 있습니다. 먼저 검토해 주세요.',
  LEADER_ENTRY_NOT_OPEN: '팀장 입력이 시작되기 전 주차입니다.',
  WEEK_NOT_STARTED: '아직 시작하지 않은 주차입니다.',
  SUBMISSION_ALREADY_CONFIRMED: '이미 승인된 제출은 다시 낼 수 없습니다.',
};

export interface AdvTeamRow extends Record<string, unknown> {
  id: number;
  activity_season_id: number;
  name: string;
  track: Track;
}

/** 팀원. shortcut: 임시 DB에는 휴동 칸이 없어 모두 휴동 아님으로 둔다. 칸이 생기면 채운다. */
export function advMembersOf(db: Database, groupId: number): AdvMember[] {
  return queryAll<Omit<AdvMember, 'is_on_leave'>>(
    db,
    `SELECT e.id AS enrollment_id, u.id AS member_id, u.name, u.name_suffix, u.term,
            CASE WHEN e.parallel_track = g.track THEN e.parallel_quit_on END AS parallel_quit_on
       FROM group_membership gm JOIN activity_group g ON g.id = gm.group_id
       JOIN member_enrollment e ON e.id = gm.enrollment_id AND e.deleted_at IS NULL
       JOIN member u ON u.id = e.member_id
      WHERE gm.group_id = ? ORDER BY u.term DESC, u.name, u.name_suffix, e.id`,
    [groupId],
  ).map((row) => ({ ...row, is_on_leave: false }));
}

/** 그 주차의 출결 대상인지. 병행 포기일이 든 주차부터는 대상이 아니다. */
export const isAdvTarget = (member: AdvMember, week: WeekRow): boolean =>
  !member.is_on_leave &&
  (member.parallel_quit_on === null || week.end_date < member.parallel_quit_on);

/** 반기의 ADV 주차 판정. */
export interface AdvSchedule {
  weeks: WeekRow[];
  /** ADV 1주차가 든 공통 주차 번호 */
  firstWeekNo: number;
  activityNoOf: (week: WeekRow) => number | null;
  isLeaderEntry: (week: WeekRow) => boolean;
}

export function advScheduleOf(db: Database, season: SeasonRow): AdvSchedule {
  const weeks = weekRowsOf(db, season.id);
  const first = firstWeeksOf(season, weeks);
  const firstWeekNo = weekOfDate(weeks, season.adv_start_on)?.week_no ?? Infinity;
  const activityNoOf = (week: WeekRow) =>
    week.week_no < firstWeekNo ? null : activityWeekNosOf(first, week, weeks).adv;
  const entryNo = season.adv_leader_entry_from_week_no;
  return {
    weeks,
    firstWeekNo,
    activityNoOf,
    // 휴강 주차는 번호가 없어 바로 앞 ADV 활동 주차의 번호로 정한다.
    isLeaderEntry: (week) => {
      const lastNo = weeks
        .filter((item) => item.week_no <= week.week_no)
        .map(activityNoOf)
        .filter((no) => no !== null)
        .at(-1);
      return entryNo !== null && lastNo !== undefined && lastNo >= entryNo;
    },
  };
}

/**
 * 마감이 지나도록 팀장이 내지 않은 주차인지. 직접 입력 주차, 휴강, 승인 대기, 팀을 만들기 전에 끝난 주차는 아니다.
 * 출석부(ATT-41), 점수(ATT-72), 출결 종합(ATT-79)이 같이 쓴다. 기록이 있거나 출결 대상이 아닌 팀원은 부르는 쪽에서 뺀다.
 */
// shortcut: 백엔드와 다르게 마감 뒤 미제출을 결석으로 계산하지 않음, 백엔드가 같은 기획으로 바뀌면 이 주석을 지움
export const isAdvWeekMissing = (
  schedule: AdvSchedule,
  week: WeekRow,
  submission: AdvSubmissionRow | undefined,
  teamCreatedOn: string,
  today: string = todayKst(),
): boolean =>
  week.is_void === 0 &&
  week.end_date < today &&
  week.end_date >= teamCreatedOn &&
  submission?.status !== 'PENDING' &&
  schedule.isLeaderEntry(week);

export interface AdvSubmissionRow extends Record<string, unknown> {
  id: number;
  group_id: number;
  week_id: number;
  status: AdvSubmissionStatus;
  version: number;
  submitted_at: string;
}

const SUBMISSION_SELECT = `SELECT s.id, s.group_id, s.week_id, s.status, s.version, s.submitted_at
   FROM attendance_submission s`;

export const advSubmissionOf = (
  db: Database,
  groupId: number,
  weekId: number,
): AdvSubmissionRow | undefined =>
  queryAll<AdvSubmissionRow>(
    db,
    `${SUBMISSION_SELECT} WHERE s.group_id = ? AND s.week_id = ? AND s.round_no IS NULL`,
    [groupId, weekId],
  )[0];

const advSessionIdOf = (db: Database, groupId: number, weekId: number): number | undefined =>
  queryAll<{ id: number }>(
    db,
    "SELECT id FROM attendance_session WHERE activity_type = 'ADV' AND group_id = ? AND week_id = ?",
    [groupId, weekId],
  )[0]?.id;

/** 출석부를 찾고, 없으면 만든다. */
export function ensureAdvSession(db: Database, team: AdvTeamRow, weekId: number): number {
  execute(
    db,
    `INSERT INTO attendance_session (activity_season_id, activity_type, week_id, group_id)
     VALUES (?, 'ADV', ?, ?) ON CONFLICT DO NOTHING`,
    [team.activity_season_id, weekId, team.id],
  );
  const id = advSessionIdOf(db, team.id, weekId);
  if (id === undefined) throw new Error(`ADV 출석부를 만들지 못했습니다: ${weekId}, ${team.id}`);
  return id;
}

/** 팀 하나의 한 주차. */
interface AdvTeamWeek {
  sessionId: number | null;
  /** 등록 id → 기록 */
  records: Map<number, StoredRecord<AdvStatus>>;
  submission: AdvSubmissionRow | undefined;
}

const teamWeekKey = (groupId: number, weekId: number) => `${groupId}:${weekId}`;

/** 반기의 ADV 출석부와 제출을 한 번에 읽어, 팀과 주차로 찾는 함수를 준다. */
export function loadAdvTeamWeeks(
  db: Database,
  seasonId: number,
): (groupId: number, weekId: number) => AdvTeamWeek {
  const table = new Map<string, AdvTeamWeek>();
  for (const row of queryAll<
    Partial<StoredRecord<AdvStatus>> & {
      session_id: number;
      group_id: number;
      week_id: number;
      enrollment_id: number | null;
    }
  >(
    db,
    `SELECT s.id AS session_id, s.group_id, s.week_id, r.enrollment_id, r.id AS record_id, r.status,
            r.modifier, r.source, r.recorded_by, r.version
       FROM attendance_session s LEFT JOIN attendance_record r ON r.session_id = s.id
      WHERE s.activity_type = 'ADV' AND s.activity_season_id = ?`,
    [seasonId],
  )) {
    const key = teamWeekKey(row.group_id, row.week_id);
    const item = table.get(key) ?? {
      sessionId: row.session_id,
      records: new Map<number, StoredRecord<AdvStatus>>(),
      submission: undefined,
    };
    if (row.enrollment_id !== null)
      item.records.set(row.enrollment_id, row as StoredRecord<AdvStatus>);
    table.set(key, item);
  }
  for (const submission of queryAll<AdvSubmissionRow>(
    db,
    `${SUBMISSION_SELECT} JOIN activity_group g ON g.id = s.group_id
      WHERE g.activity_season_id = ? AND s.round_no IS NULL`,
    [seasonId],
  )) {
    const key = teamWeekKey(submission.group_id, submission.week_id);
    const item = table.get(key) ?? { sessionId: null, records: new Map(), submission: undefined };
    table.set(key, { ...item, submission });
  }
  return (groupId, weekId) =>
    table.get(teamWeekKey(groupId, weekId)) ?? {
      sessionId: null,
      records: new Map(),
      submission: undefined,
    };
}

/** 한 명이라도 비대면이면 팀 비대면이다. */
export const isTeamRemote = (records: ReadonlyMap<number, StoredRecord<AdvStatus>>): boolean =>
  [...records.values()].some((record) => record.status === 'REMOTE');

/** 직접 입력을 막는 이유. 미래 주차와 휴강 주차는 막지 않는다. */
export function directEditBlockedReason(
  season: SeasonRow,
  submission: AdvSubmissionRow | undefined,
): AdvEditBlockedReason | null {
  if (season.status === 'ARCHIVED') return 'SEASON_ARCHIVED';
  if (season.status !== 'ACTIVE') return 'SEASON_NOT_ACTIVE';
  return submission?.status === 'PENDING' ? 'SUBMISSION_PENDING' : null;
}

/** 팀장 제출을 막는 이유. 마감 뒤에도 낼 수 있고, 그때는 지각 제출이다. */
export function leaderBlockedReason(
  schedule: AdvSchedule,
  week: WeekRow,
  submission: AdvSubmissionRow | undefined,
): AdvLeaderBlockedReason | null {
  if (!schedule.isLeaderEntry(week)) return 'LEADER_ENTRY_NOT_OPEN';
  if (week.start_date > todayKst()) return 'WEEK_NOT_STARTED';
  return submission?.status === 'CONFIRMED' ? 'SUBMISSION_ALREADY_CONFIRMED' : null;
}

export const advBlockedError = (reason: keyof typeof ADV_BLOCKED_MESSAGES) =>
  new ApiError(409, reason, ADV_BLOCKED_MESSAGES[reason]);

/** ATT-67 ADV 팀의 이번 주. 이번 주가 반기 주차가 아니면 null이다. */
export function advCurrentTargetOf(
  db: Database,
  season: SeasonRow,
  groupId: number,
): AdvLeaderTarget | null {
  const schedule = advScheduleOf(db, season);
  const week = weekOfDate(schedule.weeks, todayKst());
  if (!week) return null;
  const submission = advSubmissionOf(db, groupId, week.id);
  const blocked = leaderBlockedReason(schedule, week, submission);
  return {
    week_id: week.id,
    week_no: week.week_no,
    activity_week_no: schedule.activityNoOf(week),
    round_no: null,
    is_closed: false,
    submission_status: submission?.status ?? null,
    can_submit: blocked === null,
    blocked_reason: blocked,
  };
}
