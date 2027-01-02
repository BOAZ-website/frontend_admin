/**
 * ADV 출결의 조회와 판정. 출석부(ATT-41·42·85·86), 팀장 입력(ATT-67~69), 제출 검토(ATT-44·46)가 같이 쓴다.
 * 그룹 id는 activity_group.id, 회원은 등록 id(member_enrollment.id)로 다룬다.
 */
import type { Database } from 'sql.js';

import type {
  AdvEditBlockedReason,
  AdvMember,
  AdvStatus,
  AdvSubmissionStatus,
  AdvTrackEditBlockedReason,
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
  Record<AdvEditBlockedReason | AdvTrackEditBlockedReason | AdvLeaderBlockedReason, string>
> = {
  SEASON_ARCHIVED: '종료된 반기는 수정할 수 없습니다.',
  SEASON_NOT_ACTIVE: '진행 중인 반기에서만 입력할 수 있습니다.',
  ADV_TRACK_ENTRY_WEEK: '이 주차는 부문 출석 현황에서 입력합니다.',
  ADV_TEAM_ENTRY_WEEK: '이 주차는 팀 화면에서 입력합니다.',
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
 * 마감이 지나도록 팀장이 내지 않은 주차인지. 부문 입력 주차, 휴강, 승인 대기, 팀을 만들기 전에 끝난 주차는 아니다.
 * 출석부(ATT-41), 점수(ATT-72), 출결 종합(ATT-79)이 같이 쓴다. 기록이 있거나 출결 대상이 아닌 팀원은 부르는 쪽에서 뺀다.
 */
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

/** 팀 출석부(groupId)나 부문 출석부(track). 둘 중 하나만 쓴다. */
type AdvSheetOwner = { groupId: number } | { track: Track };

/** 출석부를 찾고, 없으면 만든다. */
export function ensureAdvSession(
  db: Database,
  seasonId: number,
  weekId: number,
  owner: AdvSheetOwner,
): number {
  const groupId = 'groupId' in owner ? owner.groupId : null;
  const track = 'track' in owner ? owner.track : null;
  execute(
    db,
    `INSERT INTO attendance_session (activity_season_id, activity_type, week_id, group_id, track)
     VALUES (?, 'ADV', ?, ?, ?) ON CONFLICT DO NOTHING`,
    [seasonId, weekId, groupId, track],
  );
  const id = queryAll<{ id: number }>(
    db,
    `SELECT id FROM attendance_session
      WHERE activity_type = 'ADV' AND week_id = ? AND group_id IS ? AND track IS ?`,
    [weekId, groupId, track],
  )[0]?.id;
  if (id === undefined)
    throw new Error(`ADV 출석부를 만들지 못했습니다: ${weekId}, ${groupId ?? track}`);
  return id;
}

/** 출석부 하나. 아직 입력한 적이 없으면 sessionId가 null이다. */
interface AdvSheetRecords {
  sessionId: number | null;
  /** 등록 id → 기록 */
  records: Map<number, StoredRecord<AdvStatus>>;
}

/** 팀 하나의 한 주차. 부문 입력 주차면 부문 출석부에서 지금 팀원의 기록만 담는다. */
interface AdvTeamWeek extends AdvSheetRecords {
  submission: AdvSubmissionRow | undefined;
}

const sheetKey = (weekId: number, owner: number | Track) => `${weekId}:${owner}`;

/** 반기의 ADV 출석부와 제출을 한 번에 읽어, 부문이나 팀과 주차로 찾는 함수를 준다. */
export function loadAdvSheets(
  db: Database,
  seasonId: number,
  schedule: AdvSchedule,
): {
  trackWeekOf: (track: Track, weekId: number) => AdvSheetRecords;
  teamWeekOf: (groupId: number, weekId: number) => AdvTeamWeek;
} {
  const sheets = new Map<string, AdvSheetRecords>();
  for (const row of queryAll<
    Partial<StoredRecord<AdvStatus>> & {
      session_id: number;
      group_id: number | null;
      track: Track;
      week_id: number;
      enrollment_id: number | null;
    }
  >(
    db,
    `SELECT s.id AS session_id, s.group_id, s.track, s.week_id, r.enrollment_id, r.id AS record_id, r.status,
            r.modifier, r.source, r.recorded_by, r.version
       FROM attendance_session s LEFT JOIN attendance_record r ON r.session_id = s.id
      WHERE s.activity_type = 'ADV' AND s.activity_season_id = ?`,
    [seasonId],
  )) {
    const key = sheetKey(row.week_id, row.group_id ?? row.track);
    const sheet = sheets.get(key) ?? { sessionId: row.session_id, records: new Map() };
    if (row.enrollment_id !== null)
      sheet.records.set(row.enrollment_id, row as StoredRecord<AdvStatus>);
    sheets.set(key, sheet);
  }
  const submissions = new Map(
    queryAll<AdvSubmissionRow>(
      db,
      `${SUBMISSION_SELECT} JOIN activity_group g ON g.id = s.group_id
        WHERE g.activity_season_id = ? AND s.round_no IS NULL`,
      [seasonId],
    ).map((row) => [sheetKey(row.week_id, row.group_id), row]),
  );
  const teams = new Map<number, { track: Track; enrollmentIds: Set<number> }>();
  for (const row of queryAll<{ group_id: number; track: Track; enrollment_id: number }>(
    db,
    `SELECT gm.group_id, g.track, gm.enrollment_id
       FROM group_membership gm JOIN activity_group g ON g.id = gm.group_id
      WHERE g.activity_season_id = ? AND g.group_type = 'ADV_TEAM'`,
    [seasonId],
  )) {
    const team = teams.get(row.group_id) ?? { track: row.track, enrollmentIds: new Set() };
    team.enrollmentIds.add(row.enrollment_id);
    teams.set(row.group_id, team);
  }
  const leaderWeekIds = new Set(
    schedule.weeks.filter(schedule.isLeaderEntry).map((week) => week.id),
  );

  const sheetOf = (owner: number | Track, weekId: number): AdvSheetRecords =>
    sheets.get(sheetKey(weekId, owner)) ?? { sessionId: null, records: new Map() };
  const recordsOfTeam = (groupId: number, weekId: number): AdvSheetRecords => {
    if (leaderWeekIds.has(weekId)) return sheetOf(groupId, weekId);
    const team = teams.get(groupId);
    if (!team) return { sessionId: null, records: new Map() };
    const { sessionId, records } = sheetOf(team.track, weekId);
    return {
      sessionId,
      records: new Map([...records].filter(([id]) => team.enrollmentIds.has(id))),
    };
  };
  return {
    trackWeekOf: sheetOf,
    teamWeekOf: (groupId, weekId) => ({
      ...recordsOfTeam(groupId, weekId),
      submission: submissions.get(sheetKey(weekId, groupId)),
    }),
  };
}

/** 한 명이라도 비대면이면 팀 비대면이다. */
export const isTeamRemote = (records: ReadonlyMap<number, StoredRecord<AdvStatus>>): boolean =>
  [...records.values()].some((record) => record.status === 'REMOTE');

const seasonBlockedReason = (season: SeasonRow) => {
  if (season.status === 'ARCHIVED') return 'SEASON_ARCHIVED';
  return season.status === 'ACTIVE' ? null : 'SEASON_NOT_ACTIVE';
};

/** 팀 화면의 직접 입력을 막는 이유. 미래 주차와 휴강 주차는 막지 않는다. */
export function directEditBlockedReason(
  season: SeasonRow,
  isLeaderEntry: boolean,
  submission: AdvSubmissionRow | undefined,
): AdvEditBlockedReason | null {
  const blocked = seasonBlockedReason(season);
  if (blocked) return blocked;
  if (!isLeaderEntry) return 'ADV_TRACK_ENTRY_WEEK';
  return submission?.status === 'PENDING' ? 'SUBMISSION_PENDING' : null;
}

/** 부문 입력을 막는 이유. 미래 주차와 휴강 주차는 막지 않는다. */
export const trackEditBlockedReason = (
  season: SeasonRow,
  isLeaderEntry: boolean,
): AdvTrackEditBlockedReason | null =>
  seasonBlockedReason(season) ?? (isLeaderEntry ? 'ADV_TEAM_ENTRY_WEEK' : null);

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
