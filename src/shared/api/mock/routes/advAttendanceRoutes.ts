/**
 * ADV 출결 임시 API.
 *   GET .../adv/sheet                                        ATT-41 출석부 조회(주차 하나, 전체 주차)
 *   PUT .../adv/records                                      ATT-42 출결 직접 입력
 *   GET .../adv/track-sheet                                  ATT-85 부문 출석부 조회
 *   PUT .../adv/track-records                                ATT-86 부문 출결 입력
 *   GET .../leader/groups/:groupId/weeks/:weekId/submission  ATT-68 팀장 주차 조회
 *   PUT .../leader/groups/:groupId/weeks/:weekId/submission  ATT-69 팀장 주차 제출
 * 담당 그룹 목록(ATT-67)과 제출 검토(ATT-44~46)는 스터디와 경로가 같아 studyAttendanceRoutes.ts에 있다.
 * shortcut: 옛 경로(teamAttendanceRoutes.ts)와 옛 표는 이제 부르는 화면이 없다. 다음 작업(#372)에서 지운다.
 */
import type { Database } from 'sql.js';

import type {
  AdvDashboard,
  AdvMember,
  AdvSheetTeam,
  AdvStatus,
  AdvTrackSheet,
  AdvWeekSheet,
  SaveAdvRecordsResponse,
  SaveAdvTrackRecordsResponse,
} from '@/entities/attendance/api/advAttendanceApi';
import type {
  AdvLeaderEvidence,
  AdvLeaderStatus,
  AdvLeaderWeek,
  SubmitAdvWeekResponse,
} from '@/entities/attendance/api/advLeaderApi';
import type { Track } from '@/entities/track/model/track';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import {
  ADV_LEADER_STATUSES,
  ADV_STATUSES,
  advBlockedError,
  advMembersOf,
  type AdvSchedule,
  advScheduleOf,
  advSubmissionOf,
  type AdvTeamRow,
  directEditBlockedReason,
  ensureAdvSession,
  isAdvTarget,
  isAdvWeekMissing,
  isTeamRemote,
  leaderBlockedReason,
  loadAdvSheets,
  trackEditBlockedReason,
} from '../advAttendance';
import {
  assertCellList,
  lastReasonsOf,
  parseCell,
  recordsOf,
  requiredId,
  summaryOf,
  toRecord,
  writeCell,
} from '../attendanceCells';
import { isFullAccessAccount } from '../fullAccessAccount';
import { ApiError, type MockRoute } from '../router';
import {
  advLeaderEntryWeekOf,
  firstWeeksOf,
  periodWeekNoOf,
  type SeasonRow,
  seasonRowOrThrow,
  type WeekRow,
} from '../seasonQueries';
import {
  evidenceFilesOf,
  evidenceOf,
  isLateSubmission,
  kstIso,
  submittedAtNow,
  saveEvidences,
} from '../submissionEvidence';
import { idQuery, pathId, readBody, rejectUnknownFields } from '../validate';
import { requireAny } from './adminAccountRoutes';
import { parseTrackRecords, trackRosterOf, trackSheetQuery } from './baseAttendanceRoutes';
import { seasonOfWeek } from './seasonRoutes';

const BASE = '/api/v1/admin/attendance';
const LEADER_WEEK_PATH = `${BASE}/leader/groups/:groupId/weeks/:weekId/submission`;

const invalid = (message = '입력값이 올바르지 않습니다.') =>
  new ApiError(400, 'INVALID_INPUT_VALUE', message);

/** 출석부의 팀. created_on은 첫 팀장을 지정한 날(팀을 만든 날, 한국 날짜)이다. 저장된 시각은 UTC다. */
type SheetTeamRow = AdvTeamRow & { created_on: string };

/** 반기의 ADV 팀. 부문 → 이름 순이고 지운 팀은 뺀다. */
const teamsOf = (db: Database, seasonId: number): SheetTeamRow[] =>
  queryAll<SheetTeamRow>(
    db,
    `SELECT g.id, g.activity_season_id, g.name, g.track,
            COALESCE((SELECT date(MIN(l.assigned_at), '+9 hours') FROM admin_group_leader l
                       WHERE l.group_id = g.id), '') AS created_on
       FROM activity_group g JOIN tracks t ON t.code = g.track
      WHERE g.activity_season_id = ? AND g.group_type = 'ADV_TEAM' AND g.deleted_at IS NULL
      ORDER BY t.sort_order, g.name`,
    [seasonId],
  );

type TeamWeek = ReturnType<ReturnType<typeof loadAdvSheets>['teamWeekOf']>;

/** 칸 하나의 표시 상태. 팀장 입력 주차가 마감될 때까지 기록도 승인 대기 제출도 없으면 미제출 무단결석이다. */
function cellStateOf(
  schedule: AdvSchedule,
  team: SheetTeamRow,
  week: WeekRow,
  member: AdvMember,
  teamWeek: TeamWeek,
) {
  const status = teamWeek.records.get(member.enrollment_id)?.status ?? null;
  const isMissing =
    status === null &&
    isAdvTarget(member, week) &&
    isAdvWeekMissing(schedule, week, teamWeek.submission, team.created_on);
  return {
    status,
    effective_status: isMissing ? ('UNEXCUSED_ABSENCE' as const) : status,
    is_missing_submission: isMissing,
  };
}

function weekSheetOf(db: Database, season: SeasonRow, week: WeekRow): AdvWeekSheet {
  const schedule = advScheduleOf(db, season);
  const { weeks } = schedule;
  const { teamWeekOf } = loadAdvSheets(db, season.id, schedule);
  const isLeaderEntry = schedule.isLeaderEntry(week);
  const today = todayKst();
  const entryWeek = advLeaderEntryWeekOf(season, weeks, firstWeeksOf(season, weeks));
  const weeksSoFar = weeks.filter((item) => item.week_no <= week.week_no);

  const toTeam = (team: SheetTeamRow): AdvSheetTeam => {
    const teamWeek = teamWeekOf(team.id, week.id);
    const { records, submission, sessionId } = teamWeek;
    const reasons =
      sessionId === null ? new Map<number, string | null>() : lastReasonsOf(db, sessionId);
    const blocked = directEditBlockedReason(season, isLeaderEntry, submission);
    const members = advMembersOf(db, team.id).map((member) => {
      const { effective_status, is_missing_submission } = cellStateOf(
        schedule,
        team,
        week,
        member,
        teamWeek,
      );
      return {
        ...member,
        record: toRecord(records.get(member.enrollment_id)),
        reason: reasons.get(member.enrollment_id) ?? null,
        effective_status,
        is_missing_submission,
      };
    });
    return {
      group_id: team.id,
      name: team.name,
      track: team.track,
      activity_week_no: schedule.activityNoOf(week),
      // 부문 입력 주차에는 팀 출석부가 없다.
      session: { session_id: isLeaderEntry ? sessionId : null, held_on: null },
      submission: {
        submission_id: submission?.id ?? null,
        status: submission?.status ?? null,
        version: submission?.version ?? null,
        submitted_at: submission ? kstIso(Date.parse(submission.submitted_at)) : null,
      },
      can_direct_edit: blocked === null,
      direct_edit_blocked_reason: blocked,
      is_team_remote: isTeamRemote(records),
      team_remote_count: weeksSoFar.filter((item) =>
        isTeamRemote(teamWeekOf(team.id, item.id).records),
      ).length,
      summary: {
        ...summaryOf(members, records, ADV_STATUSES),
        missing_submission_count: members.filter((member) => member.is_missing_submission).length,
      },
      members,
    };
  };

  return {
    season: { season_id: season.id, status: season.status },
    week: {
      week_id: week.id,
      week_no: week.week_no,
      period_type: week.period_type,
      period_week_no: periodWeekNoOf(weeks, week),
      start_date: week.start_date,
      end_date: week.end_date,
      is_void: week.is_void === 1,
      is_current: week.start_date <= today && today <= week.end_date,
      is_closed: today > week.end_date,
    },
    adv_leader_entry_from_week_no: season.adv_leader_entry_from_week_no,
    adv_leader_entry_from_week: entryWeek && {
      week_id: entryWeek.week_id,
      week_no: entryWeek.week_no,
    },
    entry_mode: isLeaderEntry ? 'LEADER_SUBMISSION' : 'DIRECT',
    allowed_statuses: [...ADV_STATUSES],
    teams: teamsOf(db, season.id).map(toTeam),
  };
}

function dashboardOf(db: Database, season: SeasonRow): AdvDashboard {
  const schedule = advScheduleOf(db, season);
  const { weeks } = schedule;
  const { teamWeekOf } = loadAdvSheets(db, season.id, schedule);
  const today = todayKst();
  const cellOf = (team: SheetTeamRow, member: AdvMember, week: WeekRow) => {
    if (week.week_no < schedule.firstWeekNo)
      return {
        week_id: week.id,
        status: null,
        effective_status: null,
        is_missing_submission: false,
        submission_status: null,
      };
    const teamWeek = teamWeekOf(team.id, week.id);
    return {
      week_id: week.id,
      ...cellStateOf(schedule, team, week, member, teamWeek),
      submission_status: teamWeek.submission?.status ?? null,
    };
  };
  return {
    season: { season_id: season.id, status: season.status },
    allowed_statuses: [...ADV_STATUSES],
    weeks: weeks.map((week) => ({
      week_id: week.id,
      week_no: week.week_no,
      activity_week_no: schedule.activityNoOf(week),
      period_type: week.period_type,
      period_week_no: periodWeekNoOf(weeks, week),
      start_date: week.start_date,
      end_date: week.end_date,
      is_void: week.is_void === 1,
      is_closed: today > week.end_date,
      is_future: week.start_date > today,
    })),
    rows: teamsOf(db, season.id).flatMap((team) =>
      advMembersOf(db, team.id).map((member) => ({
        ...member,
        group_id: team.id,
        group_name: team.name,
        track: team.track,
        cells: weeks.map((week) => cellOf(team, member, week)),
      })),
    ),
  };
}

function saveRecords(db: Database, value: unknown, actorId: number): SaveAdvRecordsResponse {
  const body = readBody(value);
  rejectUnknownFields(body, ['week_id', 'group_id', 'cells']);
  const weekId = requiredId(body.week_id);
  const groupId = requiredId(body.group_id);
  if (!Array.isArray(body.cells)) throw invalid();
  const cells = body.cells.map(parseCell);
  assertCellList(cells);

  const { week, season: weekSeason } = seasonOfWeek(db, weekId);
  const team = queryAll<AdvTeamRow & { group_type: string }>(
    db,
    'SELECT id, activity_season_id, name, track, group_type FROM activity_group WHERE id = ? AND deleted_at IS NULL',
    [groupId],
  )[0];
  if (!team) throw new ApiError(404, 'GROUP_NOT_FOUND', '그룹을 찾을 수 없습니다.');
  const season = seasonRowOrThrow(db, team.activity_season_id);
  if (season.status === 'ARCHIVED') throw advBlockedError('SEASON_ARCHIVED');
  if (team.group_type !== 'ADV_TEAM' || team.activity_season_id !== weekSeason.id)
    throw invalid('그 반기의 ADV 팀이 아닙니다.');
  const blocked = directEditBlockedReason(
    season,
    advScheduleOf(db, season).isLeaderEntry(week),
    advSubmissionOf(db, groupId, weekId),
  );
  if (blocked) throw advBlockedError(blocked);

  const members = advMembersOf(db, groupId);
  const editable = new Set(members.filter((m) => !m.is_on_leave).map((m) => m.enrollment_id));
  const sessionId = ensureAdvSession(db, season.id, weekId, { groupId });
  const results = cells.map((cell) =>
    writeCell(db, {
      sessionId,
      isEditable: editable.has(cell.enrollment_id),
      cell,
      actorId,
      allowed: ADV_STATUSES,
    }),
  );
  const records = recordsOf<AdvStatus>(db, sessionId);
  return {
    session: { session_id: sessionId, held_on: null },
    is_team_remote: isTeamRemote(records),
    summary: summaryOf(members, records, ADV_STATUSES),
    results,
  };
}

/** 부문의 ADV 명단. 휴동은 advMembersOf와 같이 모두 아님으로 둔다. */
const trackMembersOf = (db: Database, seasonId: number, track: Track) =>
  trackRosterOf(db, seasonId, track, 'ADV').map((row) => ({
    ...row,
    is_parallel: row.is_parallel === 1,
    is_on_leave: false,
  }));

function trackSheetOf(db: Database, query: URLSearchParams): AdvTrackSheet {
  const { season, weekId, track } = trackSheetQuery(db, query);
  const schedule = advScheduleOf(db, season);
  const { trackWeekOf, teamWeekOf } = loadAdvSheets(db, season.id, schedule);
  const today = todayKst();
  const members = trackMembersOf(db, season.id, track);
  const teamOf = new Map(
    teamsOf(db, season.id)
      .filter((team) => team.track === track)
      .flatMap((team) => advMembersOf(db, team.id).map((m) => [m.enrollment_id, team] as const)),
  );
  const weeks = schedule.weeks.filter((week) => weekId === null || week.id === weekId);
  const leaderWeeks = new Set(weeks.filter(schedule.isLeaderEntry));
  const cellOf = (
    member: (typeof members)[number],
    week: WeekRow,
  ): AdvTrackSheet['rows'][number]['cells'][number] => {
    const recordIn = (sheet: Pick<TeamWeek, 'records'>) =>
      toRecord(sheet.records.get(member.enrollment_id));
    const team = teamOf.get(member.enrollment_id);
    if (!leaderWeeks.has(week) || !team) {
      const record = leaderWeeks.has(week) ? null : recordIn(trackWeekOf(track, week.id));
      return {
        week_id: week.id,
        record,
        effective_status: record?.status ?? null,
        is_missing_submission: false,
        submission_status: null,
      };
    }
    const teamWeek = teamWeekOf(team.id, week.id);
    const { effective_status, is_missing_submission } = cellStateOf(
      schedule,
      team,
      week,
      member,
      teamWeek,
    );
    return {
      week_id: week.id,
      record: recordIn(teamWeek),
      effective_status,
      is_missing_submission,
      submission_status: teamWeek.submission?.status ?? null,
    };
  };
  const rows = members.map((member) => ({
    ...member,
    group_id: teamOf.get(member.enrollment_id)?.id ?? null,
    group_name: teamOf.get(member.enrollment_id)?.name ?? null,
    cells: weeks.map((week) => cellOf(member, week)),
  }));
  return {
    season: { season_id: season.id, status: season.status },
    track,
    allowed_statuses: [...ADV_STATUSES],
    weeks: weeks.map((week, index) => {
      const isLeaderEntry = leaderWeeks.has(week);
      const blocked = trackEditBlockedReason(season, isLeaderEntry);
      return {
        week_id: week.id,
        week_no: week.week_no,
        activity_week_no: schedule.activityNoOf(week),
        period_type: week.period_type,
        period_week_no: periodWeekNoOf(schedule.weeks, week),
        start_date: week.start_date,
        end_date: week.end_date,
        is_void: week.is_void === 1,
        is_current: week.start_date <= today && today <= week.end_date,
        is_closed: today > week.end_date,
        entry_mode: isLeaderEntry ? 'LEADER_SUBMISSION' : 'DIRECT',
        can_edit: blocked === null,
        edit_blocked_reason: blocked,
        summary: summaryOf(
          members,
          new Map(
            rows.flatMap(({ enrollment_id, cells }) => {
              const { record } = cells[index];
              return record ? [[enrollment_id, record] as const] : [];
            }),
          ),
          ADV_STATUSES,
        ),
      };
    }),
    rows,
  };
}

function saveTrackRecords(
  db: Database,
  body: unknown,
  actorId: number,
): SaveAdvTrackRecordsResponse {
  const { weekId, track, cells } = parseTrackRecords(body);
  const { week, season } = seasonOfWeek(db, weekId);
  const blocked = trackEditBlockedReason(season, advScheduleOf(db, season).isLeaderEntry(week));
  if (blocked) throw advBlockedError(blocked);

  const members = trackMembersOf(db, season.id, track);
  const editable = new Set(members.filter((m) => !m.is_on_leave).map((m) => m.enrollment_id));
  const sessionId = ensureAdvSession(db, season.id, weekId, { track });
  const results = cells.map((cell) =>
    writeCell(db, {
      sessionId,
      isEditable: editable.has(cell.enrollment_id),
      cell,
      actorId,
      allowed: ADV_STATUSES,
    }),
  );
  return {
    summary: summaryOf(members, recordsOf<AdvStatus>(db, sessionId), ADV_STATUSES),
    results,
  };
}

/** 담당 ADV 팀과 그 반기의 주차. 담당이 아니거나 없는 팀은 모두 403이라 다른 팀이 있는지 알 수 없다. */
function leaderWeekOf(
  db: Database,
  actor: ReturnType<typeof requireAny>,
  groupId: number,
  weekId: number,
) {
  const team = queryAll<AdvTeamRow>(
    db,
    `SELECT g.id, g.activity_season_id, g.name, g.track
       FROM activity_group g JOIN activity_season s ON s.id = g.activity_season_id AND s.status = 'ACTIVE'
      WHERE g.id = ? AND g.group_type = 'ADV_TEAM' AND g.deleted_at IS NULL
        AND (? OR EXISTS (SELECT 1 FROM admin_group_leader l JOIN member_enrollment e ON e.id = l.enrollment_id
                           WHERE l.current_group_id = g.id AND e.member_id = ?))`,
    [groupId, isFullAccessAccount(actor) ? 1 : 0, actor.member_id],
  )[0];
  if (!team) throw new ApiError(403, 'ACCESS_DENIED', '담당 그룹만 확인할 수 있습니다.');
  const schedule = advScheduleOf(db, seasonRowOrThrow(db, team.activity_season_id));
  const week = schedule.weeks.find((item) => item.id === weekId);
  if (!week) throw new ApiError(404, 'WEEK_NOT_FOUND', '주차를 찾을 수 없습니다.');
  return { team, schedule, week };
}

/** 팀장 응답의 증빙. ADV는 PDF를 받지 않아 pdf는 항상 null이다. */
function leaderEvidencesOf(db: Database, submissionId: number | null) {
  const { photo } = evidenceOf(db, submissionId);
  const toEvidence = (item: NonNullable<typeof photo>): AdvLeaderEvidence => ({
    evidence_id: item.evidence_id,
    content_type: item.content_type,
    file_size: item.file_size,
    url: item.url,
    url_expires_at: item.url_expires_at,
  });
  return { photo: photo && toEvidence(photo), pdf: null };
}

function leaderWeekResponseOf(
  db: Database,
  { team, schedule, week }: ReturnType<typeof leaderWeekOf>,
): AdvLeaderWeek {
  const today = todayKst();
  const submission = advSubmissionOf(db, team.id, week.id);
  const blocked = leaderBlockedReason(schedule, week, submission);
  const items = new Map(
    queryAll<{ enrollment_id: number; status: AdvLeaderStatus }>(
      db,
      'SELECT enrollment_id, status FROM submission_item WHERE submission_id = ?',
      [submission?.id ?? null],
    ).map((item) => [item.enrollment_id, { status: item.status }]),
  );
  return {
    group: { group_id: team.id, name: team.name, track: team.track },
    week: {
      week_id: week.id,
      week_no: week.week_no,
      activity_week_no: schedule.activityNoOf(week),
      period_type: week.period_type,
      period_week_no: periodWeekNoOf(schedule.weeks, week),
      start_date: week.start_date,
      end_date: week.end_date,
      is_void: week.is_void === 1,
      is_current: week.start_date <= today && today <= week.end_date,
      is_closed: today > week.end_date,
    },
    can_submit: blocked === null,
    blocked_reason: blocked,
    allowed_statuses: [...ADV_LEADER_STATUSES],
    submission: {
      submission_id: submission?.id ?? null,
      status: submission?.status ?? null,
      version: submission?.version ?? null,
      submitted_at: submission ? kstIso(Date.parse(submission.submitted_at)) : null,
      is_late: submission ? isLateSubmission(submission.submitted_at, week.end_date) : null,
    },
    members: advMembersOf(db, team.id).map((member) => ({
      ...member,
      // shortcut: 임시 DB에는 팀 배정일 칸이 없다. 칸이 생기면 채우고 배정 전 주차를 출결 대상에서 뺀다.
      assigned_on: null,
      item: items.get(member.enrollment_id) ?? null,
    })),
    evidences: leaderEvidencesOf(db, submission?.id ?? null),
  };
}

/** 요청만 보고 거절할 수 있는 것을 먼저 확인한다(ATT-69). */
function parseSubmission(value: unknown) {
  const input = readBody(value);
  if (input.data === undefined)
    throw new ApiError(400, 'MISSING_PARAMETER', '제출 내용(data)이 없습니다.');
  const data = readBody(input.data);
  rejectUnknownFields(data, ['version', 'items']);
  if (data.version === undefined) throw invalid('version이 필요합니다.');
  const version = data.version === null ? null : requiredId(data.version);
  if (!Array.isArray(data.items)) throw invalid();
  const items = data.items.map((raw) => {
    const item = readBody(raw);
    rejectUnknownFields(item, ['enrollment_id', 'status']);
    const status = ADV_LEADER_STATUSES.find((allowed) => allowed === item.status);
    if (!status) throw invalid('낼 수 없는 출결 상태입니다.');
    return { enrollmentId: requiredId(item.enrollment_id), status };
  });
  if (new Set(items.map((item) => item.enrollmentId)).size !== items.length)
    throw invalid('같은 회원이 두 번 들어 있습니다.');
  // 백엔드는 pdf를 선택으로 받지만, ADV는 PDF를 받지 않기로 정해 거절한다(2027-01-02).
  if (input.pdf !== undefined) throw invalid('ADV 제출에는 PDF를 첨부할 수 없습니다.');
  const photo = input.photo === undefined ? null : readBody(input.photo);
  if (photo?.size === 0) throw new ApiError(400, 'INVALID_FILE_TYPE', '빈 파일입니다.');
  return { version, items, files: evidenceFilesOf(photo, null) };
}

function submitWeek(
  db: Database,
  actorId: number,
  { team, schedule, week }: ReturnType<typeof leaderWeekOf>,
  { version, items, files }: ReturnType<typeof parseSubmission>,
): SubmitAdvWeekResponse {
  const before = advSubmissionOf(db, team.id, week.id);
  const blocked = leaderBlockedReason(schedule, week, before);
  if (blocked) throw advBlockedError(blocked);
  if (version !== (before?.version ?? null))
    throw new ApiError(409, 'OPTIMISTIC_LOCK_CONFLICT', '제출 버전이 일치하지 않습니다.');
  const members = advMembersOf(db, team.id);
  if (!items.every((item) => members.some((m) => m.enrollment_id === item.enrollmentId)))
    throw new ApiError(400, 'SUBMISSION_ITEM_NOT_MEMBER', '팀원이 아닌 회원이 들어 있습니다.');
  const targets = members.filter((member) => isAdvTarget(member, week));
  if (
    items.length !== targets.length ||
    !targets.every((member) => items.some((item) => item.enrollmentId === member.enrollment_id))
  )
    throw invalid('출결 대상 팀원 전원의 출결을 입력해야 합니다.');
  if (files.length === 0 && !evidenceOf(db, before?.id ?? null).photo)
    throw new ApiError(400, 'SUBMISSION_EVIDENCE_REQUIRED', '사진을 첨부해 주세요.');

  const now = submittedAtNow();
  // 다시 내도 처음 낸 사람(submitted_by)은 그대로 둔다.
  if (before)
    execute(
      db,
      'UPDATE attendance_submission SET submitted_at = ?, version = version + 1 WHERE id = ?',
      [now, before.id],
    );
  else
    execute(
      db,
      `INSERT INTO attendance_submission (group_id, week_id, status, submitted_by, submitted_at)
       VALUES (?, ?, 'PENDING', ?, ?)`,
      [team.id, week.id, actorId, now],
    );
  const saved = advSubmissionOf(db, team.id, week.id);
  if (!saved) throw new Error(`ADV 제출을 저장하지 못했습니다: ${team.id}, ${week.id}`);
  execute(db, 'DELETE FROM submission_item WHERE submission_id = ?', [saved.id]);
  for (const item of [...items].sort((a, b) => a.enrollmentId - b.enrollmentId))
    execute(
      db,
      "INSERT INTO submission_item (submission_id, slot_key, enrollment_id, status) VALUES (?, 'ADV', ?, ?)",
      [saved.id, item.enrollmentId, item.status],
    );
  saveEvidences(db, saved.id, files, now);
  return {
    submission_id: saved.id,
    status: saved.status,
    version: saved.version,
    submitted_at: now,
    held_on: null,
    item_count: items.length,
    evidences: leaderEvidencesOf(db, saved.id),
  };
}

export const advAttendanceRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: `${BASE}/adv/sheet`,
    summary: 'ATT-41 ADV 출석부 조회. week_id면 주차 하나, season_id면 전체 주차',
    handler: ({ db, query }) => {
      requireAny(db, 'ATTENDANCE_ADV_READ');
      const seasonId = idQuery(query, 'season_id');
      const weekId = idQuery(query, 'week_id');
      if (weekId !== null) {
        const { season, week } = seasonOfWeek(db, weekId);
        return { status: 200, data: weekSheetOf(db, season, week) };
      }
      if (seasonId === null) throw invalid('반기나 주차를 골라 주세요.');
      return { status: 200, data: dashboardOf(db, seasonRowOrThrow(db, seasonId)) };
    },
  },
  {
    method: 'PUT',
    pattern: `${BASE}/adv/records`,
    summary: 'ATT-42 ADV 출결 직접 입력',
    audit: {
      action: 'ATTENDANCE_EDIT',
      targetType: 'TEAM',
      targets: ({ body }) => [String(readBody(body).group_id)],
      detail: () => ({ group: 'ADV' }),
    },
    handler: ({ db, body }) => {
      const actor = requireAny(db, 'ATTENDANCE_ADV_WRITE');
      return { status: 200, data: saveRecords(db, body, actor.id) };
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/adv/track-sheet`,
    summary: 'ATT-85 ADV 부문 출석부 조회. week_id면 주차 하나, season_id면 전체 주차',
    handler: ({ db, query }) => {
      requireAny(db, 'ATTENDANCE_ADV_READ');
      return { status: 200, data: trackSheetOf(db, query) };
    },
  },
  {
    method: 'PUT',
    pattern: `${BASE}/adv/track-records`,
    summary: 'ATT-86 ADV 부문 출결 입력. 팀장 입력이 시작되기 전 주차만 받는다',
    audit: {
      action: 'ATTENDANCE_EDIT',
      targetType: 'TEAM',
      // 팀이 아니라 부문에 저장해 대상 팀이 없다. 부문과 주차는 요청 내용에 남는다.
      targets: () => [],
      detail: () => ({ group: 'ADV' }),
    },
    handler: ({ db, body }) => {
      const actor = requireAny(db, 'ATTENDANCE_ADV_WRITE');
      return { status: 200, data: saveTrackRecords(db, body, actor.id) };
    },
  },
  {
    method: 'GET',
    pattern: LEADER_WEEK_PATH,
    summary: 'ATT-68 팀장 ADV 주차 제출 조회',
    handler: ({ db, params }) => {
      const actor = requireAny(db, 'ATTENDANCE_ADV_ENTRY_OWN_GROUP_READ');
      const target = leaderWeekOf(db, actor, pathId(params.groupId), pathId(params.weekId));
      return { status: 200, data: leaderWeekResponseOf(db, target) };
    },
  },
  {
    method: 'PUT',
    pattern: LEADER_WEEK_PATH,
    summary: 'ATT-69 팀장 ADV 주차 제출. 승인 전까지 공식 기록이 아니다',
    audit: {
      action: 'ATTENDANCE_SUBMIT',
      targetType: 'TEAM',
      targets: ({ params }) => [params.groupId],
      detail: () => ({ group: 'ADV' }),
    },
    handler: ({ db, params, body }) => {
      const actor = requireAny(db, 'ATTENDANCE_ADV_ENTRY_OWN_GROUP_WRITE');
      const groupId = pathId(params.groupId);
      const weekId = pathId(params.weekId);
      const submission = parseSubmission(body);
      const target = leaderWeekOf(db, actor, groupId, weekId);
      return { status: 200, data: submitWeek(db, actor.id, target, submission) };
    },
  },
];
