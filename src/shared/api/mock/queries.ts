/**
 * 여러 라우트가 함께 쓰는 조회 함수. 응답 형태(DTO)는 각 entity의 model/dto.ts에 있고,
 * 화면 쪽 API 함수(각 entity의 api 폴더)와 이 임시 API가 같은 타입을 쓴다.
 */
import type { Database } from 'sql.js';

import type {
  AttendanceRecordDto,
  SessionDto,
  SessionSummaryDto,
  StatusCounts,
  SubType,
} from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import type { WeekInfo, WeekStatus } from '@/entities/attendance/model/week';
import type { PeriodType } from '@/entities/study-team/model/groupDto';
import type {
  SemesterAttendanceKind,
  SemesterDto,
  SemesterWeekDto,
} from '@/entities/cohort/model/dto';
import {
  type MemberDto,
  type StudyKind,
  type StudyPeriod,
  TEAM_API_PATHS,
  type TeamDto,
  type TeamGroup,
} from '@/entities/study-team/model/dto';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { resolveFileUrl } from '@/shared/lib/file';
import { resolveImageUrl } from '@/shared/lib/imagePath';

import { ApiError } from './router';

export type { SubType } from '@/entities/attendance/model/dto';
export type {
  MemberDto,
  StudyKind,
  StudyPeriod,
  TeamDto,
  TeamGroup,
} from '@/entities/study-team/model/dto';

export const TEAM_GROUPS: readonly TeamGroup[] = ['STUDY', 'ADV', 'BASE'];
export const TEAM_PATHS = TEAM_API_PATHS;
export const STUDY_PERIODS: readonly StudyPeriod[] = ['방학', '학기'];
/** 임시 DB의 기간 이름을 API 기간 값으로 바꾼다. */
export const PERIOD_TYPE_OF = { 방학: 'VACATION', 학기: 'SEMESTER' } as const satisfies Record<
  StudyPeriod,
  PeriodType
>;
export const STUDY_KINDS: readonly StudyKind[] = ['GENERAL', 'MENTORING'];
export const MENTORING_SUB_TYPES: readonly SubType[] = ['멘멘', '친바'];
export const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = [
  'present',
  'late',
  'earlyLeave',
  'absent',
  'excusedAbsent',
  'remote',
  'unexcusedLate',
  'unexcusedAbsent',
  'unmarked',
];

export const notFound = (message: string) => new ApiError(404, 'NOT_FOUND', message);

// ───────────────────────────── 반기·주차 ─────────────────────────────

interface SemesterRow extends Record<string, unknown> {
  cohort: number;
  semester_label: string;
  start_date: string;
  end_date: string;
  is_current: number;
  is_preparing: number;
  adv_term: number | null;
  adv_leader_entry_from_week_no: number | null;
}

function toSemesterDto(db: Database, row: SemesterRow): SemesterDto {
  const weeks = semesterWeeks(db, row.cohort);
  const currentWeekNum = currentWeekNumOf(weeks);
  return {
    cohort: row.cohort,
    semester: row.semester_label,
    startDate: row.start_date,
    endDate: row.end_date,
    isCurrent: row.is_current === 1,
    status: row.is_current === 1 ? 'ACTIVE' : row.is_preparing === 1 ? 'PREPARING' : 'ENDED',
    advTerm: row.adv_term,
    advLeaderEntryFromWeek: row.adv_leader_entry_from_week_no,
    memberTerms: queryAll<{ term: number }>(
      db,
      'SELECT term FROM semester_member_terms WHERE cohort = ? ORDER BY term',
      [row.cohort],
    ).map((item) => item.term),
    currentWeekNum,
    currentPeriod: weeks.find((week) => week.weekNum === currentWeekNum)?.period ?? null,
    attendanceKinds: attendanceKindsOf(db, row.cohort),
  };
}

/** 반기에 출결이 등록된 구분: 그 반기의 팀(BASE·ADV·스터디)과 행사가 있는지. */
function attendanceKindsOf(db: Database, cohort: number): SemesterAttendanceKind[] {
  const teamGroups = queryAll<{ group_type: 'BASE' | 'ADV' | 'STUDY' }>(
    db,
    'SELECT group_type FROM all_groups WHERE semester_cohort = ? GROUP BY group_type ORDER BY group_type',
    [cohort],
  ).map((row) => row.group_type);
  const hasEvents =
    queryAll<{ id: string }>(db, 'SELECT id FROM events WHERE semester_cohort = ? LIMIT 1', [
      cohort,
    ]).length > 0;
  return [...teamGroups, ...(hasEvents ? (['EVENT'] as const) : [])];
}

/** 지운 반기(deleted_at)는 목록·조회에서 뺀다. 뒤에 붙이는 조건은 AND로 잇는다. */
const SEMESTER_SELECT =
  'SELECT cohort, semester_label, start_date, end_date, is_current, is_preparing, adv_term, adv_leader_entry_from_week_no FROM cohorts WHERE deleted_at IS NULL';

/** 진행·종료 반기(큰 기수부터). 준비 반기는 includePreparing일 때만 넣는다(반기 관리 화면). */
export function listSemesters(db: Database, includePreparing = false): SemesterDto[] {
  return queryAll<SemesterRow>(
    db,
    `${SEMESTER_SELECT} ${includePreparing ? '' : 'AND is_preparing = 0'} ORDER BY cohort DESC`,
  ).map((row) => toSemesterDto(db, row));
}

export function semesterByCohort(db: Database, cohort: number): SemesterDto | null {
  const row = queryAll<SemesterRow>(db, `${SEMESTER_SELECT} AND cohort = ?`, [cohort])[0];
  return row ? toSemesterDto(db, row) : null;
}

export function currentSemester(db: Database): SemesterDto {
  const row = queryAll<SemesterRow>(db, `${SEMESTER_SELECT} AND is_current = 1`)[0];
  if (!row) throw new ApiError(409, 'NO_CURRENT_SEMESTER', '현재 반기가 지정되어 있지 않습니다.');
  return toSemesterDto(db, row);
}

/** 현재 반기 다음으로 등록된 반기. 없으면 null. */
function registeredNextSemester(db: Database): SemesterDto | null {
  const row = queryAll<SemesterRow>(
    db,
    `${SEMESTER_SELECT}
        AND cohort > (SELECT cohort FROM cohorts WHERE is_current = 1)
      ORDER BY cohort LIMIT 1`,
  )[0];
  return row ? toSemesterDto(db, row) : null;
}

export const canCreateNextSemester = (db: Database): boolean => registeredNextSemester(db) === null;

/**
 * 현재 반기 바로 다음 반기의 값. 기수 번호·ADV 기수·점수 집계 대상 기수는 하나씩 올리고,
 * 반기 표기와 기간은 상반기(1~6월)·하반기(7~12월)를 번갈아 정한다. 예: 26-2(27) → 27-1(28)
 */
function plannedNextSemester(current: SemesterDto): SemesterDto {
  const [year, half] = current.semester.split('-').map(Number);
  const nextYear = half === 2 ? year + 1 : year;
  const nextHalf = half === 2 ? 1 : 2;
  const fullYear = 2000 + nextYear;
  return {
    cohort: current.cohort + 1,
    semester: `${String(nextYear).padStart(2, '0')}-${nextHalf}`,
    startDate: nextHalf === 1 ? `${fullYear}-01-01` : `${fullYear}-07-01`,
    endDate: nextHalf === 1 ? `${fullYear}-06-30` : `${fullYear}-12-31`,
    isCurrent: false,
    status: 'PREPARING',
    advTerm: current.advTerm === null ? null : current.advTerm + 1,
    advLeaderEntryFromWeek: current.advLeaderEntryFromWeek,
    memberTerms: current.memberTerms.map((term) => term + 1),
    currentWeekNum: null,
    currentPeriod: null,
    attendanceKinds: [],
  };
}

/** 다음 반기. 등록되어 있으면 그 반기, 없으면 '새 반기 시작' 때 등록될 반기의 값(아직 저장하지 않음). */
export function nextSemester(db: Database): SemesterDto {
  return registeredNextSemester(db) ?? plannedNextSemester(currentSemester(db));
}

/**
 * 반기를 등록한다. 주차는 모두 진행 예정으로 만든다.
 * ADV 팀장 입력 시작 주차를 주지 않으면 DB 기본값(4주차)이다.
 */
export function insertSemester(
  db: Database,
  semester: Omit<SemesterDto, 'advLeaderEntryFromWeek'> & {
    advLeaderEntryFromWeek?: number | null;
  },
): void {
  execute(
    db,
    `INSERT INTO cohorts (cohort, semester_label, start_date, end_date, is_current, is_preparing, adv_term,
                          adv_leader_entry_from_week_no)
     VALUES (?, ?, ?, ?, 0, ?, ?, COALESCE(?, 4))`,
    [
      semester.cohort,
      semester.semester,
      semester.startDate,
      semester.endDate,
      semester.status === 'PREPARING' ? 1 : 0,
      semester.advTerm,
      semester.advLeaderEntryFromWeek ?? null,
    ],
  );
  // 점수 대상 기수(memberTerms)는 반기의 BASE·ADV 기수로 정해져 따로 저장하지 않는다(semester_member_terms 뷰).
  execute(
    db,
    "INSERT INTO semester_weeks (cohort, week_id, status) SELECT ?, id, 'UPCOMING' FROM weeks",
    [semester.cohort],
  );
}

/** 반기 표기(예: '26-2')로 반기를 찾는다. 값이 없으면 현재 반기. 등록되지 않은 반기면 404. */
export function resolveSemester(db: Database, label: string | null | undefined): SemesterDto {
  if (!label) return currentSemester(db);
  const row = queryAll<SemesterRow>(db, `${SEMESTER_SELECT} AND semester_label = ?`, [label])[0];
  if (!row) throw notFound(`등록되지 않은 반기입니다: ${label}`);
  return toSemesterDto(db, row);
}

/**
 * 반기의 주차별 진행 상태와 날짜. 상태 행이 없는 주차는 진행 예정이다.
 * 반기 관리에서 정한 활동별 날짜·휴강도 함께 돌려준다(출결 화면이 같은 DB 값을 보도록).
 */
export function semesterWeeks(db: Database, cohort: number): SemesterWeekDto[] {
  return queryAll<{
    week_num: number;
    label: string;
    period: StudyPeriod;
    status: WeekStatus;
    date: string | null;
  }>(
    db,
    `SELECT w.week_num, w.label, w.period, COALESCE(sw.status, 'UPCOMING') AS status, d.date
       FROM weeks w
       LEFT JOIN semester_weeks sw ON sw.cohort = ? AND sw.week_id = w.id
       LEFT JOIN cohort_week_dates d ON d.cohort = ? AND d.week_num = w.week_num
      ORDER BY w.week_num`,
    [cohort, cohort],
  ).map((row) => ({
    weekNum: row.week_num,
    label: row.label,
    period: row.period,
    status: row.status,
    date: row.date,
  }));
}

export function findSemesterWeek(db: Database, cohort: number, weekNum: number): SemesterWeekDto {
  const week = semesterWeeks(db, cohort).find((item) => item.weekNum === weekNum);
  if (!week) throw notFound(`${weekNum}주차가 없습니다.`);
  return week;
}

/** 반기의 지금 주차: 진행 중인 마지막 주차 → 종료된 마지막 주차. 모두 진행 예정이면 null. */
function currentWeekNumOf(weeks: readonly SemesterWeekDto[]): number | null {
  const open = weeks.filter((week) => week.status === 'OPEN').at(-1);
  if (open) return open.weekNum;
  return weeks.filter((week) => week.status === 'CLOSED').at(-1)?.weekNum ?? null;
}

/** 화면이 처음 보여줄 주차: 지금 주차, 반기 시작 전이면 첫 주차. */
export function defaultWeekNumOf(weeks: readonly SemesterWeekDto[]): number {
  return currentWeekNumOf(weeks) ?? weeks[0]?.weekNum ?? 1;
}

export function weekIdOf(db: Database, weekNum: number): string {
  const row = queryAll<{ id: string }>(db, 'SELECT id FROM weeks WHERE week_num = ?', [weekNum])[0];
  if (!row) throw notFound(`${weekNum}주차가 없습니다.`);
  return row.id;
}

// ───────────────────────────── 팀 ─────────────────────────────

interface TeamRow extends Record<string, unknown> {
  id: string;
  group_type: TeamGroup;
  cohort: number;
  track: string;
  team_name: string;
  study_name: string;
  kind: StudyKind;
  period: StudyPeriod;
  leader_id: number | null;
  leader_name: string | null;
  schedule: string;
  description: string;
  created_at: string;
  semester_cohort: number | null;
  semester_label: string | null;
  planned_sessions: number | null;
  version: number;
}

const TEAM_SELECT = `SELECT t.id, t.group_type, t.cohort, t.track, t.team_name, t.study_name, t.kind, t.period,
                            t.leader_id, u.name AS leader_name, t.schedule, t.description, t.created_at,
                            t.semester_cohort, c.semester_label, t.planned_sessions, t.version
                       FROM all_groups t
                       LEFT JOIN cohorts c ON c.cohort = t.semester_cohort
                       LEFT JOIN member u ON u.id = t.leader_id
                       LEFT JOIN tracks tr ON tr.code = t.track`;

const toTeamDto = (row: TeamRow): TeamDto => ({
  id: row.id,
  group: row.group_type,
  cohort: row.cohort,
  semester: row.semester_label,
  track: row.track,
  teamName: row.team_name,
  studyName: row.study_name,
  kind: row.kind,
  period: row.period,
  leaderId: row.leader_id,
  leaderName: row.leader_name,
  schedule: row.schedule,
  description: row.description,
  createdAt: row.created_at,
  ...(row.group_type === 'STUDY' && { plannedSessions: row.planned_sessions }),
  version: row.version,
});

export interface TeamFilter {
  group?: TeamGroup;
  /** 팀이 출결을 진행하는 반기의 기수 번호. */
  semesterCohort?: number;
  /** 활동 기수(ADV는 회원 기수). */
  cohort?: number;
  period?: StudyPeriod;
  kind?: StudyKind;
  track?: string;
}

/** 조건에 맞는 팀을 멘멘 스터디 → 일반(그 외) → 부문 순서 → 생성 순서로 돌려준다. */
export function listTeams(db: Database, filter: TeamFilter): TeamDto[] {
  return queryAll<TeamRow>(
    db,
    `${TEAM_SELECT}
      WHERE (?1 IS NULL OR t.group_type = ?1)
        AND (?2 IS NULL OR t.semester_cohort = ?2)
        AND (?3 IS NULL OR t.period = ?3)
        AND (?4 IS NULL OR t.kind = ?4)
        AND (?5 IS NULL OR t.track = ?5)
        AND (?6 IS NULL OR t.cohort = ?6)
      ORDER BY CASE t.kind WHEN 'MENTORING' THEN 0 ELSE 1 END, tr.sort_order, t.sort_no`,
    [
      filter.group ?? null,
      filter.semesterCohort ?? null,
      filter.period ?? null,
      filter.kind ?? null,
      filter.track ?? null,
      filter.cohort ?? null,
    ],
  ).map(toTeamDto);
}

/** 팀을 찾는다. group을 주면 그 구분의 팀이 아닐 때도 404로 본다(다른 경로로 접근한 경우). */
export function findTeam(db: Database, teamId: string, group?: TeamGroup): TeamDto {
  const row = queryAll<TeamRow>(db, `${TEAM_SELECT} WHERE t.id = ?`, [teamId])[0];
  if (!row || (group && row.group_type !== group)) throw notFound('팀을 찾을 수 없습니다.');
  return toTeamDto(row);
}

// ───────────────────────────── 팀원 ─────────────────────────────

export function listMembers(db: Database, teamId: string): MemberDto[] {
  return queryAll<MemberDto & Record<string, unknown>>(
    db,
    // 이름은 동아리원 명단(member)의 지금 값, 기수·부문은 팀에 넣을 때의 값(member_history)이다. 스터디는 이력이 없어 지금 값을 쓴다.
    `SELECT tm.id, tm.user_id AS userId, u.name AS name,
            COALESCE(m.term, u.term) AS term, COALESCE(m.track, u.track) AS track,
            e.parallel_track AS parallelTrack
       FROM all_group_members tm
       JOIN member u ON u.id = tm.user_id
       JOIN all_groups g ON g.id = tm.team_id
       LEFT JOIN member_history m ON m.id = tm.member_id
       LEFT JOIN member_enrollment e
         ON e.member_id = tm.user_id AND e.activity_season_id = g.semester_cohort AND e.deleted_at IS NULL
      WHERE tm.team_id = ?
      ORDER BY tm.sort_order, tm.id`,
    [teamId],
  );
}

// ───────────────────────────── 출결 ─────────────────────────────

function countStatuses(records: readonly AttendanceRecordDto[]): StatusCounts {
  const counts = Object.fromEntries(
    ATTENDANCE_STATUSES.map((status) => [status, 0]),
  ) as StatusCounts;
  records.forEach((record) => {
    counts[record.status] += 1;
  });
  return counts;
}

/** 스터디의 회차별 출결을 주차 출결 모양으로 바꾼다. 공식 기록이 있는 회차만 있고, 기록이 없는 구성원은 미정이다. */
/** 승인된 제출이 없는 회차의 완료 판정. 공식 출결표처럼 친바를 뺀 칸이 모두 직접 입력이어야 한다. */
function isDirectComplete(
  records: readonly { round_no: number; sub_type: SubType; source: string | null }[],
  roundNo: number,
): boolean {
  const required = records.filter(
    (record) => record.round_no === roundNo && record.sub_type !== '친바',
  );
  return required.length > 0 && required.every((record) => record.source === 'DIRECT');
}

function loadStudySessions(db: Database, groupId: string): SessionDto[] {
  const records = queryAll<{
    round_no: number;
    member_id: string;
    sub_type: SubType;
    status: AttendanceStatus;
    source: string | null;
  }>(
    db,
    `SELECT r.round_no, m.id AS member_id, rec.source,
            CASE s.study_row WHEN 'MENMEN' THEN '멘멘' WHEN 'CHINBA' THEN '친바' ELSE '' END AS sub_type,
            CASE rec.status WHEN 'PRESENT' THEN 'present' WHEN 'ABSENT_STUDY' THEN 'absent' ELSE 'unmarked' END AS status
       FROM study_round r
       JOIN attendance_session s ON s.study_round_id = r.id
       JOIN all_group_members m ON m.team_id = ?1
       JOIN member_enrollment e ON e.member_id = m.user_id AND e.activity_season_id = s.activity_season_id
       LEFT JOIN attendance_record rec ON rec.session_id = s.id AND rec.enrollment_id = e.id
      WHERE r.group_id = CAST(?1 AS INTEGER)
      ORDER BY m.sort_order, m.id, sub_type`,
    [groupId],
  );
  return queryAll<{
    round_no: number;
    week_num: number;
    label: string;
    period: StudyPeriod;
    week_status: WeekInfo['status'];
    submitted_at: string | null;
    photo_url: string | null;
    pdf_url: string | null;
  }>(
    db,
    // shortcut: 학기 스터디의 n회차는 8 + n번째 주차로 본다. 예전 점수 API를 회차 기준으로 바꾸면 지운다.
    // 주차 표(1~16주)에 없는 회차도 빠지지 않게 주차는 바깥 조인으로 읽고, 기간은 그룹의 기간에서 읽는다.
    `SELECT r.round_no, r.round_no + CASE p.period_type WHEN 'SEMESTER' THEN 8 ELSE 0 END AS week_num,
            COALESCE(w.label, r.round_no || '회차') AS label,
            CASE p.period_type WHEN 'VACATION' THEN '방학' ELSE '학기' END AS period,
            COALESCE(sw.status, 'UPCOMING') AS week_status,
            sub.submitted_at,
            (SELECT s3_key FROM submission_evidence x
              WHERE x.submission_id = sub.id AND x.evidence_type = 'PHOTO' AND x.replaced_at IS NULL LIMIT 1) AS photo_url,
            (SELECT s3_key FROM submission_evidence x
              WHERE x.submission_id = sub.id AND x.evidence_type = 'PDF' AND x.replaced_at IS NULL LIMIT 1) AS pdf_url
       FROM study_round r
       JOIN activity_group g ON g.id = r.group_id
       JOIN season_period p ON p.id = g.season_period_id
       LEFT JOIN weeks w
         ON w.week_num = r.round_no + CASE p.period_type WHEN 'SEMESTER' THEN 8 ELSE 0 END
        AND w.period = CASE p.period_type WHEN 'VACATION' THEN '방학' ELSE '학기' END
       LEFT JOIN semester_weeks sw ON sw.cohort = g.activity_season_id AND sw.week_id = w.id
       LEFT JOIN attendance_submission sub ON sub.group_id = g.id AND sub.round_no = r.round_no AND sub.status = 'CONFIRMED'
      WHERE r.group_id = CAST(? AS INTEGER)
      ORDER BY r.round_no`,
    [groupId],
  ).map((row) => ({
    weekNum: row.week_num,
    weekLabel: row.label,
    period: row.period,
    weekStatus: row.week_status,
    submitted: row.submitted_at !== null || isDirectComplete(records, row.round_no),
    submittedAt: row.submitted_at,
    photo: row.photo_url ? { url: resolveFileUrl(row.photo_url), name: null, size: null } : null,
    pdf: row.pdf_url ? { url: resolveFileUrl(row.pdf_url), name: null, size: null } : null,
    records: records
      .filter((record) => record.round_no === row.round_no)
      .map((record) => ({
        memberId: record.member_id,
        subType: record.sub_type,
        status: record.status,
        memo: null,
      })),
  }));
}

/** 팀의 주차별 출결(제출 상태·사진·PDF·팀원별 기록). weekNum을 주면 그 주차만 돌려준다. */
export function loadSessions(db: Database, teamId: string, weekNum?: number): SessionDto[] {
  // 숫자 id는 스터디(activity_group.id)다. teams.id는 모두 글자로 시작한다.
  if (/^\d+$/.test(teamId))
    return loadStudySessions(db, teamId).filter(
      (session) => weekNum === undefined || session.weekNum === weekNum,
    );
  const records = queryAll<{
    week_id: string;
    member_id: string;
    sub_type: SubType;
    status: AttendanceStatus;
    memo: string | null;
  }>(
    db,
    `SELECT r.week_id, r.member_id, r.sub_type, r.status, r.memo
       FROM attendance_records r
       JOIN team_members tm ON tm.id = r.member_id
      WHERE r.team_id = ?
      ORDER BY tm.sort_order, r.member_id, r.sub_type`,
    [teamId],
  );

  return queryAll<{
    week_id: string;
    week_num: number;
    label: string;
    period: StudyPeriod;
    week_status: WeekInfo['status'];
    submitted: number;
    submitted_at: string | null;
    image_path: string | null;
    image_url: string | null;
    image_name: string | null;
    image_size: string | null;
    pdf_url: string | null;
    pdf_name: string | null;
    pdf_size: string | null;
  }>(
    db,
    `SELECT s.week_id, w.week_num, w.label, w.period, COALESCE(sw.status, 'UPCOMING') AS week_status,
            s.submitted, s.submitted_at,
            i.path AS image_path, i.url AS image_url, i.original_name AS image_name, i.size_label AS image_size,
            s.pdf_url, s.pdf_name, s.pdf_size
       FROM attendance_sessions s
       JOIN weeks w ON w.id = s.week_id
       JOIN team_semesters ts ON ts.team_id = s.team_id
       LEFT JOIN semester_weeks sw ON sw.cohort = ts.semester_cohort AND sw.week_id = s.week_id
       LEFT JOIN images i ON i.id = s.image_id
      WHERE s.team_id = ? AND (? IS NULL OR w.week_num = ?)
      ORDER BY w.week_num`,
    [teamId, weekNum ?? null, weekNum ?? null],
  ).map((row) => ({
    weekNum: row.week_num,
    weekLabel: row.label,
    period: row.period,
    weekStatus: row.week_status,
    submitted: row.submitted === 1,
    submittedAt: row.submitted_at,
    photo: row.image_path
      ? {
          url: resolveImageUrl({ path: row.image_path, url: row.image_url }),
          name: row.image_name,
          size: row.image_size,
        }
      : null,
    pdf: row.pdf_url
      ? { url: resolveFileUrl(row.pdf_url), name: row.pdf_name, size: row.pdf_size }
      : null,
    records: records
      .filter((record) => record.week_id === row.week_id)
      .map((record) => ({
        memberId: record.member_id,
        subType: record.sub_type,
        status: record.status,
        memo: record.memo,
      })),
  }));
}

export function summarizeSession(session: SessionDto): SessionSummaryDto {
  return {
    weekNum: session.weekNum,
    weekStatus: session.weekStatus,
    submitted: session.submitted,
    submittedAt: session.submittedAt,
    hasPhoto: session.photo !== null,
    hasPdf: session.pdf !== null,
    counts: countStatuses(session.records),
  };
}
