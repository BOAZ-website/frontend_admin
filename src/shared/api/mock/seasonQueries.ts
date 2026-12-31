/**
 * 반기 관리 임시 API(routes/seasonRoutes.ts)가 응답을 만드는 읽기 함수. 응답 모양은 백엔드 명세 그대로다(model/seasonDto.ts).
 * 반기 id는 임시 DB의 activity_season.id(BASE 기수 번호와 같은 값)다.
 */
import type { Database } from 'sql.js';

import { PARALLEL_DONE_SQL } from '@/entities/cohort/api/semesterRepository';
import type {
  ActivityWeekNos,
  AdvLeaderEntryWeek,
  BaseWeekday,
  Enrollment,
  EnrollmentList,
  FirstWeeks,
  HalfValue,
  MemberStatusValue,
  PeriodTypeValue,
  RosterSummaryItem,
  SeasonDetail,
  SeasonListItem,
  SeasonRoleValue,
  SeasonStatusValue,
  SeasonWeek,
} from '@/entities/cohort/model/seasonDto';
import type { ParallelQuitType } from '@/entities/score-rule/model/parallelScore';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';
import type { Track } from '@/entities/track/model/track';

import { ApiError } from './router';

/** activity_season 한 행(백엔드 ERD와 같은 칸). */
export interface SeasonRow extends Record<string, unknown> {
  id: number;
  name: string;
  base_term: number;
  adv_term: number;
  year: number;
  half: HalfValue;
  status: SeasonStatusValue;
  base_start_on: string | null;
  adv_start_on: string | null;
  vacation_study_start_on: string | null;
  semester_study_start_on: string | null;
  score_rule_set_id: number;
  adv_leader_entry_from_week_no: number | null;
}

export interface WeekRow extends Record<string, unknown> {
  id: number;
  week_no: number;
  period_id: number;
  period_type: PeriodTypeValue;
  start_date: string;
  end_date: string;
  is_void: number;
}

const SEASON_SELECT = `SELECT id, name, base_term, adv_term, year, half, status, base_start_on, adv_start_on,
        vacation_study_start_on, semester_study_start_on, score_rule_set_id, adv_leader_entry_from_week_no
   FROM activity_season WHERE 1 = 1`;

/** 'YY-N'의 YY를 연도로. */
export const yearOf = (name: string): number => 2000 + Number(name.slice(0, 2));

export const listSeasonRows = (db: Database): SeasonRow[] => queryAll<SeasonRow>(db, SEASON_SELECT);

export const findSeasonRow = (db: Database, id: number): SeasonRow | undefined =>
  queryAll<SeasonRow>(db, `${SEASON_SELECT} AND id = ?`, [id])[0];

export function seasonRowOrThrow(db: Database, id: number): SeasonRow {
  const row = findSeasonRow(db, id);
  if (!row) throw new ApiError(404, 'SEASON_NOT_FOUND', '반기를 찾을 수 없습니다.');
  return row;
}

export const weekRowsOf = (db: Database, seasonId: number): WeekRow[] =>
  queryAll<WeekRow>(
    db,
    `SELECT w.id, w.week_no, w.period_id, p.period_type, w.start_date, w.end_date, w.is_void
       FROM season_week w JOIN season_period p ON p.id = w.period_id
      WHERE w.activity_season_id = ? ORDER BY w.week_no`,
    [seasonId],
  );

export const weekOfDate = (weeks: readonly WeekRow[], date: string | null): WeekRow | undefined =>
  weeks.find((week) => date !== null && week.start_date <= date && date <= week.end_date);

/** 활동별 1주차가 든 공통 주차. 시작일이 반기 밖인 옛 데이터는 첫 주차로 둔다. */
export function firstWeeksOf(row: SeasonRow, weeks: readonly WeekRow[]): FirstWeeks {
  const refOf = (date: string | null) => {
    const week = weekOfDate(weeks, date) ?? weeks[0];
    return { week_id: week?.id ?? 0, week_no: week?.week_no ?? 1 };
  };
  return {
    base: refOf(row.base_start_on),
    adv: refOf(row.adv_start_on),
    vacation_study: refOf(row.vacation_study_start_on),
    semester_study: refOf(row.semester_study_start_on),
  };
}

/** 그 기간 안에서 센 주차 번호. */
export const periodWeekNoOf = (weeks: readonly WeekRow[], week: WeekRow): number =>
  week.week_no -
  Math.min(...weeks.filter((w) => w.period_id === week.period_id).map((w) => w.week_no)) +
  1;

/** 활동 주차 번호를 셀 때 보는 주차 칸. 저장된 주차(WeekRow)와 미리보기 주차가 함께 쓴다. */
interface WeekNoInput {
  week_no: number;
  period_type: PeriodTypeValue;
  is_void: boolean | number;
}

/**
 * 공통 주차 하나의 활동별 주차 번호(ATT-06·08·82). 활동 시작 전 주는 null이다.
 * BASE·ADV는 활동 1주차부터 그 주까지 휴강이 아닌 주의 수이고, 휴강 주는 null이다(ATT-08, 2026-11-25 결정).
 * 스터디는 휴강이 없어(운영 결정 2026-12-12, 명세 ATT-08과 다름) 자기 기간(방학·학기) 안의 주를 휴강과 관계없이 센다.
 */
export function activityWeekNosOf<W extends WeekNoInput>(
  first: Record<keyof FirstWeeks, { week_no: number }>,
  week: W,
  weeks: readonly W[],
): ActivityWeekNos {
  const from = (firstNo: number, periodType?: PeriodTypeValue) => {
    if (week.week_no < firstNo) return null;
    // 스터디(periodType 있음)는 휴강 주도 세고, BASE·ADV는 휴강 주를 건너뛴다.
    if (periodType) return week.period_type === periodType ? week.week_no - firstNo + 1 : null;
    if (week.is_void) return null;
    return weeks.filter((w) => w.week_no >= firstNo && w.week_no <= week.week_no && !w.is_void)
      .length;
  };
  return {
    base: from(first.base.week_no),
    adv: from(first.adv.week_no),
    vacation_study: from(first.vacation_study.week_no, 'VACATION'),
    semester_study: from(first.semester_study.week_no, 'SEMESTER'),
  };
}

/** ADV 리더 입력 시작 번호(ADV 활동 주차 번호)가 지금 가리키는 공통 주차. 번호가 없거나 그 주차가 반기에 없으면 null(ATT-02). */
function advLeaderEntryWeekOf(
  row: SeasonRow,
  weeks: readonly WeekRow[],
  first: FirstWeeks,
): AdvLeaderEntryWeek | null {
  const no = row.adv_leader_entry_from_week_no;
  const week =
    no === null ? undefined : weeks.find((w) => activityWeekNosOf(first, w, weeks).adv === no);
  if (!week) return null;
  return {
    week_id: week.id,
    week_no: week.week_no,
    start_date: week.start_date,
    end_date: week.end_date,
  };
}

/** 반기의 ADV 활동 주차 수(휴강 주를 뺀 수). ADV 리더 입력 시작 번호의 상한이다(ATT-04). */
export const advWeekCountOf = (weeks: readonly WeekRow[], first: FirstWeeks): number =>
  weeks.filter((w) => activityWeekNosOf(first, w, weeks).adv !== null).length;

const ROLE_ORDER_SQL = "CASE e.season_role WHEN 'BASE' THEN 0 WHEN 'ADV' THEN 1 ELSE 2 END";

/** 기수·구분별 인원(등록 취소 제외). 기수 내림차순 → BASE·ADV·COMPLETED 순. */
const rosterSummaryOf = (db: Database, seasonId: number): RosterSummaryItem[] =>
  queryAll<{ term: number; season_role: SeasonRoleValue; count: number }>(
    db,
    `SELECT u.term, e.season_role, COUNT(*) AS count
       FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.activity_season_id = ? AND e.deleted_at IS NULL
      GROUP BY u.term, e.season_role
      ORDER BY u.term DESC, ${ROLE_ORDER_SQL}`,
    [seasonId],
  ).map((item) => ({ ...item }));

function periodsOf(db: Database, seasonId: number) {
  return queryAll<{
    id: number;
    period_type: PeriodTypeValue;
    start_date: string;
    end_date: string;
  }>(
    db,
    `SELECT id, period_type, start_date, end_date FROM season_period
      WHERE activity_season_id = ? ORDER BY start_date`,
    [seasonId],
  );
}

export function seasonListItemOf(db: Database, row: SeasonRow): SeasonListItem {
  const periods = periodsOf(db, row.id);
  return {
    id: row.id,
    name: row.name,
    year: row.year,
    half: row.half ?? 'H1',
    status: row.status,
    base_term: row.base_term,
    adv_term: row.adv_term ?? 0,
    start_date: periods[0]?.start_date ?? '',
    end_date: periods.reduce((last, p) => (p.end_date > last ? p.end_date : last), ''),
    is_editable: row.status === 'DRAFT',
  };
}

export function seasonDetailOf(db: Database, row: SeasonRow): SeasonDetail {
  const weeks = weekRowsOf(db, row.id);
  const first = firstWeeksOf(row, weeks);
  const rule = queryAll<{ id: number; name: string }>(
    db,
    'SELECT rowid AS id, name FROM score_rules WHERE rowid = ?',
    [row.score_rule_set_id ?? -1],
  )[0];
  return {
    ...seasonListItemOf(db, row),
    base_start_on: row.base_start_on ?? '',
    adv_start_on: row.adv_start_on ?? '',
    vacation_study_start_on: row.vacation_study_start_on ?? '',
    semester_study_start_on: row.semester_study_start_on ?? '',
    base_weekdays: queryAll<BaseWeekday & Record<string, unknown>>(
      db,
      `SELECT w.track, w.day_of_week FROM season_base_weekday w JOIN tracks t ON t.code = w.track
        WHERE w.activity_season_id = ? ORDER BY CASE w.day_of_week
          WHEN 'MONDAY' THEN 1 WHEN 'TUESDAY' THEN 2 WHEN 'WEDNESDAY' THEN 3 WHEN 'THURSDAY' THEN 4
          WHEN 'FRIDAY' THEN 5 WHEN 'SATURDAY' THEN 6 ELSE 7 END, t.sort_order`,
      [row.id],
    ).map(({ track, day_of_week }) => ({ track, day_of_week })),
    first_weeks: first,
    adv_leader_entry_from_week_no: row.adv_leader_entry_from_week_no,
    adv_leader_entry_from_week: advLeaderEntryWeekOf(row, weeks, first),
    // shortcut: 점수 규칙 버전이 없는 옛 반기는 id 0으로 둔다. 백엔드는 반기마다 반드시 있다.
    score_rule_set: rule ?? { id: 0, name: '' },
    periods: periodsOf(db, row.id).map((period) => ({
      ...period,
      week_count: weeks.filter((week) => week.period_id === period.id).length,
    })),
    total_week_count: weeks.length,
    void_weeks: weeks
      .filter((week) => week.is_void === 1)
      .map((week) => ({
        week_id: week.id,
        week_no: week.week_no,
        period_type: week.period_type,
        period_week_no: periodWeekNoOf(weeks, week),
        start_date: week.start_date,
        end_date: week.end_date,
      })),
    roster_summary: rosterSummaryOf(db, row.id),
  };
}

/** ATT-08 주차 목록. 그룹을 주지 않으면 activity_week_no는 null이다. */
export function seasonWeeksOf(db: Database, row: SeasonRow): SeasonWeek[] {
  const weeks = weekRowsOf(db, row.id);
  const first = firstWeeksOf(row, weeks);
  const entry = advLeaderEntryWeekOf(row, weeks, first);
  const now = todayKst();
  const entryNo = row.adv_leader_entry_from_week_no;
  return weeks.map((week) => {
    const activityWeekNos = activityWeekNosOf(first, week, weeks);
    return {
      week_id: week.id,
      week_no: week.week_no,
      period_id: week.period_id,
      period_type: week.period_type,
      period_week_no: periodWeekNoOf(weeks, week),
      start_date: week.start_date,
      end_date: week.end_date,
      is_void: week.is_void === 1,
      is_current: week.start_date <= now && now <= week.end_date,
      is_closed: now > week.end_date,
      activity_week_nos: activityWeekNos,
      activity_week_no: null,
      is_adv_leader_entry_start: entry?.week_id === week.id,
      // 그 주의 ADV 활동 주차 번호가 시작 번호 이상이면 리더 입력 구간이다(ATT-08). 휴강 주는 번호가 없어 빠진다.
      is_adv_leader_entry_open:
        entryNo !== null && activityWeekNos.adv !== null && activityWeekNos.adv >= entryNo,
    };
  });
}

type CurrentState =
  'NO_ACTIVE_SEASON' | 'BEFORE_SEASON' | 'IN_WEEK' | 'BETWEEN_PERIODS' | 'AFTER_SEASON';

/** ATT-06 지금 반기와 주차. 오늘(한국 시각)이 든 주차를 찾고, 기간 사이나 시작 전이면 다음 주차를 준다. */
export function currentSeasonOf(db: Database) {
  const row = listSeasonRows(db).find((item) => item.status === 'ACTIVE');
  if (!row) {
    const state: CurrentState = 'NO_ACTIVE_SEASON';
    return { season: null, state, period_type: null, current_week: null, next_week: null };
  }
  const now = todayKst();
  const weeks = seasonWeeksOf(db, row);
  const current = weeks.find((week) => week.is_current) ?? null;
  const next = current ? null : (weeks.find((week) => week.start_date > now) ?? null);
  const state: CurrentState = current
    ? 'IN_WEEK'
    : weeks.length === 0 || next === null
      ? 'AFTER_SEASON'
      : next === weeks[0]
        ? 'BEFORE_SEASON'
        : 'BETWEEN_PERIODS';
  // 주차 객체에서 activity_week_no·is_adv_leader_entry_start(ATT-08 전용)는 뺀다.
  const weekOf = (week: SeasonWeek | null) =>
    week && {
      week_id: week.week_id,
      week_no: week.week_no,
      period_type: week.period_type,
      period_week_no: week.period_week_no,
      start_date: week.start_date,
      end_date: week.end_date,
      is_void: week.is_void,
      is_current: week.is_current,
      is_closed: week.is_closed,
      activity_week_nos: week.activity_week_nos,
      is_adv_leader_entry_open: week.is_adv_leader_entry_open,
    };
  return {
    season: { season_id: row.id, name: row.name, status: row.status },
    state,
    period_type: current?.period_type ?? null,
    current_week: weekOf(current),
    next_week: weekOf(next),
  };
}

const ROLE_ORDER: readonly SeasonRoleValue[] = ['BASE', 'ADV', 'COMPLETED'];

/** ATT-07 반기 명단의 기수별 인원. 기수 내림차순, 구분은 BASE → ADV → COMPLETED 순. 취소한 등록은 빼고 센다. */
export function termOptionsOf(db: Database, seasonId: number) {
  const rows = queryAll<{ term: number; season_role: SeasonRoleValue; count: number }>(
    db,
    `SELECT u.term, e.season_role, COUNT(*) AS count
       FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.activity_season_id = ? AND e.deleted_at IS NULL
      GROUP BY u.term, e.season_role`,
    [seasonId],
  );
  const terms = [...new Set(rows.map((row) => row.term))].sort((a, b) => b - a);
  return terms.map((term) => {
    const roleCounts = ROLE_ORDER.flatMap((role) => {
      const found = rows.find((row) => row.term === term && row.season_role === role);
      return found ? [{ season_role: role, count: found.count }] : [];
    });
    return {
      term,
      count: roleCounts.reduce((sum, item) => sum + item.count, 0),
      season_roles: roleCounts.map((item) => item.season_role),
      role_counts: roleCounts,
    };
  });
}

interface EnrollmentRow extends Record<string, unknown> {
  enrollment_id: number;
  member_id: number;
  name: string;
  name_suffix: string | null;
  term: number;
  track: Track;
  member_status: MemberStatusValue;
  season_role: SeasonRoleValue;
  menmen_joined: number;
  parallel_track: Track | null;
  parallel_quit_on: string | null;
  parallel_quit_type: ParallelQuitType | null;
  parallel_quit_reason: string | null;
  is_parallel_completed: number | null;
  has_attendance: number;
  has_parallel_attendance: number;
  note: string | null;
  deleted_at: string | null;
  version: number;
}

export interface EnrollmentFilter {
  terms?: number[];
  roles?: SeasonRoleValue[];
  tracks?: Track[];
  keyword?: string;
  includeCancelled?: boolean;
  enrollmentId?: number;
}

/** 명단 행(ATT-18 enrollments). 구분(BASE → ADV → COMPLETED) → 기수 내림차순 → 이름 순. */
export function enrollmentsOf(
  db: Database,
  seasonId: number,
  filter: EnrollmentFilter = {},
): Enrollment[] {
  const where = ['e.activity_season_id = ?'];
  const args: (string | number)[] = [seasonId];
  if (!filter.includeCancelled) where.push('e.deleted_at IS NULL');
  if (filter.enrollmentId !== undefined) {
    where.push('e.id = ?');
    args.push(filter.enrollmentId);
  }
  const inList = (column: string, values: readonly (string | number)[] | undefined) => {
    if (!values?.length) return;
    where.push(`${column} IN (${values.map(() => '?').join(', ')})`);
    args.push(...values);
  };
  inList('u.term', filter.terms);
  inList('e.season_role', filter.roles);
  inList('u.track', filter.tracks);
  if (filter.keyword) {
    where.push("u.name LIKE '%' || ? || '%'");
    args.push(filter.keyword);
  }
  const rows = queryAll<EnrollmentRow>(
    db,
    `SELECT e.id AS enrollment_id, e.member_id, u.name, u.name_suffix, u.term, u.track, u.status AS member_status,
            e.season_role, e.menmen_joined, e.parallel_track, e.note, e.deleted_at,
            e.parallel_quit_on, e.parallel_quit_type, e.parallel_quit_reason,
            e.version,
            (EXISTS (SELECT 1 FROM adv_attendance_records r
                       JOIN team_members tm ON tm.id = r.member_id
                       JOIN teams t ON t.id = r.team_id
                      WHERE t.semester_cohort = e.activity_season_id AND tm.user_id = e.member_id
                        AND t.track = e.parallel_track
                        AND r.status <> 'unmarked')
             OR EXISTS (SELECT 1 FROM attendance_record r JOIN attendance_session s ON s.id = r.session_id
                         WHERE r.enrollment_id = e.id AND s.activity_type = 'BASE'
                           AND s.track = e.parallel_track)) AS has_parallel_attendance,
            CASE WHEN e.parallel_track IS NULL THEN NULL
                 WHEN u.status = 'COMPLETED'
                  AND EXISTS (${PARALLEL_DONE_SQL('BASE')})
                  AND EXISTS (${PARALLEL_DONE_SQL('ADV')}) THEN 1
                 ELSE 0 END AS is_parallel_completed,
            (EXISTS (SELECT 1 FROM attendance_records r
                       JOIN team_members tm ON tm.id = r.member_id
                       JOIN teams t ON t.id = r.team_id
                      WHERE t.semester_cohort = e.activity_season_id AND tm.user_id = e.member_id
                        AND r.status <> 'unmarked')
             OR EXISTS (SELECT 1 FROM attendance_record sr WHERE sr.enrollment_id = e.id)
             OR EXISTS (SELECT 1 FROM submission_item si WHERE si.enrollment_id = e.id)) AS has_attendance
       FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${ROLE_ORDER_SQL}, u.term DESC, u.name`,
    args,
  );
  const groups = queryAll<{
    user_id: number;
    group_id: string;
    name: string;
    group_type: 'ADV' | 'STUDY';
    kind: string;
  }>(
    db,
    `SELECT tm.user_id, t.id AS group_id, t.study_name AS name, t.group_type, t.kind
       FROM all_group_members tm JOIN all_groups t ON t.id = tm.team_id
      WHERE t.semester_cohort = ? AND t.group_type IN ('ADV', 'STUDY')
      ORDER BY t.group_type, t.study_name`,
    [seasonId],
  );
  return rows.map((row) => ({
    enrollment_id: row.enrollment_id,
    member_id: row.member_id,
    name: row.name,
    name_suffix: row.name_suffix,
    term: row.term,
    track: row.track,
    member_status: row.member_status,
    season_role: row.season_role,
    menmen_joined: row.menmen_joined === 1,
    parallel_track: row.parallel_track,
    parallel_quit_on: row.parallel_quit_on,
    parallel_quit_type: row.parallel_quit_type,
    parallel_quit_reason: row.parallel_quit_reason,
    is_parallel_completed:
      row.is_parallel_completed === null ? null : row.is_parallel_completed === 1,
    has_attendance: row.has_attendance === 1,
    has_parallel_attendance: row.has_parallel_attendance === 1,
    note: row.note,
    groups: groups
      .filter((group) => group.user_id === row.member_id)
      .map((group) => ({
        group_id: group.group_type === 'STUDY' ? Number(group.group_id) : group.group_id,
        name: group.name,
        group_type: group.group_type === 'ADV' ? 'ADV_TEAM' : 'STUDY',
        study_kind:
          group.group_type === 'ADV' ? null : group.kind === 'MENTORING' ? 'MENMEN' : 'GENERAL',
      })),
    is_cancelled: row.deleted_at !== null,
    version: row.version,
  }));
}

export function enrollmentListOf(
  db: Database,
  seasonId: number,
  filter: EnrollmentFilter,
): EnrollmentList {
  const enrollments = enrollmentsOf(db, seasonId, filter);
  return {
    summary: rosterSummaryOf(db, seasonId),
    total_count: enrollments.length,
    enrollments,
  };
}
