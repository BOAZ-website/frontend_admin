/**
 * 출결 그룹(ADV 팀·스터디) API. 백엔드 ATT-24~32와 같은 경로·응답 모양으로 임시 DB(activity_group, group_membership, admin_group_leader)를 읽고 쓴다.
 *
 *   GET    /seasons/:seasonId/groups            ATT-24 그룹 목록(group_type·study_kind·season_period_id로 거름)
 *   GET    /groups/:groupId                     ATT-25 그룹 상세(구성원·version·min_allowed)
 *   POST   /seasons/:seasonId/groups            ATT-26 그룹 생성(스터디, ADV 팀)
 *   PATCH  /groups/:groupId                     ATT-27 그룹 이름·부문 수정
 *   DELETE /groups/:groupId                     ATT-28 그룹 삭제
 *   POST   /groups/:groupId/memberships         ATT-29 구성원 추가
 *   DELETE /groups/:groupId/memberships         ATT-30 구성원 해제
 *   PUT    /groups/:groupId/leader              ATT-31 그룹장 지정(기존 그룹장은 자동 해제)
 *   PATCH  /groups/:groupId/planned-sessions    ATT-32 계획 회차 정정
 *
 * 바꾸는 요청은 모두 version을 받고(다르면 409 OPTIMISTIC_LOCK_CONFLICT) 성공하면 1 올린다.
 */
import type { Database } from 'sql.js';

import { PLANNED_SESSIONS_MIN, type PeriodType } from '@/entities/study-team/model/groupDto';
import { isTrack, type Track } from '@/entities/track/model/track';
import { execute, queryAll } from '@/shared/db/createDatabase';

import { cleanupHostAccounts } from '../hostCleanup';
import { ApiError, type MockRequest, type MockRoute, type RouteAudit } from '../router';
import { assertTrack, resolveUsers } from '../teamWrites';
import { readBody, type Body } from '../validate';
import { hasPermission, requireAny } from './adminAccountRoutes';

const BASE = '/api/v1/admin/attendance';
const ok = <T>(data: T) => ({ status: 200, data });
const created = <T>(data: T) => ({ status: 201, data });
const invalid = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);
const conflict = (code: string, message: string) => new ApiError(409, code, message);

type StudyKindCode = 'MENMEN' | 'GENERAL';
type GroupType = 'ADV_TEAM' | 'STUDY';

const PERIOD_OF: Record<PeriodType, '방학' | '학기'> = { VACATION: '방학', SEMESTER: '학기' };
/** 그룹 종류마다 읽기 권한. 그룹 쓰기 권한은 두 종류를 모두 읽는다(기본 권한의 원본은 백엔드 DefaultPermissions, 사본은 docs/spec/06-system.md). */
const READ_PERMISSION_OF: Record<GroupType, string> = {
  ADV_TEAM: 'ATTENDANCE_ADV_READ',
  STUDY: 'ATTENDANCE_STUDY_READ',
};
const READ_ANY = [
  'ATTENDANCE_GROUP_WRITE',
  'ATTENDANCE_ADV_READ',
  'ATTENDANCE_STUDY_READ',
] as const;

/** 이 종류의 그룹을 읽을 권한이 있는지. */
function canReadGroupType(db: Database, actor: ReturnType<typeof requireAny>, type: GroupType) {
  return (
    hasPermission(db, actor, 'ATTENDANCE_GROUP_WRITE') ||
    hasPermission(db, actor, READ_PERMISSION_OF[type])
  );
}
const MAX_NAME_LENGTH = 50;

interface GroupRow extends Record<string, unknown> {
  id: number;
  activity_season_id: number;
  season_period_id: number | null;
  period_type: PeriodType | null;
  group_type: GroupType;
  study_kind: StudyKindCode | null;
  track: Track | null;
  name: string;
  planned_sessions: number | null;
  version: number;
  /** 현재 그룹장의 반기 등록 id와 회원 id. */
  leader_enrollment_id: number | null;
  leader_member_id: number | null;
}

interface MemberRow extends Record<string, unknown> {
  membership_id: number;
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
  season_role: string;
}

function requireGroupWrite(db: Database): void {
  requireAny(db, 'ATTENDANCE_GROUP_WRITE');
}

const GROUP_SELECT = `SELECT g.id, g.activity_season_id, g.season_period_id, p.period_type, g.group_type,
         g.study_kind, g.track, g.name, g.planned_sessions, g.version,
         e.id AS leader_enrollment_id, e.member_id AS leader_member_id
    FROM activity_group g
    LEFT JOIN season_period p ON p.id = g.season_period_id
    LEFT JOIN admin_group_leader l ON l.current_group_id = g.id
    LEFT JOIN member_enrollment e ON e.id = l.enrollment_id
   WHERE g.deleted_at IS NULL`;

function groupRowOrThrow(db: Database, groupId: string | number): GroupRow {
  const row = queryAll<GroupRow>(db, `${GROUP_SELECT} AND g.id = ?`, [groupId])[0];
  if (!row) throw new ApiError(404, 'GROUP_NOT_FOUND', '그룹을 찾을 수 없습니다.');
  return row;
}

/** 현재 그룹장을 해제한다. 행은 이력으로 남긴다. */
function revokeLeader(db: Database, groupId: number): void {
  execute(
    db,
    `UPDATE admin_group_leader SET revoked_at = datetime('now'), updated_at = datetime('now')
      WHERE current_group_id = ?`,
    [groupId],
  );
}

function assignLeader(db: Database, groupId: number, enrollmentId: number): void {
  revokeLeader(db, groupId);
  execute(
    db,
    `INSERT INTO admin_group_leader (group_id, enrollment_id, activity_season_id)
     SELECT ?, id, activity_season_id FROM member_enrollment WHERE id = ?`,
    [groupId, enrollmentId],
  );
}

function seasonOrThrow(db: Database, seasonId: number): { status: string } {
  const row = queryAll<{ status: string }>(db, 'SELECT status FROM activity_season WHERE id = ?', [
    seasonId,
  ])[0];
  if (!row) throw new ApiError(404, 'SEASON_NOT_FOUND', '반기를 찾을 수 없습니다.');
  return row;
}

function assertSeasonWritable(db: Database, seasonId: number): void {
  if (seasonOrThrow(db, seasonId).status === 'ARCHIVED')
    throw conflict('SEASON_ARCHIVED', '종료된 반기입니다.');
}

function versionOf(input: Body): number {
  if (typeof input.version !== 'number' || !Number.isInteger(input.version))
    throw invalid('version 값이 필요합니다.');
  return input.version;
}

function assertVersion(group: GroupRow, input: Body): void {
  if (versionOf(input) !== group.version)
    throw conflict(
      'OPTIMISTIC_LOCK_CONFLICT',
      '다른 사람이 먼저 고쳤습니다. 다시 불러온 뒤 고쳐 주세요.',
    );
}

function bumpVersion(db: Database, group: GroupRow) {
  execute(db, 'UPDATE activity_group SET version = version + 1 WHERE id = ?', [group.id]);
}

function enrollmentIdOf(input: Body, key = 'enrollment_id'): number {
  const value = input[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value))
    throw invalid(`${key} 값이 필요합니다.`);
  return value;
}

/** 등록 id를 회원 id로 바꾼다. 다른 반기 등록이면 400, 없거나 취소된 등록이면 404. */
function memberIdOfEnrollment(db: Database, enrollmentId: number, seasonId: number): number {
  const row = queryAll<{ member_id: number; activity_season_id: number }>(
    db,
    'SELECT member_id, activity_season_id FROM member_enrollment WHERE id = ? AND deleted_at IS NULL',
    [enrollmentId],
  )[0];
  if (!row)
    throw new ApiError(404, 'ENROLLMENT_NOT_FOUND', '반기 명단에서 찾을 수 없는 회원입니다.');
  if (row.activity_season_id !== seasonId)
    throw new ApiError(400, 'ENROLLMENT_SEASON_MISMATCH', '이 그룹의 반기 명단에 없는 회원입니다.');
  return row.member_id;
}

/** 그룹장으로 지정할 수 있는 회원인지 검사한다(ATT-26·31). */
function assertLeaderEligible(db: Database, memberId: number): void {
  const status = queryAll<{ status: string }>(db, 'SELECT status FROM member WHERE id = ?', [
    memberId,
  ])[0]?.status;
  if (status === 'WITHDRAWN') throw conflict('MEMBER_WITHDRAWN', '탈퇴한 회원입니다.');
  if (status === 'EXPELLED') throw conflict('MEMBER_EXPELLED', '제명된 회원입니다.');
}

function membersOf(db: Database, groupId: number): MemberRow[] {
  return queryAll<MemberRow>(
    db,
    `SELECT gm.id AS membership_id, e.id AS enrollment_id, u.id AS member_id, u.name, u.name_suffix, u.term,
            e.season_role
       FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id
       JOIN member u ON u.id = e.member_id
      WHERE gm.group_id = ? AND e.deleted_at IS NULL
      ORDER BY u.term DESC, u.name, u.name_suffix, e.id`,
    [groupId],
  );
}

function maxUsedRoundOf(db: Database, groupId: number): number {
  return (
    queryAll<{ round: number | null }>(
      db,
      `SELECT MAX(round_no) AS round FROM (
       SELECT round_no FROM study_round WHERE group_id = ?
       UNION ALL
       SELECT round_no FROM attendance_submission WHERE group_id = ?
     )`,
      [groupId, groupId],
    )[0]?.round ?? 0
  );
}

/** 공식 출결이 있는 그룹인지. ADV 팀은 출결을 입력했거나 제출한 주차가 있으면 그렇게 본다. */
function isGroupInUse(db: Database, groupId: number): boolean {
  return (
    queryAll(
      db,
      `SELECT 1 FROM adv_attendance_records WHERE team_id = ?1 AND status <> 'unmarked'
       UNION ALL
       SELECT 1 FROM adv_attendance_sessions WHERE team_id = ?1 AND submitted = 1
       UNION ALL
       SELECT 1 FROM study_round r
         JOIN attendance_session s ON s.study_round_id = r.id
         JOIN attendance_record a ON a.session_id = s.id
        WHERE r.group_id = ?1
       UNION ALL
       SELECT 1 FROM attendance_submission WHERE group_id = ?1 AND status = 'CONFIRMED'
       LIMIT 1`,
      [groupId],
    ).length > 0
  );
}

function hasPendingSubmission(db: Database, groupId: number, enrollmentId?: number): boolean {
  return (
    queryAll(
      db,
      `SELECT 1 FROM attendance_submission s
     WHERE s.group_id = ? AND s.status = 'PENDING' AND
       (? IS NULL OR EXISTS (
         SELECT 1 FROM submission_item i WHERE i.submission_id = s.id AND i.enrollment_id = ?
       ))
     LIMIT 1`,
      [groupId, enrollmentId ?? null, enrollmentId ?? null],
    ).length > 0
  );
}

function leaderOf(db: Database, group: GroupRow) {
  return (
    queryAll<{
      enrollment_id: number;
      member_id: number;
      name: string;
      name_suffix: string | null;
    }>(
      db,
      `SELECT e.id AS enrollment_id, u.id AS member_id, u.name, u.name_suffix
         FROM member_enrollment e JOIN member u ON u.id = e.member_id WHERE e.id = ?`,
      [group.leader_enrollment_id],
    )[0] ?? null
  );
}

function activityFirstWeek(db: Database, group: GroupRow) {
  return (
    queryAll<{ week_id: number; week_no: number }>(
      db,
      `SELECT w.id AS week_id, w.week_no FROM season_week w
       JOIN activity_season a ON a.id = w.activity_season_id
       WHERE a.id = ? AND COALESCE(CASE ?
         WHEN 'VACATION' THEN a.vacation_study_start_on
         WHEN 'SEMESTER' THEN a.semester_study_start_on
         ELSE a.adv_start_on
       END, w.start_date) BETWEEN w.start_date AND w.end_date
       ORDER BY w.week_no LIMIT 1`,
      [group.activity_season_id, group.period_type],
    )[0] ?? { week_id: 0, week_no: 0 }
  );
}

/** ATT-24 목록 한 줄. */
function groupSummaryOf(db: Database, group: GroupRow) {
  return {
    group_id: group.id,
    name: group.name,
    group_type: group.group_type,
    study_kind: group.study_kind,
    track: group.track,
    season_period_id: group.season_period_id,
    period_type: group.period_type,
    activity_first_week: activityFirstWeek(db, group),
    planned_sessions: group.planned_sessions,
    member_count: membersOf(db, group.id).length,
    leader: leaderOf(db, group),
    version: group.version,
  };
}

/** ATT-25 상세. */
function groupDetailOf(db: Database, groupId: string | number) {
  const group = groupRowOrThrow(db, groupId);
  const { group_id, ...summary } = groupSummaryOf(db, group);
  return {
    ...summary,
    id: group_id,
    season_id: group.activity_season_id,
    min_allowed: group.period_type
      ? Math.max(PLANNED_SESSIONS_MIN[group.period_type], maxUsedRoundOf(db, group.id))
      : null,
    members: membersOf(db, group.id),
  };
}

const GROUP_TYPE_ORDER: Record<GroupType, number> = { ADV_TEAM: 0, STUDY: 1 };
const KIND_ORDER = (kind: StudyKindCode | null) =>
  kind === 'MENMEN' ? 0 : kind === 'GENERAL' ? 1 : 2;

/** 쉼표나 반복으로 들어온 쿼리 값을 모은다(ATT-24). */
function queryValues(query: URLSearchParams, key: string): string[] {
  return query
    .getAll(key)
    .flatMap((value) => value.split(','))
    .filter(Boolean);
}

function plannedSessionsOf(input: Body, periodType: PeriodType): number {
  const value = input.planned_sessions;
  if (typeof value !== 'number' || !Number.isSafeInteger(value))
    throw invalid('planned_sessions 값이 필요합니다.');
  const min = PLANNED_SESSIONS_MIN[periodType];
  if (value < min)
    throw invalid(`${PERIOD_OF[periodType]} 스터디의 계획 회차는 ${min}회 이상이어야 합니다.`);
  return value;
}

function nameOf(input: Body): string {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > MAX_NAME_LENGTH)
    throw invalid(`이름은 1~${MAX_NAME_LENGTH}자로 입력해 주세요.`);
  return name;
}

/** 반기, 종류, 기간, 부문이 같은 그룹끼리는 이름이 겹칠 수 없다. 지운 그룹의 이름은 다시 쓸 수 있다. */
function assertNameAvailable(
  db: Database,
  group: Pick<GroupRow, 'activity_season_id' | 'group_type' | 'season_period_id' | 'track'>,
  name: string,
  exceptId = 0,
): void {
  const { activity_season_id, group_type, season_period_id, track } = group;
  if (
    queryAll(
      db,
      `SELECT 1 FROM activity_group WHERE activity_season_id = ? AND group_type = ?
       AND period_key = COALESCE(?, 0) AND track_key = COALESCE(?, '') AND live_name = ? AND id <> ?`,
      [activity_season_id, group_type, season_period_id, track, name, exceptId],
    ).length
  )
    throw conflict(
      'DUPLICATE_GROUP_NAME',
      `같은 ${group_type === 'ADV_TEAM' ? '부문' : '기간'}에 이미 같은 이름의 그룹이 있습니다.`,
    );
}

interface AdvEnrollmentRow extends Record<string, unknown> {
  id: number;
  display_name: string;
  season_role: string;
  parallel_track: string | null;
  parallel_quit_on: string | null;
}

/** 이 등록을 track 부문의 ADV 팀에 넣을 수 있는지(ATT-26). otherTracks는 이미 속한 ADV 팀들의 부문이다. */
function canJoinAdvTeam(
  { parallel_track, parallel_quit_on }: AdvEnrollmentRow,
  track: string,
  otherTracks: readonly string[],
): boolean {
  if (parallel_quit_on !== null && track === parallel_track) return false;
  if (otherTracks.length === 0) return true;
  return (
    parallel_track !== null &&
    otherTracks.length === 1 &&
    (track === parallel_track) !== (otherTracks[0] === parallel_track)
  );
}

/** ADV 팀 생성 요청의 구성원 등록 id 목록을 검사해 돌려준다. */
function advEnrollmentIdsOf(input: Body, leaderEnrollmentId: number): number[] {
  const value = input.member_enrollment_ids;
  if (!Array.isArray(value) || !value.every((id): id is number => Number.isSafeInteger(id)))
    throw invalid('member_enrollment_ids는 등록 id 배열이어야 합니다.');
  if (new Set(value).size !== value.length) throw invalid('구성원 등록 id가 중복되었습니다.');
  if (!value.includes(leaderEnrollmentId)) throw invalid('그룹장은 구성원 중에서 골라야 합니다.');
  return value;
}

/** 이 등록들을 track 부문의 ADV 팀에 넣을 수 있는지 검사한다(ATT-26·27·29). exceptGroupId는 지금 고치는 팀이다. */
function assertAdvAssignable(
  db: Database,
  enrollmentIds: readonly number[],
  track: string,
  exceptGroupId = 0,
): void {
  const enrollments = queryAll<AdvEnrollmentRow>(
    db,
    `SELECT e.id, u.name || COALESCE(u.name_suffix, '') AS display_name,
            e.season_role, e.parallel_track, e.parallel_quit_on
       FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.id IN (${enrollmentIds.map(() => '?').join(',')}) ORDER BY e.id`,
    [...enrollmentIds],
  );
  if (enrollments.some((row) => row.season_role !== 'ADV'))
    throw invalid('이 반기의 ADV 회원만 ADV 팀에 넣을 수 있습니다.');
  const conflicted = enrollments.find((row) => {
    const otherTracks = queryAll<{ track: string }>(
      db,
      `SELECT g.track FROM group_membership gm JOIN activity_group g ON g.id = gm.group_id
        WHERE gm.enrollment_id = ? AND g.group_type = 'ADV_TEAM' AND g.deleted_at IS NULL AND g.id <> ?`,
      [row.id, exceptGroupId],
    ).map((team) => team.track);
    return !canJoinAdvTeam(row, track, otherTracks);
  });
  if (conflicted)
    throw conflict(
      'DUPLICATE_GROUP_MEMBERSHIP',
      `${conflicted.display_name} 회원은 이미 같은 종류의 다른 그룹에 속해 있습니다.`,
    );
}

const lastInsertId = (db: Database) =>
  queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;

/** 구성원을 넣는다. ADV 팀은 이미 만든 주차마다 미정 출결도 만든다(출결 표는 기록이 있는 칸만 고칠 수 있다). */
function addMembership(db: Database, groupId: number, enrollmentId: number): void {
  execute(db, 'INSERT INTO group_membership (group_id, enrollment_id) VALUES (?, ?)', [
    groupId,
    enrollmentId,
  ]);
  execute(
    db,
    `INSERT INTO adv_attendance_records (team_id, week_id, member_id)
     SELECT team_id, week_id, ? FROM adv_attendance_sessions WHERE team_id = ?`,
    [lastInsertId(db), groupId],
  );
}

/** ADV 팀 생성(ATT-26). 저장한 팀의 id를 돌려준다. */
function createAdvTeamGroup(db: Database, seasonId: number, input: Body): number {
  for (const key of ['study_kind', 'season_period_id', 'planned_sessions'])
    if (input[key] != null) throw invalid(`ADV 팀에는 ${key} 값을 보내지 않습니다.`);
  const track = typeof input.track === 'string' ? input.track : '';
  if (!isTrack(track)) throw invalid('ADV 팀의 부문을 골라 주세요.');
  const name = nameOf(input);
  const leaderEnrollmentId = enrollmentIdOf(input, 'leader_enrollment_id');
  const enrollmentIds = advEnrollmentIdsOf(input, leaderEnrollmentId);

  assertSeasonWritable(db, seasonId);
  const memberIds = enrollmentIds.map((id) => memberIdOfEnrollment(db, id, seasonId));
  assertLeaderEligible(db, memberIdOfEnrollment(db, leaderEnrollmentId, seasonId));
  assertAdvAssignable(db, enrollmentIds, track);
  assertNameAvailable(
    db,
    { activity_season_id: seasonId, group_type: 'ADV_TEAM', season_period_id: null, track },
    name,
  );
  resolveUsers(db, memberIds, seasonId);

  execute(
    db,
    `INSERT INTO activity_group (activity_season_id, group_type, name, track, planned_sessions)
     VALUES (?, 'ADV_TEAM', ?, ?, NULL)`,
    [seasonId, name, track],
  );
  const id = lastInsertId(db);
  execute(
    db,
    'INSERT INTO adv_attendance_sessions (team_id, week_id) SELECT ?, id FROM weeks ORDER BY week_num',
    [id],
  );
  enrollmentIds.forEach((enrollmentId) => addMembership(db, id, enrollmentId));
  assignLeader(db, id, leaderEnrollmentId);
  return id;
}

const bodyKeys = (request: MockRequest) =>
  request.body && typeof request.body === 'object' ? Object.keys(request.body) : [];

/** 그룹 쓰기의 감사 기록. 대상은 경로의 그룹 id(생성은 응답의 group_id)이고, 바꾼 항목 이름만 남긴다(값은 남기지 않음). */
function groupAudit(action: RouteAudit['action']): RouteAudit {
  return {
    action,
    targetType: 'TEAM',
    targets: (request, result) => {
      if (request.params.groupId) return [request.params.groupId];
      const data = (result as { data?: { id?: number | string } } | undefined)?.data;
      return data?.id ? [String(data.id)] : [];
    },
    // 생성은 그룹이 아직 없어 본문으로 종류를 정한다.
    before: ({ db, params, body }) => {
      const isAdv = params.groupId
        ? groupRowOrThrow(db, params.groupId).group_type === 'ADV_TEAM'
        : readBody(body).group_type === 'ADV_TEAM';
      return { group: isAdv ? 'ADV' : 'STUDY' };
    },
    detail: (request, { before }) => ({ ...before, fields: bodyKeys(request) }),
  };
}

export const groupRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: `${BASE}/seasons/:seasonId/groups`,
    summary:
      'ATT-24 그룹 목록(ADV 팀·멘멘·일반 스터디). group_type·study_kind·season_period_id로 거른다',
    handler: ({ db, params, query }) => {
      const actor = requireAny(db, ...READ_ANY);
      const seasonId = Number(params.seasonId);
      seasonOrThrow(db, seasonId);
      const types = queryValues(query, 'group_type');
      const kinds = queryValues(query, 'study_kind');
      const periodIds = queryValues(query, 'season_period_id').map(Number);
      // ADV 읽기만 있으면 스터디를, 스터디 읽기만 있으면 ADV 팀을 목록에서 뺀다.
      const rows = queryAll<GroupRow>(
        db,
        `${GROUP_SELECT} AND g.activity_season_id = ? ORDER BY g.id`,
        [seasonId],
      )
        .filter((group) => canReadGroupType(db, actor, group.group_type))
        .map((group) => groupSummaryOf(db, group))
        .filter(
          (group) =>
            (types.length === 0 || types.includes(group.group_type)) &&
            (kinds.length === 0 ||
              (group.study_kind !== null && kinds.includes(group.study_kind))) &&
            (periodIds.length === 0 || periodIds.includes(group.season_period_id ?? -1)),
        )
        .sort(
          (a, b) =>
            GROUP_TYPE_ORDER[a.group_type] - GROUP_TYPE_ORDER[b.group_type] ||
            KIND_ORDER(a.study_kind) - KIND_ORDER(b.study_kind) ||
            (a.period_type === b.period_type ? 0 : a.period_type === 'VACATION' ? -1 : 1) ||
            a.name.localeCompare(b.name, 'ko'),
        );
      return ok(rows);
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/groups/:groupId`,
    summary: 'ATT-25 그룹 상세: 구성원·그룹장·version·계획 회차 정정 하한(min_allowed)',
    handler: ({ db, params }) => {
      const actor = requireAny(db, ...READ_ANY);
      const type = groupRowOrThrow(db, params.groupId).group_type;
      if (!canReadGroupType(db, actor, type))
        requireAny(db, 'ATTENDANCE_GROUP_WRITE', READ_PERMISSION_OF[type]);
      return ok(groupDetailOf(db, params.groupId));
    },
  },
  {
    method: 'POST',
    pattern: `${BASE}/seasons/:seasonId/groups`,
    summary:
      'ATT-26 그룹 생성. 스터디는 반기 명단 회원 2명 이상, 계획 회차(방학 7·학기 10 이상), 그룹장 필수. ADV 팀도 같은 경로로 만든다',
    audit: groupAudit('TEAM_CREATE'),
    handler: ({ db, params, body }) => {
      requireGroupWrite(db);
      const seasonId = Number(params.seasonId);
      const input = readBody(body);
      if (input.group_type === 'ADV_TEAM')
        return created(groupDetailOf(db, createAdvTeamGroup(db, seasonId, input)));
      assertSeasonWritable(db, seasonId);
      if (input.group_type !== 'STUDY') throw invalid('group_type은 STUDY 또는 ADV_TEAM입니다.');
      const kind = input.study_kind;
      if (kind !== 'MENMEN' && kind !== 'GENERAL')
        throw invalid('study_kind는 MENMEN 또는 GENERAL입니다.');
      const periodType = queryAll<{ period_type: PeriodType }>(
        db,
        'SELECT period_type FROM season_period WHERE id = ? AND activity_season_id = ?',
        [typeof input.season_period_id === 'number' ? input.season_period_id : null, seasonId],
      )[0]?.period_type;
      if (!periodType) throw invalid('이 반기의 기간(season_period_id)을 골라 주세요.');
      if (kind === 'MENMEN' && periodType === 'SEMESTER')
        throw invalid('멘멘 스터디는 방학에만 만듭니다.');
      const name = nameOf(input);
      const plannedSessions = plannedSessionsOf(input, periodType);
      if (kind === 'GENERAL' && input.track != null)
        throw invalid('일반 스터디에는 부문을 지정하지 않습니다.');
      const track =
        kind === 'MENMEN' && typeof input.track === 'string'
          ? input.track
          : kind === 'GENERAL'
            ? 'ANALYSIS'
            : '';
      assertTrack(db, track);
      const memberEnrollmentIds = Array.isArray(input.member_enrollment_ids)
        ? input.member_enrollment_ids
        : [];
      if (memberEnrollmentIds.some((id) => typeof id !== 'number'))
        throw invalid('member_enrollment_ids는 등록 id 배열이어야 합니다.');
      if (new Set(memberEnrollmentIds).size !== memberEnrollmentIds.length) {
        throw invalid('구성원 등록 id가 중복되었습니다.');
      }
      const leaderEnrollmentId = enrollmentIdOf(input, 'leader_enrollment_id');
      const leaderId = memberIdOfEnrollment(db, leaderEnrollmentId, seasonId);
      const memberIds = [
        ...new Set(
          (memberEnrollmentIds as number[]).map((id) => memberIdOfEnrollment(db, id, seasonId)),
        ),
      ];
      if (!memberIds.includes(leaderId)) memberIds.unshift(leaderId);
      if (memberIds.length < 2)
        throw invalid('스터디 구성원은 그룹장을 포함해 2명 이상이어야 합니다.');
      const periodId = input.season_period_id as number;
      const studyTrack = kind === 'MENMEN' ? track : null;
      assertNameAvailable(
        db,
        {
          activity_season_id: seasonId,
          group_type: 'STUDY',
          season_period_id: periodId,
          track: studyTrack,
        },
        name,
      );
      if (kind === 'MENMEN') {
        const already = queryAll<{ user_id: number }>(
          db,
          // ATT-29와 같이 지운 그룹은 빼고 본다.
          `SELECT e.member_id AS user_id FROM group_membership gm
            JOIN activity_group g ON g.id = gm.group_id JOIN member_enrollment e ON e.id = gm.enrollment_id
            WHERE g.activity_season_id = ? AND g.study_kind = 'MENMEN' AND g.deleted_at IS NULL
              AND e.member_id IN (${memberIds.map(() => '?').join(',')})`,
          [seasonId, ...memberIds],
        );
        if (already.length > 0)
          throw conflict(
            'DUPLICATE_GROUP_MEMBERSHIP',
            '이미 이 반기 멘멘 스터디에 속한 회원이 있습니다.',
          );
      }

      // 반기 명단에 있어도 탈퇴한 회원이면 400 USER_NOT_FOUND다. 수료 회원은 멘멘에서만 막는다.
      resolveUsers(db, memberIds, seasonId, kind === 'GENERAL');
      execute(
        db,
        `INSERT INTO activity_group
           (activity_season_id, season_period_id, group_type, study_kind, name, track, planned_sessions)
         VALUES (?, ?, 'STUDY', ?, ?, ?, ?)`,
        [seasonId, periodId, kind, name, studyTrack, plannedSessions],
      );
      const id = lastInsertId(db);
      memberIds.forEach((memberId) =>
        execute(
          db,
          `INSERT INTO group_membership (group_id, enrollment_id)
           SELECT ?, id FROM member_enrollment WHERE member_id = ? AND activity_season_id = ?`,
          [id, memberId, seasonId],
        ),
      );
      assignLeader(db, id, leaderEnrollmentId);
      return created(groupDetailOf(db, id));
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/groups/:groupId`,
    summary: 'ATT-27 그룹 이름·부문 수정. version 필수, 계획 회차는 ATT-32로만 바꾼다',
    audit: groupAudit('TEAM_UPDATE'),
    handler: ({ db, params, body }) => {
      requireGroupWrite(db);
      const group = groupRowOrThrow(db, params.groupId);
      assertSeasonWritable(db, group.activity_season_id);
      const input = readBody(body);
      if ('planned_sessions' in input) throw invalid('계획 회차는 계획 회차 정정으로 바꿔 주세요.');
      assertVersion(group, input);
      const name = input.name === undefined ? group.name : nameOf(input);
      const track = input.track === undefined ? group.track : input.track;
      if (input.track !== undefined) {
        if (group.study_kind === 'GENERAL')
          throw invalid('일반 스터디에는 부문을 지정하지 않습니다.');
        if (typeof track !== 'string' || !isTrack(track))
          throw invalid('그룹의 부문을 골라 주세요.');
      }
      if (track !== group.track) {
        if (hasPendingSubmission(db, group.id) || isGroupInUse(db, group.id))
          throw conflict('GROUP_IN_USE', '출결 기록이나 제출이 있어 부문을 바꿀 수 없습니다.');
        if (group.group_type === 'ADV_TEAM')
          assertAdvAssignable(
            db,
            membersOf(db, group.id).map((member) => member.enrollment_id),
            track as Track,
            group.id,
          );
      }
      assertNameAvailable(db, { ...group, track: track as Track | null }, name, group.id);
      execute(db, 'UPDATE activity_group SET name = ?, track = ? WHERE id = ?', [
        name,
        track as Track | null,
        group.id,
      ]);
      bumpVersion(db, group);
      return ok(groupDetailOf(db, group.id));
    },
  },
  {
    method: 'DELETE',
    pattern: `${BASE}/groups/:groupId`,
    summary: 'ATT-28 그룹 삭제(스터디, ADV 팀)',
    audit: groupAudit('TEAM_DELETE'),
    handler: ({ db, params, body }) => {
      requireGroupWrite(db);
      const group = groupRowOrThrow(db, params.groupId);
      assertSeasonWritable(db, group.activity_season_id);
      assertVersion(group, readBody(body));
      if (hasPendingSubmission(db, group.id))
        throw conflict('GROUP_HAS_PENDING_SUBMISSIONS', '승인 대기 제출이 있습니다.');
      if (isGroupInUse(db, group.id)) throw conflict('GROUP_IN_USE', '공식 출결 기록이 있습니다.');
      execute(
        db,
        "UPDATE activity_group SET deleted_at = datetime('now'), version = version + 1 WHERE id = ?",
        [group.id],
      );
      // 미정만 남은 ADV 주차 출결은 함께 지운다(기록은 외래 키로 지워진다).
      execute(db, 'DELETE FROM adv_attendance_sessions WHERE team_id = ?', [group.id]);
      revokeLeader(db, group.id);
      cleanupHostAccounts(db, [group.leader_member_id]);
      return ok(null);
    },
  },
  {
    method: 'POST',
    pattern: `${BASE}/groups/:groupId/memberships`,
    summary: 'ATT-29 구성원 추가(반기 명단의 enrollment_id). 만들어진 주차마다 미정 출결이 생긴다',
    audit: groupAudit('TEAM_MEMBER_ADD'),
    handler: ({ db, params, body }) => {
      requireGroupWrite(db);
      const group = groupRowOrThrow(db, params.groupId);
      assertSeasonWritable(db, group.activity_season_id);
      const input = readBody(body);
      assertVersion(group, input);
      if (hasPendingSubmission(db, group.id))
        throw conflict(
          'GROUP_HAS_PENDING_SUBMISSIONS',
          '승인 대기 중인 제출이 있어 구성원을 추가할 수 없습니다. 먼저 검토해 주세요.',
        );
      const enrollmentId = enrollmentIdOf(input);
      const memberId = memberIdOfEnrollment(db, enrollmentId, group.activity_season_id);
      if (membersOf(db, group.id).some((member) => member.enrollment_id === enrollmentId))
        throw conflict('DUPLICATE_GROUP_MEMBERSHIP', '이미 이 그룹에 속한 회원입니다.');
      if (group.group_type === 'ADV_TEAM')
        assertAdvAssignable(db, [enrollmentId], group.track as Track, group.id);
      if (
        group.study_kind === 'MENMEN' &&
        queryAll(
          db,
          `SELECT 1 FROM group_membership gm JOIN activity_group g ON g.id = gm.group_id
           WHERE gm.enrollment_id = ? AND g.study_kind = 'MENMEN' AND g.deleted_at IS NULL`,
          [enrollmentId],
        ).length
      )
        throw conflict('DUPLICATE_GROUP_MEMBERSHIP', '이미 이 반기 멘멘 스터디에 속한 회원입니다.');
      // 반기 명단에 있어도 탈퇴한 회원이면 400 USER_NOT_FOUND다. 수료 회원은 ADV 팀과 멘멘에서만 막는다.
      resolveUsers(db, [memberId], group.activity_season_id, group.study_kind === 'GENERAL');
      addMembership(db, group.id, enrollmentId);
      bumpVersion(db, group);
      const detail = groupDetailOf(db, group.id);
      return created({
        group_id: detail.id,
        member_count: detail.member_count,
        members: detail.members,
        version: detail.version,
      });
    },
  },
  {
    method: 'DELETE',
    pattern: `${BASE}/groups/:groupId/memberships`,
    summary: 'ATT-30 구성원 해제(본문 enrollment_id·version). 승인 대기 제출에 든 회원은 409',
    audit: groupAudit('TEAM_MEMBER_REMOVE'),
    handler: ({ db, params, body }) => {
      requireGroupWrite(db);
      const group = groupRowOrThrow(db, params.groupId);
      assertSeasonWritable(db, group.activity_season_id);
      const input = readBody(body);
      assertVersion(group, input);
      const enrollmentId = enrollmentIdOf(input);
      memberIdOfEnrollment(db, enrollmentId, group.activity_season_id);
      if (!membersOf(db, group.id).some((item) => item.enrollment_id === enrollmentId))
        throw invalid('이 그룹의 구성원이 아닙니다.');
      if (group.leader_enrollment_id === enrollmentId)
        throw conflict(
          'GROUP_LEADER_NOT_REMOVABLE',
          '그룹장은 해제할 수 없습니다. 그룹장을 먼저 바꿔 주세요.',
        );
      if (hasPendingSubmission(db, group.id, enrollmentId))
        throw conflict(
          'GROUP_HAS_PENDING_SUBMISSIONS',
          '승인 대기 중인 제출에 포함된 회원입니다. 제출을 처리한 뒤 해제해 주세요.',
        );
      // ADV 팀은 그 구성원의 주차 출결도 함께 지워진다(외래 키).
      execute(db, 'DELETE FROM group_membership WHERE group_id = ? AND enrollment_id = ?', [
        group.id,
        enrollmentId,
      ]);
      bumpVersion(db, group);
      const detail = groupDetailOf(db, group.id);
      return ok({
        group_id: detail.id,
        member_count: detail.member_count,
        members: detail.members,
        version: detail.version,
      });
    },
  },
  {
    method: 'PUT',
    pattern: `${BASE}/groups/:groupId/leader`,
    summary:
      'ATT-31 그룹장 지정. 기존 그룹장은 자동 해제되고, 맡은 그룹이 더 없는 HOST 계정은 지운다',
    audit: groupAudit('TEAM_UPDATE'),
    handler: ({ db, params, body }) => {
      requireGroupWrite(db);
      const group = groupRowOrThrow(db, params.groupId);
      assertSeasonWritable(db, group.activity_season_id);
      const input = readBody(body);
      assertVersion(group, input);
      if (input.enrollment_id === null)
        throw invalid('그룹장은 해제만 할 수 없습니다. 새 그룹장을 골라 주세요.');
      const enrollmentId = enrollmentIdOf(input);
      const memberId = memberIdOfEnrollment(db, enrollmentId, group.activity_season_id);
      // 기존 그룹장을 해제하기 전에 새 그룹장의 탈퇴·제명을 거부한다(ATT-31).
      assertLeaderEligible(db, memberId);
      const previous = leaderOf(db, group);
      if (group.leader_enrollment_id === enrollmentId) {
        return ok({
          leader: previous,
          previous_leader: null,
          previous_leader_account_removed: false,
          changed: false,
          version: group.version,
        });
      }
      if (!membersOf(db, group.id).some((item) => item.enrollment_id === enrollmentId))
        throw invalid('그룹장은 이 그룹의 구성원 중에서 골라 주세요.');
      assignLeader(db, group.id, enrollmentId);
      const removed = cleanupHostAccounts(db, [group.leader_member_id]).length > 0;
      bumpVersion(db, group);
      const next = groupRowOrThrow(db, group.id);
      return ok({
        leader: leaderOf(db, next),
        previous_leader: previous,
        previous_leader_account_removed: removed,
        changed: true,
        version: next.version,
      });
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/groups/:groupId/planned-sessions`,
    summary:
      'ATT-32 스터디 계획 회차 정정. 기간 하한(방학 7·학기 10) 이상이고 이미 쓴 회차보다 작을 수 없다',
    audit: groupAudit('TEAM_UPDATE'),
    handler: ({ db, params, body }) => {
      requireGroupWrite(db);
      const group = groupRowOrThrow(db, params.groupId);
      if (group.period_type === null) throw invalid('계획 회차는 스터디에만 있습니다.');
      if (seasonOrThrow(db, group.activity_season_id).status !== 'ACTIVE')
        throw conflict('SEASON_NOT_ACTIVE', '진행 중인 반기에서만 계획 회차를 정정할 수 있습니다.');
      const input = readBody(body);
      assertVersion(group, input);
      const periodType = group.period_type;
      const plannedSessions = plannedSessionsOf(input, periodType);
      const maxUsed = maxUsedRoundOf(db, group.id);
      if (plannedSessions < maxUsed)
        throw conflict(
          'PLANNED_SESSIONS_BELOW_ROUNDS',
          `이미 ${maxUsed}회차까지 출결을 기록해 계획 회차를 그보다 줄일 수 없습니다.`,
        );
      execute(db, 'UPDATE activity_group SET planned_sessions = ? WHERE id = ?', [
        plannedSessions,
        group.id,
      ]);
      bumpVersion(db, group);
      return ok({
        group_id: group.id,
        planned_sessions: plannedSessions,
        period_type: periodType,
        period_min_sessions: PLANNED_SESSIONS_MIN[periodType],
        max_used_round_no: maxUsed,
        min_allowed: Math.max(PLANNED_SESSIONS_MIN[periodType], maxUsed),
        version: group.version + 1,
      });
    },
  },
];
