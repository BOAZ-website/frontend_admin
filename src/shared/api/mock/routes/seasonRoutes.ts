/**
 * 반기 관리 임시 API. 경로·필드·응답 포장·오류 코드는 백엔드 명세 그대로다
 * (ATT-01~05, 08~11, 82, 83 확정 / ATT-12, 18, 19, 21, 22 협의 중, 2026-11-20 기준).
 * 성공 응답은 { status, data }로 감싼다. 반기 id는 임시 DB의 activity_season.id다.
 * 출결 화면이 쓰는 옛 반기 API(/api/v1/semesters)는 commonRoutes.ts에 그대로 있다.
 */
import { positiveIntOf } from '@/shared/lib/inputFormat';
import type { Database } from 'sql.js';

import { updateSemesterSchedule } from '@/entities/cohort/api/semesterRepository';
import type { DateRange, SemesterActivity } from '@/entities/cohort/model/dto';
import { commonWeeksOf, MAX_VOID_WEEKS } from '@/entities/cohort/model/schedule';
import type {
  ArchiveReadiness,
  BaseWeekday,
  DayOfWeekValue,
  Enrollment,
  HalfValue,
  PeriodTypeValue,
  SeasonDetail,
  SeasonPreview,
  SeasonRoleValue,
  SeasonStatusValue,
} from '@/entities/cohort/model/seasonDto';
import {
  isValidReason,
  REASON_MAX_LENGTH,
  REASON_MIN_LETTERS,
} from '@/entities/attendance/model/reason';
import {
  PARALLEL_QUIT_TYPES,
  type ParallelQuitType,
} from '@/entities/score-rule/model/parallelScore';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';
import { isValidIsoDate, localDateTime } from '@/shared/lib/date';
import { TRACKS, type Track } from '@/entities/track/model/track';

import { cleanupHostAccounts } from '../hostCleanup';
import { parallelRuleKeyOf } from '../parallelScore';
import { ApiError, type MockRequest, type MockRoute, type RouteAudit } from '../router';
import {
  advWeekCountOf,
  enrollmentListOf,
  enrollmentsOf,
  findSeasonRow,
  firstWeeksOf,
  listSeasonRows,
  periodWeekNoOf,
  seasonDetailOf,
  seasonListItemOf,
  seasonRowOrThrow,
  seasonWeeksOf,
  currentSeasonOf,
  termOptionsOf,
  weekRowsOf,
  yearOf,
  type SeasonRow,
  type WeekRow,
  activityWeekNosOf,
} from '../seasonQueries';
import { semesterRecordCounts, voidImpactOf } from '../semesterOps';
import { type Body, readBody } from '../validate';
import { hasPermission, requireAny } from './adminAccountRoutes';
import { freezeSeasonScores } from './seasonScoreRoutes';

const BASE = '/api/v1/admin/attendance';
const NAME_PATTERN = /^\d{2}-[12]$/;
const MAX_NOTE_LENGTH = 500;
/** ADV 리더 입력 시작 주차 기본값: ADV 활동 주차 번호 4(ATT-03, BE 6차 회의 3-2). */
const DEFAULT_ADV_ENTRY_NO = 4;
const HALVES: readonly HalfValue[] = ['H1', 'H2'];
const ROLES: readonly SeasonRoleValue[] = ['BASE', 'ADV', 'COMPLETED'];
const START_KEYS = [
  'base_start_on',
  'adv_start_on',
  'vacation_study_start_on',
  'semester_study_start_on',
] as const;
type StartKey = (typeof START_KEYS)[number];
const ACTIVITY_OF_START: Record<StartKey, SemesterActivity> = {
  base_start_on: 'BASE',
  adv_start_on: 'ADV',
  vacation_study_start_on: 'STUDY_VACATION',
  semester_study_start_on: 'STUDY_TERM',
};

/** 반기 조회 권한. 하나라도 있으면 group_id 없이 주차를 읽는다. */
const SEASON_READ = [
  'SEASON_CONFIG_WRITE',
  'ATTENDANCE_BASE_READ',
  'ATTENDANCE_ADV_READ',
  'ATTENDANCE_STUDY_READ',
  'ATTENDANCE_EVENT_READ',
  'ATTENDANCE_SCORE_READ',
];

function checkCurrentLeader(db: Database, groupId: number | null, memberId: number): void {
  const isLeader =
    groupId !== null &&
    queryAll(
      db,
      `SELECT 1 FROM admin_group_leader l JOIN member_enrollment e ON e.id = l.enrollment_id
        WHERE l.current_group_id = ? AND e.member_id = ? AND e.deleted_at IS NULL`,
      [groupId, memberId],
    ).length > 0;
  if (!isLeader) throw new ApiError(403, 'ACCESS_DENIED', '담당 그룹만 확인할 수 있습니다.');
}

function checkGroupOfSeason(db: Database, groupId: number, seasonId: number): void {
  const [group] = queryAll<{ activity_season_id: number }>(
    db,
    'SELECT activity_season_id FROM activity_group WHERE id = ? AND deleted_at IS NULL',
    [groupId],
  );
  if (!group) throw new ApiError(404, 'GROUP_NOT_FOUND', '그룹을 찾을 수 없습니다.');
  if (group.activity_season_id !== seasonId) throw invalid('이 반기의 그룹이 아닙니다.');
}

const ok = <T>(data: T) => ({ status: 200, data });
const created = <T>(data: T) => ({ status: 201, data });
const invalid = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);
const conflict = (code: string, message: string) => new ApiError(409, code, message);

function idParam(value: string | undefined, name: string): number {
  const id = positiveIntOf(value);
  if (id === null) {
    throw new ApiError(400, 'INVALID_PARAMETER_TYPE', `${name} 값은 양의 정수여야 합니다.`);
  }
  return id;
}

/** 명세에 없는 필드가 오면 400. */
function onlyKeys(body: Body, allowed: readonly string[]): void {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) throw invalid(`알 수 없는 필드입니다: ${unknown.join(', ')}`);
}

function dateOf(value: unknown, label: string): string {
  if (typeof value !== 'string' || !isValidIsoDate(value)) {
    throw invalid(`${label}은 YYYY-MM-DD 형식의 날짜여야 합니다.`);
  }
  return value;
}

function positiveInt(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw invalid(`${label}은 1 이상의 정수여야 합니다.`);
  }
  return value;
}

function oneOfValue<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw invalid(`${label} 값은 ${allowed.join(', ')} 중 하나여야 합니다.`);
  }
  return value as T;
}

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

function rangeOf(value: unknown, label: string): DateRange {
  const range = readBody(value);
  const startDate = dateOf(range.start_date, `${label} 시작일`);
  const endDate = dateOf(range.end_date, `${label} 종료일`);
  if (startDate > endDate) throw invalid(`${label} 시작일은 종료일보다 늦을 수 없습니다.`);
  if (weekdayOf(startDate) !== 1 || weekdayOf(endDate) !== 0) {
    throw invalid(`${label}은 월요일에 시작해 일요일에 끝나야 합니다.`);
  }
  return { startDate, endDate };
}

/** periods 배열을 기간 종류별로 읽는다. 같은 종류가 두 번 오면 400. */
function periodsOf(value: unknown): Partial<Record<PeriodTypeValue, DateRange>> {
  if (!Array.isArray(value)) throw invalid('periods는 배열이어야 합니다.');
  const result: Partial<Record<PeriodTypeValue, DateRange>> = {};
  value.forEach((item) => {
    const period = readBody(item);
    onlyKeys(period, ['period_type', 'start_date', 'end_date']);
    const type = oneOfValue(period.period_type, ['VACATION', 'SEMESTER'], 'period_type');
    if (result[type]) throw invalid('같은 기간 종류를 두 번 보낼 수 없습니다.');
    result[type] = rangeOf(period, type === 'VACATION' ? '방학' : '학기');
  });
  return result;
}

function checkNameHalf(name: string, half: HalfValue): void {
  if (!NAME_PATTERN.test(name)) throw invalid('name은 YY-N 형식이어야 합니다(N은 1 또는 2).');
  if (half !== (name.endsWith('-1') ? 'H1' : 'H2')) {
    throw invalid('name과 half가 맞지 않습니다(1은 H1, 2는 H2).');
  }
}

function checkNoOverlap(vacation: DateRange, term: DateRange): void {
  if (vacation.startDate <= term.endDate && term.startDate <= vacation.endDate) {
    throw new ApiError(400, 'SEASON_PERIOD_OVERLAP', '방학과 학기 기간이 겹칩니다.');
  }
}

/** BASE·ADV는 반기 전체, 방학 스터디는 방학, 학기 스터디는 학기 안이어야 한다. */
function checkStarts(starts: Record<StartKey, string>, vacation: DateRange, term: DateRange): void {
  const seasonStart = vacation.startDate < term.startDate ? vacation.startDate : term.startDate;
  const seasonEnd = vacation.endDate > term.endDate ? vacation.endDate : term.endDate;
  const inside = (date: string, from: string, to: string) => from <= date && date <= to;
  if (
    !inside(starts.base_start_on, seasonStart, seasonEnd) ||
    !inside(starts.adv_start_on, seasonStart, seasonEnd) ||
    !inside(starts.vacation_study_start_on, vacation.startDate, vacation.endDate) ||
    !inside(starts.semester_study_start_on, term.startDate, term.endDate)
  ) {
    throw invalid('활동 1주차 시작일이 허용 기간 밖입니다.');
  }
  // 시작일이 든 공통 주차가 1주차라(ATT-03) 방학과 학기 사이 쉬는 주는 시작일이 될 수 없다.
  const weeks = commonWeeksOf(vacation, term);
  if (
    !START_KEYS.every((key) =>
      weeks.some((week) => week.startDate <= starts[key] && starts[key] <= week.endDate),
    )
  ) {
    throw invalid('활동 1주차 시작일이 방학·학기 주 밖(쉬는 주)입니다.');
  }
}

const scheduleOf = (vacation: DateRange, term: DateRange, starts: Record<StartKey, string>) => ({
  vacation,
  term,
  starts: Object.fromEntries(
    START_KEYS.map((key) => [ACTIVITY_OF_START[key], starts[key]]),
  ) as Record<SemesterActivity, string>,
});

interface SeasonInput {
  name: string;
  half: HalfValue;
  baseTerm: number;
  advTerm: number;
  vacation: DateRange;
  term: DateRange;
  starts: Record<StartKey, string>;
  voidWeekNos: number[];
  baseWeekdays: BaseWeekday[];
}

const DAYS_OF_WEEK: readonly DayOfWeekValue[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

/** ATT-03·82 base_weekdays: 세 부문을 한 번씩. 없거나 겹치면 400. */
function baseWeekdaysOf(value: unknown): BaseWeekday[] {
  if (!Array.isArray(value)) throw invalid('base_weekdays 값이 필요합니다.');
  const weekdays = value.map((item: unknown) => {
    const row = readBody(item);
    onlyKeys(row, ['track', 'day_of_week']);
    return {
      track: oneOfValue(row.track, TRACKS, 'base_weekdays[].track'),
      day_of_week: oneOfValue(row.day_of_week, DAYS_OF_WEEK, 'base_weekdays[].day_of_week'),
    };
  });
  if (
    weekdays.length !== TRACKS.length ||
    new Set(weekdays.map((w) => w.track)).size !== TRACKS.length
  ) {
    throw invalid('base_weekdays에는 세 부문을 한 번씩 보내야 합니다.');
  }
  return weekdays;
}

/** ATT-03·82 요청 본문. 미리보기는 score_rule_set_id를 받지 않는다. */
function readSeasonInput(body: unknown, allowed: readonly string[]): SeasonInput {
  const input = readBody(body);
  onlyKeys(input, allowed);
  if (typeof input.name !== 'string') throw invalid('name 값이 필요합니다.');
  const half = oneOfValue(input.half, HALVES, 'half');
  checkNameHalf(input.name, half);
  const periods = periodsOf(input.periods);
  if (!periods.VACATION || !periods.SEMESTER || (input.periods as unknown[]).length !== 2) {
    throw invalid('periods에는 방학(VACATION)과 학기(SEMESTER)를 하나씩 보내야 합니다.');
  }
  checkNoOverlap(periods.VACATION, periods.SEMESTER);
  const starts = Object.fromEntries(
    START_KEYS.map((key) => [key, dateOf(input[key], key)]),
  ) as Record<StartKey, string>;
  checkStarts(starts, periods.VACATION, periods.SEMESTER);
  const voidWeekNos = input.void_week_nos ?? [];
  if (!Array.isArray(voidWeekNos) || !voidWeekNos.every((no) => Number.isInteger(no))) {
    throw invalid('void_week_nos는 주차 번호 배열이어야 합니다.');
  }
  const weeks = commonWeeksOf(periods.VACATION, periods.SEMESTER);
  const uniqueNos = [...new Set(voidWeekNos as number[])].sort((a, b) => a - b);
  if (uniqueNos.length > MAX_VOID_WEEKS) {
    throw new ApiError(
      400,
      'SEASON_VOID_WEEK_LIMIT_EXCEEDED',
      `휴강은 최대 ${MAX_VOID_WEEKS}주까지 지정할 수 있습니다.`,
    );
  }
  if (uniqueNos.some((no) => !weeks.some((week) => week.weekNo === no))) {
    throw invalid('반기에 없는 주차를 휴강으로 보냈습니다.');
  }
  const baseWeekdays = baseWeekdaysOf(input.base_weekdays);
  return {
    name: input.name,
    half,
    baseTerm: positiveInt(input.base_term, 'base_term'),
    advTerm: positiveInt(input.adv_term, 'adv_term'),
    vacation: periods.VACATION,
    term: periods.SEMESTER,
    starts,
    voidWeekNos: uniqueNos,
    baseWeekdays,
  };
}

const SEASON_INPUT_KEYS = [
  'name',
  'half',
  'base_term',
  'adv_term',
  'periods',
  ...START_KEYS,
  'void_week_nos',
  'base_weekdays',
];

const isSameYearHalf = (row: SeasonRow, name: string, half: HalfValue) =>
  row.year === yearOf(name) && row.half === half;

function scoreRuleSetIdOf(db: Database, value: unknown): number {
  const id = positiveInt(value, 'score_rule_set_id');
  if (queryAll(db, 'SELECT 1 FROM score_rules WHERE rowid = ?', [id]).length === 0) {
    throw new ApiError(404, 'SCORE_RULE_SET_NOT_FOUND', '점수 규칙 버전을 찾을 수 없습니다.');
  }
  return id;
}

/** BASE·ADV 기수의 활동 중 회원(자동 명단). */
const autoRosterOf = (db: Database, baseTerm: number, advTerm: number) =>
  queryAll<{ id: number; name: string; name_suffix: string | null; term: number; track: Track }>(
    db,
    `SELECT id, name, name_suffix, term, track FROM member
      WHERE status = 'ACTIVE' AND deleted_at IS NULL AND term IN (?, ?)
      ORDER BY CASE WHEN term = ? THEN 0 ELSE 1 END, term DESC, name`,
    [baseTerm, advTerm, baseTerm],
  );

const roleOfTerm = (term: number, baseTerm: number): 'BASE' | 'ADV' =>
  term === baseTerm ? 'BASE' : 'ADV';

function previewOf(db: Database, input: SeasonInput): SeasonPreview {
  const weeks = commonWeeksOf(input.vacation, input.term);
  const weekNoOf = (date: string) =>
    weeks.find((week) => week.startDate <= date && date <= week.endDate)?.weekNo ?? 1;
  const first = {
    base: { week_no: weekNoOf(input.starts.base_start_on) },
    adv: { week_no: weekNoOf(input.starts.adv_start_on) },
    vacation_study: { week_no: weekNoOf(input.starts.vacation_study_start_on) },
    semester_study: { week_no: weekNoOf(input.starts.semester_study_start_on) },
  };
  const previewWeekOf = (week: (typeof weeks)[number]) => ({
    week_no: week.weekNo,
    period_type: week.periodType,
    is_void: input.voidWeekNos.includes(week.weekNo),
  });
  const previewWeeks = weeks.map(previewWeekOf);
  const members = autoRosterOf(db, input.baseTerm, input.advTerm);
  // ADV 활동 주차가 4주 이상이면 기본값 4, 모자라면 null(ATT-03).
  const advWeekCount = previewWeeks.filter(
    (week) => activityWeekNosOf(first, week, previewWeeks).adv !== null,
  ).length;
  const rows = listSeasonRows(db);
  return {
    year: yearOf(input.name),
    half: input.half,
    conflicts: {
      duplicate_year_half: rows.some((row) => isSameYearHalf(row, input.name, input.half)),
      duplicate_base_term: rows.some((row) => row.base_term === input.baseTerm),
    },
    total_week_count: weeks.length,
    weeks: weeks.map((week) => {
      const inPeriod = weeks.filter((w) => w.periodType === week.periodType);
      return {
        week_no: week.weekNo,
        period_type: week.periodType,
        period_week_no: week.weekNo - inPeriod[0].weekNo + 1,
        start_date: week.startDate,
        end_date: week.endDate,
        is_void: input.voidWeekNos.includes(week.weekNo),
        activity_week_nos: activityWeekNosOf(first, previewWeekOf(week), previewWeeks),
      };
    }),
    first_weeks: first,
    adv_leader_entry_from_week_no:
      advWeekCount >= DEFAULT_ADV_ENTRY_NO ? DEFAULT_ADV_ENTRY_NO : null,
    roster_summary: (['BASE', 'ADV'] as const)
      .map((role) => ({
        term: role === 'BASE' ? input.baseTerm : input.advTerm,
        season_role: role,
        count: members.filter((m) => roleOfTerm(m.term, input.baseTerm) === role).length,
      }))
      .filter((item) => item.count > 0),
    roster_members: members.map((member) => ({
      member_id: member.id,
      name: member.name,
      name_suffix: member.name_suffix,
      term: member.term,
      track: member.track,
      season_role: roleOfTerm(member.term, input.baseTerm),
    })),
  };
}

/**
 * 기간을 바꾸면 주차를 다시 만든다. 같은 기간 종류의 같은 달력 주(월요일)는 주차 id·휴강을 그대로 두고 번호만 바꾼다(ATT-04).
 * 없어지는 주차와 바뀐 주차 번호를 돌려준다. 저장은 apply()를 불러야 한다.
 */
function planWeeks(db: Database, seasonId: number, vacation: DateRange, term: DateRange) {
  const old = weekRowsOf(db, seasonId);
  const next = commonWeeksOf(vacation, term).map((week) => ({
    ...week,
    id: old.find((w) => w.period_type === week.periodType && w.start_date === week.startDate)?.id,
  }));
  const removed = old.filter((w) => !next.some((week) => week.id === w.id));
  const weekNoAfter = (id: number) => next.find((week) => week.id === id)?.weekNo;
  const apply = () => {
    execute(
      db,
      'UPDATE season_period SET start_date = ?, end_date = ? WHERE activity_season_id = ? AND period_type = ?',
      [vacation.startDate, vacation.endDate, seasonId, 'VACATION'],
    );
    execute(
      db,
      'UPDATE season_period SET start_date = ?, end_date = ? WHERE activity_season_id = ? AND period_type = ?',
      [term.startDate, term.endDate, seasonId, 'SEMESTER'],
    );
    removed.forEach((w) => execute(db, 'DELETE FROM season_week WHERE id = ?', [w.id]));
    // 번호가 겹치지 않게 남는 주차를 먼저 큰 번호로 옮긴 뒤 새 번호를 준다(week_no는 1 이상이어야 한다).
    execute(db, 'UPDATE season_week SET week_no = week_no + 1000 WHERE activity_season_id = ?', [
      seasonId,
    ]);
    next.forEach((week) => {
      if (week.id !== undefined) {
        execute(db, 'UPDATE season_week SET week_no = ? WHERE id = ?', [week.weekNo, week.id]);
        return;
      }
      execute(
        db,
        `INSERT INTO season_week (activity_season_id, period_id, week_no, start_date, end_date)
         SELECT ?, id, ?, ?, ? FROM season_period WHERE activity_season_id = ? AND period_type = ?`,
        [seasonId, week.weekNo, week.startDate, week.endDate, seasonId, week.periodType],
      );
    });
  };
  return { removed, weekNoAfter, apply };
}

/** 저장된 ADV 리더 입력 시작 번호가 반기의 ADV 활동 주차 수 안인지 본다. 기간·시작일을 줄여 넘치면 400(ATT-04). */
function checkAdvEntryNo(db: Database, seasonId: number): void {
  const row = seasonRowOrThrow(db, seasonId);
  const no = row.adv_leader_entry_from_week_no;
  const weeks = weekRowsOf(db, seasonId);
  if (no !== null && no > advWeekCountOf(weeks, firstWeeksOf(row, weeks))) {
    throw invalid('ADV 팀장 입력 시작 주차가 ADV 활동 주차 수보다 큽니다.');
  }
}

export function seasonOfWeek(db: Database, weekId: number): { week: WeekRow; season: SeasonRow } {
  const seasonId = queryAll<{ activity_season_id: number }>(
    db,
    'SELECT activity_season_id FROM season_week WHERE id = ?',
    [weekId],
  )[0]?.activity_season_id;
  const season = seasonId === undefined ? undefined : findSeasonRow(db, seasonId);
  const week = season && weekRowsOf(db, season.id).find((w) => w.id === weekId);
  if (!season || !week) throw new ApiError(404, 'WEEK_NOT_FOUND', '주차를 찾을 수 없습니다.');
  return { week, season };
}

/**
 * 휴강을 바꾸면 멘멘 회차가 대응하는 주차가 밀리므로, 방학 스터디 기간 안 주차이고
 * 그 주차 이후(포함)에 멘멘 제출이나 공식 기록이 하나라도 있으면 바꿀 수 없다(ATT-09 SEASON_WEEK_IN_USE).
 * 회차는 진행일(study_round.held_on)이 그 주차 시작일 이후인 것으로 본다.
 */
function isMenmenWeekInUse(db: Database, season: SeasonRow, week: WeekRow): boolean {
  const studyStart = season.vacation_study_start_on;
  if (week.period_type !== 'VACATION' || studyStart === null || week.end_date < studyStart) {
    return false;
  }
  return (
    queryAll(
      db,
      `SELECT 1 FROM attendance_submission s
         JOIN activity_group g ON g.id = s.group_id
         JOIN season_week w ON w.id = s.week_id
        WHERE g.activity_season_id = ? AND g.study_kind = 'MENMEN' AND w.start_date >= ?
       UNION ALL
       SELECT 1 FROM attendance_record r
         JOIN attendance_session a ON a.id = r.session_id
         JOIN study_round sr ON sr.id = a.study_round_id
         JOIN activity_group g ON g.id = sr.group_id
        WHERE g.activity_season_id = ? AND g.study_kind = 'MENMEN' AND sr.held_on >= ?
       LIMIT 1`,
      [season.id, week.start_date, season.id, week.start_date],
    ).length > 0
  );
}

function readinessOf(db: Database, row: SeasonRow, periodId: number | null): ArchiveReadiness {
  const status = row.status;
  const weeks = weekRowsOf(db, row.id);
  const now = todayKst();
  const blockReason =
    status === 'DRAFT' ? 'SEASON_NOT_ACTIVE' : status === 'ARCHIVED' ? 'SEASON_ARCHIVED' : null;
  const last = weeks[weeks.length - 1];
  const period =
    periodId === null
      ? null
      : queryAll<{ id: number; period_type: PeriodTypeValue; end_date: string }>(
          db,
          'SELECT id, period_type, end_date FROM season_period WHERE id = ? AND activity_season_id = ?',
          [periodId, row.id],
        )[0];
  if (periodId !== null && !period) {
    throw new ApiError(404, 'SEASON_PERIOD_NOT_FOUND', '기간을 찾을 수 없습니다.');
  }
  const lastWeek = last
    ? {
        week_id: last.id,
        week_no: last.week_no,
        end_date: last.end_date,
        is_closed: now > last.end_date,
      }
    : null;
  // shortcut: 임시 DB에는 제출의 승인 대기 상태와 스터디 회차 계획이 없어 막는 항목을 만들지 않는다.
  // 마지막 주차가 끝났는지만 본다. 백엔드 연동 때 서버가 계산한 값으로 바뀐다.
  return {
    season_id: row.id,
    season_status: status,
    season_block_reason: blockReason,
    can_archive: period ? null : blockReason === null && lastWeek !== null && lastWeek.is_closed,
    last_week: lastWeek,
    period: period
      ? {
          period_id: period.id,
          period_type: period.period_type,
          end_date: period.end_date,
          is_closed: now > period.end_date,
          is_clear: true,
        }
      : null,
    blocker_counts: { pending_submission_count: 0, missing_submission_count: 0 },
    blocking_items: [],
    // 진행 예정·종료 반기는 목록을 비운다. 신입 경고는 방학 스터디 기준이라 학기 기간 점검에서도 비운다(ATT-10).
    newbie_study_missing:
      blockReason !== null || period?.period_type === 'SEMESTER'
        ? []
        : newbieStudyMissingOf(db, row.id),
  };
}

/**
 * 방학 스터디(멘멘·일반)에 하나도 속하지 않은 신입(BASE 등록). 탈퇴·제명은 뺀다. 기수 내림차순 → 이름 순.
 * 종료를 막지 않는 경고다(ATT-10, 스터디를 하지 않은 신입은 감점으로 처리).
 */
function newbieStudyMissingOf(db: Database, seasonId: number) {
  const rows = queryAll<{
    enrollment_id: number;
    member_id: number;
    name: string;
    name_suffix: string | null;
    term: number;
    track: Track;
    menmen_joined: number;
  }>(
    db,
    `SELECT e.id AS enrollment_id, e.member_id, u.name, u.name_suffix, u.term, u.track, e.menmen_joined
       FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.activity_season_id = ? AND e.deleted_at IS NULL AND e.season_role = 'BASE'
        AND u.status NOT IN ('WITHDRAWN', 'EXPELLED')
        AND NOT EXISTS (
          SELECT 1 FROM group_membership m
            JOIN activity_group g ON g.id = m.group_id
            JOIN season_period p ON p.id = g.season_period_id
           WHERE m.enrollment_id = e.id AND g.group_type = 'STUDY' AND g.deleted_at IS NULL
             AND p.period_type = 'VACATION')
      ORDER BY u.term DESC, u.name`,
    [seasonId],
  );
  return rows.map((row) => ({ ...row, menmen_joined: row.menmen_joined === 1 }));
}

/** 그 반기에 이 회원의 출결 기록이나 출결 제출 항목이 있는지(입력하지 않은 칸 제외). 승인하면 제출 항목이 출결이 된다. */
const hasAttendance = (db: Database, seasonId: number, memberId: number) =>
  queryAll(
    db,
    `SELECT 1 FROM attendance_record r JOIN member_enrollment e ON e.id = r.enrollment_id
      WHERE e.activity_season_id = ?1 AND e.member_id = ?2
     UNION ALL
     SELECT 1 FROM submission_item i JOIN member_enrollment e ON e.id = i.enrollment_id
      WHERE e.activity_season_id = ?1 AND e.member_id = ?2 LIMIT 1`,
    [seasonId, memberId],
  ).length > 0;

const groupKindsOf = (db: Database, seasonId: number, memberId: number) =>
  queryAll<{ group_type: 'ADV_TEAM' | 'STUDY'; study_kind: 'MENMEN' | 'GENERAL' | null }>(
    db,
    `SELECT g.group_type, g.study_kind
       FROM group_membership gm
       JOIN activity_group g ON g.id = gm.group_id AND g.deleted_at IS NULL
       JOIN member_enrollment e ON e.id = gm.enrollment_id
      WHERE g.activity_season_id = ? AND e.member_id = ?`,
    [seasonId, memberId],
  );

interface EnrollmentRecord {
  id: number;
  member_id: number;
  activity_season_id: number;
  season_role: SeasonRoleValue;
  version: number;
  deleted_at: string | null;
}

function liveEnrollment(db: Database, id: number): EnrollmentRecord {
  const row = queryAll<EnrollmentRecord & Record<string, unknown>>(
    db,
    'SELECT id, member_id, activity_season_id, season_role, version, deleted_at FROM member_enrollment WHERE id = ?',
    [id],
  )[0];
  if (!row || row.deleted_at !== null) {
    throw new ApiError(404, 'ENROLLMENT_NOT_FOUND', '명단 등록을 찾을 수 없습니다.');
  }
  return row;
}

function assertSeasonNotArchived(db: Database, seasonId: number): SeasonRow {
  const row = seasonRowOrThrow(db, seasonId);
  if (row.status === 'ARCHIVED') throw conflict('SEASON_ARCHIVED', '종료된 반기입니다.');
  return row;
}

function trackOf(value: unknown, label: string): Track | null {
  if (value === null) return null;
  return oneOfValue(value, TRACKS, label);
}

/**
 * 병행 포기 정보(ATT-21). 생략하면 유지, null이면 지운다. 저장할 [포기일, 종류, 사유]를 돌려준다.
 * 세 값은 모두 있거나 모두 없어야 하고, 병행 부문이 없으면 받지 않는다.
 */
function parallelQuitOf(
  db: Database,
  seasonId: number,
  input: Body,
  current: Enrollment,
  parallel: Track | null,
): [string | null, ParallelQuitType | null, string | null] {
  const on = 'parallel_quit_on' in input ? input.parallel_quit_on : current.parallel_quit_on;
  const type =
    'parallel_quit_type' in input ? input.parallel_quit_type : current.parallel_quit_type;
  const reason =
    'parallel_quit_reason' in input ? input.parallel_quit_reason : current.parallel_quit_reason;
  if (on === null && type === null && reason === null) return [null, null, null];
  if (on === null || type === null || reason === null)
    throw invalid('병행 포기일, 종류, 사유는 모두 입력하거나 모두 비워야 합니다.');
  if (!parallel) throw invalid('병행 부문이 없으면 병행 포기 정보를 넣을 수 없습니다.');
  if (typeof on !== 'string' || !isValidIsoDate(on))
    throw invalid('parallel_quit_on 값은 YYYY-MM-DD 날짜여야 합니다.');
  const [range] = queryAll<{ start: string | null; end: string | null }>(
    db,
    'SELECT MIN(start_date) AS start, MAX(end_date) AS end FROM season_period WHERE activity_season_id = ?',
    [seasonId],
  );
  if (!range?.start || !range.end || on < range.start || on > range.end)
    throw invalid('병행 포기일은 반기 기간 안이어야 합니다.');
  if (!isValidReason(reason))
    throw invalid(
      `병행 포기 사유는 공백과 특수기호를 빼고 ${REASON_MIN_LETTERS}자 이상, ${REASON_MAX_LENGTH}자 이하여야 합니다.`,
    );
  return [on, oneOfValue(type, PARALLEL_QUIT_TYPES, 'parallel_quit_type'), reason.trim()];
}

/** 이전 반기에 병행 감점(포기, 결석 초과)을 받은 회원은 다시 병행할 수 없다(ATT-19, ATT-21). 불가항력 포기는 막지 않는다. */
function assertParallelAllowed(db: Database, seasonId: number, memberIds: number[]): void {
  const blocked = memberIds.filter((memberId) =>
    queryAll<{ id: number }>(
      db,
      `SELECT activity_season_id AS id FROM member_enrollment
        WHERE member_id = ? AND activity_season_id <> ? AND deleted_at IS NULL
          AND parallel_track IS NOT NULL`,
      [memberId, seasonId],
    ).some(({ id }) => {
      const key = parallelRuleKeyOf(db, id, memberId, false);
      return key === 'PARALLEL_ABSENCE' || key === 'PARALLEL_QUIT';
    }),
  );
  if (blocked.length > 0) {
    throw new ApiError(
      409,
      'PARALLEL_NOT_ALLOWED',
      '병행 감점을 받은 회원은 다시 병행할 수 없습니다.',
      { member_ids: blocked.sort((a, b) => a - b) },
    );
  }
}

function noteOf(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value === '')
    throw invalid('note는 빈 값이 아닌 문자열이어야 합니다.');
  if (value.length > MAX_NOTE_LENGTH) throw invalid(`note는 ${MAX_NOTE_LENGTH}자 이하여야 합니다.`);
  return value;
}

function booleanOf(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw invalid(`${label} 값은 true 또는 false여야 합니다.`);
  return value;
}

const multiQuery = (query: URLSearchParams, key: string): string[] =>
  query
    .getAll(key)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);

function enumQuery<T extends string>(
  query: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T[] {
  const values = multiQuery(query, key);
  if (values.some((value) => !(allowed as readonly string[]).includes(value))) {
    throw new ApiError(
      400,
      'INVALID_PARAMETER_TYPE',
      `${key} 값은 ${allowed.join(', ')} 중 하나여야 합니다.`,
    );
  }
  return values as T[];
}

function booleanQuery(query: URLSearchParams, key: string): boolean {
  const value = query.get(key);
  if (value === null) return false;
  if (value !== 'true' && value !== 'false') {
    throw new ApiError(400, 'INVALID_PARAMETER_TYPE', `${key} 값은 true 또는 false여야 합니다.`);
  }
  return value === 'true';
}

// ───────────────────────────── 감사 기록 ─────────────────────────────
// 반기 쓰기의 감사 대상은 반기 이름이다(감사 로그 화면에 「26-2 반기」로 보인다).

const labelsOf = (label: string | undefined): string[] => (label ? [label] : []);

const seasonTarget = ({ db, params }: MockRequest) =>
  labelsOf(findSeasonRow(db, Number(params.seasonId))?.name);

const weekTarget = ({ db, params }: MockRequest) => {
  const seasonId = queryAll<{ id: number }>(
    db,
    'SELECT activity_season_id AS id FROM season_week WHERE id = ?',
    [Number(params.weekId)],
  )[0]?.id;
  return labelsOf(seasonId === undefined ? undefined : findSeasonRow(db, seasonId)?.name);
};

const enrollmentTarget = ({ db, params }: MockRequest) => {
  const seasonId = queryAll<{ id: number }>(
    db,
    'SELECT activity_season_id AS id FROM member_enrollment WHERE id = ?',
    [Number(params.enrollmentId)],
  )[0]?.id;
  return labelsOf(seasonId === undefined ? undefined : findSeasonRow(db, seasonId)?.name);
};

/** 명단 쓰기는 누구를 바꿨는지 이름을 함께 남긴다. */
const enrollmentMember = ({ db, params, body }: MockRequest) => {
  // 명단 추가(ATT-19)는 여러 명을 한 번에 받으므로 회원 이름을 모두 남긴다.
  const memberIds =
    params.enrollmentId !== undefined
      ? queryAll<{ member_id: number }>(
          db,
          'SELECT member_id FROM member_enrollment WHERE id = ?',
          [Number(params.enrollmentId)],
        ).map((row) => row.member_id)
      : (Array.isArray(readBody(body).enrollments) ? (readBody(body).enrollments as unknown[]) : [])
          .map((item) => (item as { member_id?: unknown } | null)?.member_id)
          .filter((id): id is number => typeof id === 'number');
  const names = memberIds.flatMap(
    (id) =>
      queryAll<{ name: string }>(db, 'SELECT name FROM member WHERE id = ?', [id])[0]?.name ?? [],
  );
  if (names.length === 0) return {};
  return names.length === 1 ? { member: names[0] } : { members: names };
};

const seasonAudit = (
  action: RouteAudit['action'],
  extra: Partial<RouteAudit> = {},
): RouteAudit => ({
  action,
  targetType: 'SEMESTER',
  targets: seasonTarget,
  ...extra,
});

const enrollmentAudit = (targets: RouteAudit['targets']): RouteAudit => ({
  action: 'SEMESTER_MEMBERS_SET',
  targetType: 'SEMESTER',
  targets,
  before: (request) => enrollmentMember(request),
  detail: (_request, { before }) => before,
});

const STATUS_ORDER: Record<SeasonStatusValue, number> = { DRAFT: 0, ACTIVE: 1, ARCHIVED: 2 };

const UPDATE_KEYS = [
  'name',
  'half',
  ...START_KEYS,
  'adv_leader_entry_from_week_no',
  'score_rule_set_id',
  'periods',
  'base_weekdays',
];

export const seasonRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: `${BASE}/seasons`,
    summary: 'ATT-01 반기 목록. DRAFT → ACTIVE → ARCHIVED, 연도·반기 내림차순',
    handler: ({ db }) =>
      ok(
        listSeasonRows(db)
          .map((row) => seasonListItemOf(db, row))
          .sort(
            (a, b) =>
              STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
              b.year - a.year ||
              b.half.localeCompare(a.half),
          ),
      ),
  },
  {
    method: 'POST',
    pattern: `${BASE}/seasons/preview`,
    summary: 'ATT-82 반기 설정 미리보기. 주차·자동 명단을 계산만 하고 저장하지 않는다',
    audit: null,
    handler: ({ db, body }) => ok(previewOf(db, readSeasonInput(body, SEASON_INPUT_KEYS))),
  },
  {
    method: 'POST',
    pattern: `${BASE}/seasons`,
    summary:
      'ATT-03 반기 확정. DRAFT 반기·기간·주차·휴강을 만들고 BASE·ADV 기수 활동 회원으로 명단을 자동으로 만든다',
    audit: {
      action: 'SEMESTER_CREATE',
      targetType: 'SEMESTER',
      targets: (_request, result) =>
        labelsOf((result as { data?: { name?: string } } | undefined)?.data?.name),
    },
    handler: ({ db, body }) => {
      const input = readSeasonInput(body, [...SEASON_INPUT_KEYS, 'score_rule_set_id']);
      const scoreRuleSetId = scoreRuleSetIdOf(db, readBody(body).score_rule_set_id);
      const rows = listSeasonRows(db);
      if (rows.some((row) => isSameYearHalf(row, input.name, input.half))) {
        throw conflict('DUPLICATE_ACTIVITY_SEASON', '같은 연도·반기의 반기가 이미 있습니다.');
      }
      if (rows.some((row) => row.base_term === input.baseTerm)) {
        throw conflict('DUPLICATE_BASE_TERM', '같은 BASE 기수의 반기가 이미 있습니다.');
      }
      // 임시 DB는 반기 id를 BASE 기수 번호로 둔다(팀·출결 표가 이 값으로 반기를 가리킨다).
      const id = input.baseTerm;
      execute(
        db,
        `INSERT INTO activity_season (id, name, base_term, adv_term, year, half, status, score_rule_set_id)
         VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?)`,
        [
          id,
          input.name,
          input.baseTerm,
          input.advTerm,
          yearOf(input.name),
          input.half,
          scoreRuleSetId,
        ],
      );
      // shortcut: 옛 출결 화면이 읽는 주차 상태 표. 그 화면을 season_week로 옮기면 지운다.
      execute(
        db,
        "INSERT INTO semester_weeks (cohort, week_id, status) SELECT ?, id, 'UPCOMING' FROM weeks",
        [id],
      );
      input.baseWeekdays.forEach(({ track, day_of_week }) =>
        execute(
          db,
          'INSERT INTO season_base_weekday (activity_season_id, track, day_of_week) VALUES (?, ?, ?)',
          [id, track, day_of_week],
        ),
      );
      updateSemesterSchedule(db, id, scheduleOf(input.vacation, input.term, input.starts));
      input.voidWeekNos.forEach((weekNo) =>
        execute(
          db,
          'UPDATE season_week SET is_void = 1 WHERE activity_season_id = ? AND week_no = ?',
          [id, weekNo],
        ),
      );
      // ADV 팀장 입력 시작 주차 기본값: ADV 활동 주차 번호 4(ATT-03). 반기에 ADV 4주차가 없으면 비워 둔다.
      const row = seasonRowOrThrow(db, id);
      const weeks = weekRowsOf(db, id);
      const hasAdvWeek4 = advWeekCountOf(weeks, firstWeeksOf(row, weeks)) >= DEFAULT_ADV_ENTRY_NO;
      execute(db, 'UPDATE activity_season SET adv_leader_entry_from_week_no = ? WHERE id = ?', [
        hasAdvWeek4 ? DEFAULT_ADV_ENTRY_NO : null,
        id,
      ]);
      autoRosterOf(db, input.baseTerm, input.advTerm).forEach((member) =>
        execute(
          db,
          'INSERT INTO member_enrollment (member_id, activity_season_id, season_role) VALUES (?, ?, ?)',
          [member.id, id, roleOfTerm(member.term, input.baseTerm)],
        ),
      );
      const detail = seasonDetailOf(db, seasonRowOrThrow(db, id));
      return created({
        id: detail.id,
        name: detail.name,
        year: detail.year,
        half: detail.half,
        status: 'DRAFT',
        total_week_count: detail.total_week_count,
        void_weeks: detail.void_weeks,
        first_weeks: detail.first_weeks,
        adv_leader_entry_from_week_no: detail.adv_leader_entry_from_week_no,
        adv_leader_entry_from_week: detail.adv_leader_entry_from_week,
        roster_summary: detail.roster_summary,
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/seasons/current`,
    summary: 'ATT-06 지금 반기와 주차. 진행 반기가 없어도 200(state=NO_ACTIVE_SEASON)',
    handler: ({ db }) => ok(currentSeasonOf(db)),
  },
  {
    method: 'GET',
    pattern: `${BASE}/seasons/:seasonId/term-options`,
    summary: 'ATT-07 반기 명단의 기수별 인원(기수 내림차순)',
    handler: ({ db, params }) => {
      const id = idParam(params.seasonId, 'seasonId');
      seasonRowOrThrow(db, id);
      return ok(termOptionsOf(db, id));
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/seasons/:seasonId`,
    summary: 'ATT-02 반기 상세',
    handler: ({ db, params }) =>
      ok(seasonDetailOf(db, seasonRowOrThrow(db, idParam(params.seasonId, 'seasonId')))),
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/seasons/:seasonId`,
    summary:
      'ATT-04 진행 예정(DRAFT) 반기 수정. 보낸 칸만 바꾼다(BASE 부문별 활동 요일은 세 부문을 통째로). 기간을 바꾸면 같은 달력 주의 주차 id·휴강을 그대로 두고 주차를 다시 만든다',
    audit: seasonAudit('SEMESTER_UPDATE', {
      detail: ({ body }) => ({ fields: Object.keys(readBody(body)) }),
    }),
    handler: ({ db, params, body }) => {
      const id = idParam(params.seasonId, 'seasonId');
      const row = seasonRowOrThrow(db, id);
      if (row.status !== 'DRAFT') {
        throw conflict('SEASON_NOT_DRAFT', '진행 예정 반기만 고칠 수 있습니다.');
      }
      const input = readBody(body);
      onlyKeys(input, UPDATE_KEYS);
      const name = 'name' in input ? input.name : row.name;
      if (typeof name !== 'string' || name === '') throw invalid('name은 빈 값일 수 없습니다.');
      const half = 'half' in input ? oneOfValue(input.half, HALVES, 'half') : (row.half ?? 'H1');
      checkNameHalf(name, half);
      if (
        listSeasonRows(db).some((other) => other.id !== id && isSameYearHalf(other, name, half))
      ) {
        throw conflict('DUPLICATE_ACTIVITY_SEASON', '같은 연도·반기의 반기가 이미 있습니다.');
      }
      const current = queryAll<{
        period_type: PeriodTypeValue;
        start_date: string;
        end_date: string;
      }>(
        db,
        'SELECT period_type, start_date, end_date FROM season_period WHERE activity_season_id = ?',
        [id],
      );
      const currentRange = (type: PeriodTypeValue): DateRange => {
        const period = current.find((p) => p.period_type === type);
        return { startDate: period?.start_date ?? '', endDate: period?.end_date ?? '' };
      };
      const sent = 'periods' in input ? periodsOf(input.periods) : {};
      const vacation = sent.VACATION ?? currentRange('VACATION');
      const term = sent.SEMESTER ?? currentRange('SEMESTER');
      checkNoOverlap(vacation, term);
      const starts = Object.fromEntries(
        START_KEYS.map((key) => [key, key in input ? dateOf(input[key], key) : (row[key] ?? '')]),
      ) as Record<StartKey, string>;
      checkStarts(starts, vacation, term);
      const scoreRuleSetId =
        'score_rule_set_id' in input
          ? scoreRuleSetIdOf(db, input.score_rule_set_id)
          : row.score_rule_set_id;

      const plan = 'periods' in input ? planWeeks(db, id, vacation, term) : null;
      // 활동 주차 번호로 저장하므로 기간·시작일·휴강이 바뀌어도 번호는 그대로이고, 가리키는 주가 따라 바뀐다(ATT-04).
      const entryNo =
        'adv_leader_entry_from_week_no' in input
          ? input.adv_leader_entry_from_week_no
          : row.adv_leader_entry_from_week_no;
      if (
        entryNo !== null &&
        (typeof entryNo !== 'number' || !Number.isInteger(entryNo) || entryNo < 1)
      ) {
        throw invalid('adv_leader_entry_from_week_no는 1 이상의 ADV 주차 번호여야 합니다.');
      }

      // 보내면 세 부문을 통째로 바꾼다(ATT-04). 검사는 저장 전에 한다.
      const baseWeekdays = 'base_weekdays' in input ? baseWeekdaysOf(input.base_weekdays) : null;

      plan?.apply();
      if (baseWeekdays) {
        execute(db, 'DELETE FROM season_base_weekday WHERE activity_season_id = ?', [id]);
        baseWeekdays.forEach(({ track, day_of_week }) =>
          execute(
            db,
            'INSERT INTO season_base_weekday (activity_season_id, track, day_of_week) VALUES (?, ?, ?)',
            [id, track, day_of_week],
          ),
        );
      }
      execute(
        db,
        `UPDATE activity_season SET name = ?, year = ?, half = ?,
                            base_start_on = ?, adv_start_on = ?, vacation_study_start_on = ?,
                            semester_study_start_on = ?, score_rule_set_id = ?,
                            adv_leader_entry_from_week_no = ?, updated_at = datetime('now')
          WHERE id = ?`,
        [
          name,
          yearOf(name),
          half,
          starts.base_start_on,
          starts.adv_start_on,
          starts.vacation_study_start_on,
          starts.semester_study_start_on,
          scoreRuleSetId,
          entryNo as number | null,
          id,
        ],
      );
      // 요청 처리는 트랜잭션 안이라, 여기서 던지면 위 저장이 모두 되돌려진다.
      checkAdvEntryNo(db, id);
      // ATT-04 응답은 상세(ATT-02)에서 void_weeks를 뺀 모양이다.
      const detail: Partial<SeasonDetail> = seasonDetailOf(db, seasonRowOrThrow(db, id));
      delete detail.void_weeks;
      return ok(detail);
    },
  },
  {
    method: 'DELETE',
    pattern: `${BASE}/seasons/:seasonId`,
    summary:
      'ATT-83 진행 예정(DRAFT) 반기 삭제. 기간·주차·명단·그룹을 함께 지운다. 출결 기록이 있으면 409 SEASON_NOT_DELETABLE',
    // 지우기 전 그 반기의 팀·출결·행사 기록 건수를 함께 남긴다.
    audit: seasonAudit('SEMESTER_DELETE', {
      before: ({ db, params }) => ({ ...semesterRecordCounts(db, Number(params.seasonId)) }),
      detail: (_request, { before }) => before,
    }),
    handler: ({ db, params }) => {
      const id = idParam(params.seasonId, 'seasonId');
      const row = seasonRowOrThrow(db, id);
      const hasRecords =
        queryAll(
          db,
          `SELECT 1 FROM attendance_record r JOIN attendance_session s ON s.id = r.session_id
            WHERE s.activity_season_id = ? LIMIT 1`,
          [id],
        ).length > 0;
      if (row.status !== 'DRAFT' || hasRecords) {
        throw conflict(
          'SEASON_NOT_DELETABLE',
          '진행 예정 반기이고 출결 기록이 없을 때만 지울 수 있습니다.',
        );
      }
      execute(db, 'DELETE FROM admin_group_leader WHERE activity_season_id = ?', [id]);
      execute(
        db,
        'DELETE FROM group_membership WHERE group_id IN (SELECT id FROM activity_group WHERE activity_season_id = ?)',
        [id],
      );
      execute(db, 'DELETE FROM activity_group WHERE activity_season_id = ?', [id]);
      execute(db, 'DELETE FROM activity_season WHERE id = ?', [id]);
      return ok(null);
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/seasons/:seasonId/activate`,
    summary:
      'ATT-05 진행 예정 반기 활성화. 진행 반기가 있으면 409 ACTIVE_SEASON_EXISTS(먼저 종료한다)',
    audit: seasonAudit('SEMESTER_ACTIVATE'),
    handler: ({ db, params, body }) => {
      if (Object.keys(readBody(body)).length > 0) throw invalid('본문 없이 보내야 합니다.');
      const id = idParam(params.seasonId, 'seasonId');
      const row = seasonRowOrThrow(db, id);
      const active = listSeasonRows(db).find((other) => other.status === 'ACTIVE');
      if (active && active.id !== id) {
        throw new ApiError(
          409,
          'ACTIVE_SEASON_EXISTS',
          `진행 중인 반기(${active.name})가 있습니다.`,
          {
            active_season_id: active.id,
            active_season_name: active.name,
          },
        );
      }
      if (row.status !== 'DRAFT') {
        throw conflict('SEASON_NOT_DRAFT', '진행 예정 반기만 활성화할 수 있습니다.');
      }
      execute(
        db,
        "UPDATE activity_season SET status = 'ACTIVE', updated_at = datetime('now') WHERE id = ?",
        [id],
      );
      return ok({
        id,
        name: row.name,
        year: row.year,
        half: row.half ?? 'H1',
        status: 'ACTIVE',
        is_editable: false,
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/seasons/:seasonId/weeks`,
    // shortcut: group_id를 받아도 activity_week_no를 그 그룹 기준으로 계산하지 않는다(화면에서 쓰지 않는다).
    summary: 'ATT-08 반기 주차 목록. 반기 조회 권한 없는 팀장은 담당 그룹의 group_id 필수',
    handler: ({ db, params, query }) => {
      const actor = requireAny(db, ...SEASON_READ, 'ATTENDANCE_ADV_ENTRY_OWN_GROUP_READ');
      const seasonId = idParam(params.seasonId, 'seasonId');
      const raw = query.get('group_id');
      const groupId = raw === null ? null : idParam(raw, 'group_id');
      // 다른 그룹이 있는지 알려 주지 않도록 반기·그룹 검사보다 먼저 본다.
      if (!SEASON_READ.some((key) => hasPermission(db, actor, key))) {
        checkCurrentLeader(db, groupId, actor.member_id);
      }
      const season = seasonRowOrThrow(db, seasonId);
      if (groupId !== null) checkGroupOfSeason(db, groupId, seasonId);
      return ok(seasonWeeksOf(db, season));
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/weeks/:weekId/void`,
    summary:
      'ATT-09 공통 주차 휴강 지정·해제. dry_run=true면 저장하지 않는다. 반기 전체 MAX_VOID_WEEKS주까지. 종료 반기는 409 SEASON_ARCHIVED, 그 뒤 멘멘 기록이 있으면 409 SEASON_WEEK_IN_USE',
    audit: {
      action: 'SEMESTER_WEEK_VOID',
      targetType: 'SEMESTER',
      targets: weekTarget,
      detail: ({ body }) => ({ isVoid: readBody(body).is_void }),
      isSkipped: ({ query }) => query.get('dry_run') === 'true',
    },
    handler: ({ db, params, body, query }) => {
      const { week, season } = seasonOfWeek(db, idParam(params.weekId, 'weekId'));
      if (season.status === 'ARCHIVED') throw conflict('SEASON_ARCHIVED', '종료된 반기입니다.');
      const input = readBody(body);
      onlyKeys(input, ['is_void']);
      const isVoid = booleanOf(input.is_void, 'is_void');
      const isDryRun = booleanQuery(query, 'dry_run');
      const weeks = weekRowsOf(db, season.id);
      const changed = (week.is_void === 1) !== isVoid;
      if (isVoid && changed && weeks.filter((w) => w.is_void === 1).length >= MAX_VOID_WEEKS) {
        throw new ApiError(
          400,
          'SEASON_VOID_WEEK_LIMIT_EXCEEDED',
          `휴강은 최대 ${MAX_VOID_WEEKS}주까지 지정할 수 있습니다.`,
        );
      }
      if (changed && isMenmenWeekInUse(db, season, week)) {
        throw conflict(
          'SEASON_WEEK_IN_USE',
          '이미 진행된 멘멘 회차가 있어 휴강을 바꿀 수 없습니다.',
        );
      }
      const impact = voidImpactOf(db, season.id, {
        weekNo: week.week_no,
        periodType: week.period_type,
        startDate: week.start_date,
        endDate: week.end_date,
      });
      if (changed && !isDryRun) {
        execute(db, 'UPDATE season_week SET is_void = ? WHERE id = ?', [isVoid ? 1 : 0, week.id]);
      }
      return ok({
        week_id: week.id,
        week_no: week.week_no,
        period_type: week.period_type,
        period_week_no: periodWeekNoOf(weeks, week),
        start_date: week.start_date,
        end_date: week.end_date,
        is_void: isVoid,
        changed,
        dry_run: isDryRun,
        // shortcut: 임시 DB에는 제출·스터디 회차가 없어 그 건수는 0이다.
        impact: {
          session_count: impact.sessionCount,
          record_count: impact.recordCount,
          pending_submission_count: 0,
          confirmed_submission_count: 0,
          study_round_count: 0,
        },
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/seasons/:seasonId/archive-readiness`,
    summary: 'ATT-10 반기 종료 사전 점검. 조회만 한다. 임시 API는 마지막 주차가 끝났는지만 본다',
    handler: ({ db, params, query }) => {
      const row = seasonRowOrThrow(db, idParam(params.seasonId, 'seasonId'));
      const periodId = query.get('period_id');
      return ok(readinessOf(db, row, periodId === null ? null : idParam(periodId, 'period_id')));
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/seasons/:seasonId/archive`,
    summary:
      'ATT-11 진행 반기 종료. 본문 { confirm: true }. 점검을 통과하지 못하면 409 SEASON_NOT_FINISHED. 맡은 그룹이 없어진 HOST 계정을 지운다',
    audit: seasonAudit('SEMESTER_ARCHIVE'),
    handler: ({ db, params, body }) => {
      const id = idParam(params.seasonId, 'seasonId');
      const row = seasonRowOrThrow(db, id);
      const input = readBody(body);
      if (input.confirm !== true || Object.keys(input).length !== 1) {
        throw invalid('종료하려면 { confirm: true }만 보내야 합니다.');
      }
      const status = row.status;
      if (status === 'ARCHIVED') throw conflict('SEASON_ARCHIVED', '이미 종료된 반기입니다.');
      if (status === 'DRAFT')
        throw conflict('SEASON_NOT_ACTIVE', '진행 중인 반기만 종료할 수 있습니다.');
      if (!readinessOf(db, row, null).can_archive) {
        throw conflict('SEASON_NOT_FINISHED', '아직 끝나지 않은 주차나 제출이 있습니다.');
      }
      execute(
        db,
        "UPDATE activity_season SET status = 'ARCHIVED', updated_at = datetime('now') WHERE id = ?",
        [id],
      );
      const snapshotCount = freezeSeasonScores(db, id);
      const removed = cleanupHostAccounts(db);
      return ok({
        id,
        name: row.name,
        status: 'ARCHIVED',
        snapshot_count: snapshotCount,
        scored_enrollment_count: snapshotCount / 9,
        removed_host_account_count: removed.length,
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/score-rule-sets`,
    // shortcut: 반기 관리 화면이 쓰는 칸만 채운다. 점수 규칙 탭을 이 API로 옮길 때 나머지 칸(calc_version 등)을 넣는다.
    summary: 'ATT-12 점수 규칙 버전 목록(협의 중). 만든 순서 내림차순',
    handler: ({ db }) => {
      const seasons = listSeasonRows(db);
      const ruleSets = queryAll<{ id: number; name: string; created_at: string }>(
        db,
        'SELECT rowid AS id, name, COALESCE(activated_at, start_date) AS created_at FROM score_rules ORDER BY created_at DESC, rowid DESC',
      ).map((rule) => {
        const users = seasons.filter((season) => season.score_rule_set_id === rule.id);
        return {
          ...rule,
          used_by_seasons: users.map((season) => ({
            season_id: season.id,
            name: season.name,
            status: season.status,
          })),
          is_used_by_active_season: users.some((season) => season.status === 'ACTIVE'),
        };
      });
      return ok({ rule_sets: ruleSets, required_rule_keys: [] });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/seasons/:seasonId/enrollments`,
    summary: 'ATT-18 반기 명단(협의 중). 구분 → 기수 내림차순 → 이름 순',
    handler: ({ db, params, query }) => {
      const row = seasonRowOrThrow(db, idParam(params.seasonId, 'seasonId'));
      const terms = multiQuery(query, 'term').map((value) => idParam(value, 'term'));
      return ok(
        enrollmentListOf(db, row.id, {
          terms,
          roles: enumQuery(query, 'season_role', ROLES),
          tracks: enumQuery(query, 'track', TRACKS),
          keyword: query.get('keyword')?.trim() || undefined,
          includeCancelled: booleanQuery(query, 'include_cancelled'),
        }),
      );
    },
  },
  {
    method: 'POST',
    pattern: `${BASE}/seasons/:seasonId/enrollments`,
    summary:
      'ATT-19 반기 명단 추가(enrollments 배열). 한 명이라도 실패하면 아무도 넣지 않고 data.member_ids에 걸린 회원을 담는다. 등록 취소한 회원이면 다시 살린다(is_rejoined)',
    audit: enrollmentAudit(seasonTarget),
    handler: ({ db, params, body }) => {
      const season = assertSeasonNotArchived(db, idParam(params.seasonId, 'seasonId'));
      const input = readBody(body);
      onlyKeys(input, ['enrollments']);
      if (!Array.isArray(input.enrollments) || input.enrollments.length === 0) {
        throw invalid('enrollments 값이 필요합니다.');
      }
      const items = input.enrollments.map((item: unknown) => {
        const entry = readBody(item);
        onlyKeys(entry, ['member_id', 'season_role', 'menmen_joined', 'parallel_track', 'note']);
        return { entry, memberId: positiveInt(entry.member_id, 'member_id') };
      });
      const ids = items.map((item) => item.memberId);
      if (new Set(ids).size !== ids.length) throw invalid('같은 회원이 두 번 들어 있습니다.');

      const members = new Map(
        queryAll<{ id: number; track: Track; status: string }>(
          db,
          `SELECT id, track, status FROM member
            WHERE deleted_at IS NULL AND id IN (${ids.map(() => '?').join(', ')})`,
          ids,
        ).map((row) => [row.id, row]),
      );
      const existing = new Map(
        queryAll<{ member_id: number; id: number; deleted_at: string | null }>(
          db,
          `SELECT member_id, id, deleted_at FROM member_enrollment
            WHERE activity_season_id = ? AND member_id IN (${ids.map(() => '?').join(', ')})`,
          [season.id, ...ids],
        ).map((row) => [row.member_id, row]),
      );
      // 명세 순서대로 검사해 처음 걸린 오류 하나를, 그 오류에 걸린 회원 전부와 함께 돌려준다.
      const checks: [number, string, string, (id: number) => boolean][] = [
        [404, 'MEMBER_NOT_FOUND', '회원을 찾을 수 없습니다.', (id) => !members.has(id)],
        [
          409,
          'MEMBER_WITHDRAWN',
          '탈퇴한 회원입니다.',
          (id) => members.get(id)?.status === 'WITHDRAWN',
        ],
        [
          409,
          'MEMBER_EXPELLED',
          '제명된 회원입니다.',
          (id) => members.get(id)?.status === 'EXPELLED',
        ],
        [
          409,
          'DUPLICATE_ENROLLMENT',
          '이미 이번 반기에 등록된 회원입니다.',
          (id) => existing.get(id)?.deleted_at === null,
        ],
      ];
      for (const [status, code, message, isHit] of checks) {
        const hit = ids.filter(isHit).sort((a, b) => a - b);
        if (hit.length > 0) throw new ApiError(status, code, message, { member_ids: hit });
      }

      assertParallelAllowed(
        db,
        season.id,
        items.filter(({ entry }) => entry.parallel_track != null).map(({ memberId }) => memberId),
      );

      // 값 검사를 모두 끝낸 뒤 쓴다(한 명이라도 실패하면 아무도 넣지 않는다).
      const rows = items.map(({ entry, memberId }) => {
        const member = members.get(memberId)!;
        const role = oneOfValue(entry.season_role, ROLES, 'season_role');
        const parallel =
          'parallel_track' in entry ? trackOf(entry.parallel_track, 'parallel_track') : null;
        if (parallel && role === 'COMPLETED')
          throw invalid('수료 기수는 병행 부문을 정할 수 없습니다.');
        if (parallel && parallel === member.track)
          throw invalid('병행 부문은 회원의 부문과 달라야 합니다.');
        const menmen =
          'menmen_joined' in entry ? booleanOf(entry.menmen_joined, 'menmen_joined') : true;
        const note = 'note' in entry ? noteOf(entry.note) : null;
        return { memberId, values: [role, menmen ? 1 : 0, parallel, note] };
      });
      const saved = rows.map(({ memberId, values }) => {
        const previous = existing.get(memberId);
        if (previous) {
          execute(
            db,
            `UPDATE member_enrollment SET season_role = ?, menmen_joined = ?,
                    parallel_track = ?, note = ?, deleted_at = NULL, version = version + 1,
                    parallel_quit_on = NULL, parallel_quit_type = NULL, parallel_quit_reason = NULL
              WHERE id = ?`,
            [...values, previous.id],
          );
          return { enrollmentId: previous.id, isRejoined: true };
        }
        execute(
          db,
          `INSERT INTO member_enrollment (season_role, menmen_joined, parallel_track, note,
                                          member_id, activity_season_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [...values, memberId, season.id],
        );
        const enrollmentId = queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
        return { enrollmentId, isRejoined: false };
      });
      return created({
        enrollments: saved.map(({ enrollmentId, isRejoined }) => ({
          ...enrollmentsOf(db, season.id, { enrollmentId })[0],
          is_rejoined: isRejoined,
        })),
      });
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/enrollments/:enrollmentId`,
    summary:
      'ATT-21 반기 등록 수정(협의 중). version이 다르면 409 OPTIMISTIC_LOCK_CONFLICT. 출결·제출·그룹이 있으면 구분을 바꿀 수 없다(409 ENROLLMENT_IN_USE)',
    audit: enrollmentAudit(enrollmentTarget),
    handler: ({ db, params, body }) => {
      const enrollment = liveEnrollment(db, idParam(params.enrollmentId, 'enrollmentId'));
      assertSeasonNotArchived(db, enrollment.activity_season_id);
      const input = readBody(body);
      onlyKeys(input, [
        'version',
        'season_role',
        'menmen_joined',
        'parallel_track',
        'parallel_quit_on',
        'parallel_quit_type',
        'parallel_quit_reason',
        'note',
      ]);
      if (typeof input.version !== 'number') throw invalid('version 값이 필요합니다.');
      if (input.version !== enrollment.version) {
        throw conflict(
          'OPTIMISTIC_LOCK_CONFLICT',
          '다른 사람이 먼저 고쳤습니다. 다시 불러온 뒤 고쳐 주세요.',
        );
      }
      const role =
        'season_role' in input
          ? oneOfValue(input.season_role, ROLES, 'season_role')
          : enrollment.season_role;
      const memberTrack = queryAll<{ track: Track }>(db, 'SELECT track FROM member WHERE id = ?', [
        enrollment.member_id,
      ])[0]?.track;
      const current = enrollmentsOf(db, enrollment.activity_season_id, {
        enrollmentId: enrollment.id,
      })[0];
      const parallel =
        'parallel_track' in input
          ? trackOf(input.parallel_track, 'parallel_track')
          : current.parallel_track;
      if (parallel && role === 'COMPLETED')
        throw invalid('수료 기수는 병행 부문을 정할 수 없습니다.');
      if (parallel && parallel === memberTrack)
        throw invalid('병행 부문은 회원의 부문과 달라야 합니다.');
      const quit = parallelQuitOf(db, enrollment.activity_season_id, input, current, parallel);
      const groups = groupKindsOf(db, enrollment.activity_season_id, enrollment.member_id);
      // ATT-21: 시작된 병행(has_parallel_attendance 또는 ADV 팀 2곳 이상)은 바꾸거나 지우지 못한다.
      if (
        current.parallel_track &&
        parallel !== current.parallel_track &&
        (current.has_parallel_attendance ||
          groups.filter((group) => group.group_type === 'ADV_TEAM').length >= 2)
      ) {
        throw conflict('ENROLLMENT_IN_USE', '시작한 병행은 바꾸거나 지울 수 없습니다.');
      }
      // ATT-21: 출결 기록이나 제출 항목이 있거나, ADV 팀 소속인데 ADV가 아닌 구분으로 바꾸면 409. 스터디 그룹 소속만으로는 막지 않는다.
      if (
        role !== enrollment.season_role &&
        (hasAttendance(db, enrollment.activity_season_id, enrollment.member_id) ||
          (role !== 'ADV' && groups.some((group) => group.group_type === 'ADV_TEAM')))
      ) {
        throw conflict(
          'ENROLLMENT_IN_USE',
          'ADV 팀 소속이나 출결 기록·제출이 있어 구분을 바꿀 수 없습니다.',
        );
      }
      const menmen =
        'menmen_joined' in input
          ? booleanOf(input.menmen_joined, 'menmen_joined')
          : current.menmen_joined;
      if (!menmen && groups.some((group) => group.study_kind === 'MENMEN')) {
        throw conflict('ENROLLMENT_IN_USE', '멘멘 스터디에 속해 있어 멘멘 참여를 끌 수 없습니다.');
      }
      const note = 'note' in input ? noteOf(input.note) : current.note;
      if (parallel && parallel !== current.parallel_track) {
        assertParallelAllowed(db, enrollment.activity_season_id, [enrollment.member_id]);
      }
      execute(
        db,
        `UPDATE member_enrollment SET season_role = ?, menmen_joined = ?,
                parallel_track = ?, note = ?, parallel_quit_on = ?, parallel_quit_type = ?,
                parallel_quit_reason = ?, version = version + 1
          WHERE id = ?`,
        [role, menmen ? 1 : 0, parallel ?? null, note, ...quit, enrollment.id],
      );
      return ok(
        enrollmentsOf(db, enrollment.activity_season_id, { enrollmentId: enrollment.id })[0],
      );
    },
  },
  {
    method: 'DELETE',
    pattern: `${BASE}/enrollments/:enrollmentId`,
    summary:
      'ATT-22 반기 등록 취소(협의 중). 본문 version 필수. 출결 기록이나 제출 항목이 있으면 409 ENROLLMENT_IN_USE. 그 반기 그룹에서도 뺀다',
    audit: enrollmentAudit(enrollmentTarget),
    handler: ({ db, params, body }) => {
      // 본문 { version }(ATT-22). 없으면 400 INVALID_INPUT_VALUE.
      const input = readBody(body);
      onlyKeys(input, ['version']);
      const { version } = input;
      if (typeof version !== 'number' || !Number.isInteger(version)) {
        throw invalid('version 값이 필요합니다.');
      }
      const enrollment = liveEnrollment(db, idParam(params.enrollmentId, 'enrollmentId'));
      assertSeasonNotArchived(db, enrollment.activity_season_id);
      if (version !== enrollment.version) {
        throw conflict(
          'OPTIMISTIC_LOCK_CONFLICT',
          '다른 사람이 먼저 고쳤습니다. 다시 불러온 뒤 고쳐 주세요.',
        );
      }
      if (hasAttendance(db, enrollment.activity_season_id, enrollment.member_id)) {
        throw conflict(
          'ENROLLMENT_IN_USE',
          '출결 기록이나 출결 제출이 있어 명단에서 뺄 수 없습니다.',
        );
      }
      // 물러난 그룹장도 이력 행이 이 등록을 가리키므로 막는다(ATT-22).
      if (
        queryAll(db, 'SELECT 1 FROM admin_group_leader WHERE enrollment_id = ?', [enrollment.id])
          .length > 0
      ) {
        throw conflict('ENROLLMENT_IN_USE', '그룹장 이력이 있어 명단에서 뺄 수 없습니다.');
      }
      execute(db, 'DELETE FROM group_membership WHERE enrollment_id = ?', [enrollment.id]);
      execute(
        db,
        'UPDATE member_enrollment SET deleted_at = ?, version = version + 1 WHERE id = ?',
        [localDateTime(), enrollment.id],
      );
      return ok(null);
    },
  },
];
