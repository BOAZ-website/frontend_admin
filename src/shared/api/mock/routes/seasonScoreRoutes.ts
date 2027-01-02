import type { Database } from 'sql.js';

import type {
  SeasonNotScored,
  SeasonScoreDetail,
  SeasonScoreRow,
  SeasonScores,
  SeasonScoreSection,
  SeasonScoreUnit,
  SeasonStudyGroup,
} from '@/entities/attendance/model/seasonScoreDto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { regularRuleValue, regularWeekPoints } from '@/entities/score-rule/model/attendanceScore';
import { PARALLEL_POINTS } from '@/entities/score-rule/model/parallelScore';
import {
  isStudyPeriodEnded,
  lacksVacationStudy,
  STUDY_CHINBA_POINTS,
  studyLeaderPoints,
  studyResultOf,
  studyResultPoints,
  studyRuleValue,
} from '@/entities/score-rule/model/studyScore';
import type { ScoreRule } from '@/entities/score-rule/model/types';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { loadAdvSessions } from '../advRecords';
import {
  type BaseSession,
  countedBaseWeeks,
  isAfterParallelQuit,
  loadBaseSessions,
  recordedBaseTracks,
} from '../baseRecords';
import { parallelRuleKeyOf } from '../parallelScore';
import { listMembers, listTeams } from '../queries';
import { ApiError, type MockRoute } from '../router';
import { requireAny } from './adminAccountRoutes';
import { listScoreRules } from './scoreRuleRoutes';

const UNITS = ['SEASON', 'VACATION', 'SEMESTER'] as const;
const KINDS = ['SESSION', 'EVENT', 'STUDY'] as const;
const CALC_VERSION = 2;

type Enrollment = Omit<SeasonNotScored, 'reason'> &
  Pick<SeasonScoreRow, 'parallel_track' | 'track'> & {
    member_status: string;
    parallel_quit_on: string | null;
  };

interface Season extends Record<string, unknown> {
  id: number;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  score_rule_set_id: number;
  semester_study_start_on: string | null;
}

export function seasonOf(db: Database, seasonId: number): Season {
  const [season] = queryAll<Season>(db, 'SELECT * FROM activity_season WHERE id = ?', [seasonId]);
  if (!season) throw new ApiError(404, 'SEASON_NOT_FOUND', '반기를 찾을 수 없습니다.');
  return season;
}

function ruleOf(db: Database, season: Season): ScoreRule {
  const [link] = queryAll<{ id: string }>(db, 'SELECT id FROM score_rules WHERE rowid = ?', [
    season.score_rule_set_id,
  ]);
  const rule = listScoreRules(db).find((item) => item.id === link?.id);
  if (!rule) throw new ApiError(409, 'SCORE_RULE_NOT_FOUND', '반기에 적용할 점수 규칙이 없습니다.');
  return rule;
}

export function enrollmentsOf(db: Database, seasonId: number): Enrollment[] {
  return queryAll<Enrollment>(
    db,
    `
    SELECT e.id AS enrollment_id, u.id AS member_id, u.name, u.name_suffix,
           u.term, u.track, e.parallel_track, e.parallel_quit_on, e.season_role, u.status AS member_status
      FROM member_enrollment e JOIN member u ON u.id = e.member_id
     WHERE e.activity_season_id = ? AND e.deleted_at IS NULL AND u.deleted_at IS NULL
  `,
    [seasonId],
  );
}

function addDetail(
  details: SeasonScoreDetail[],
  rule_key: string,
  count: number,
  points: number,
): void {
  if (!count) return;
  const existing = details.find(
    (detail) => detail.rule_key === rule_key && detail.points === points,
  );
  if (existing) {
    existing.count += count;
    existing.subtotal = existing.count * points;
  } else {
    details.push({ rule_key, count, points, subtotal: count * points, source: 'TERM' });
  }
}

const section = (
  kind: SeasonScoreSection['kind'],
  details: SeasonScoreDetail[],
): SeasonScoreSection => ({
  kind,
  details,
  subtotal: details.reduce((sum, detail) => sum + detail.subtotal, 0),
});

function studyScoresOf(
  db: Database,
  season: Season,
  unit: SeasonScoreUnit,
  rule: ScoreRule,
  final: boolean,
  today: string = todayKst(),
) {
  const groups = queryAll<{
    group_id: number;
    name: string;
    study_kind: SeasonStudyGroup['study_kind'];
    planned_sessions: number;
    period_type: SeasonStudyGroup['period_type'];
    end_date: string;
    leader_id: number | null;
  }>(
    db,
    `
    SELECT g.id AS group_id, g.name, g.study_kind, g.planned_sessions, p.period_type, p.end_date,
           e.member_id AS leader_id
      FROM activity_group g JOIN season_period p ON p.id = g.season_period_id
      LEFT JOIN admin_group_leader l ON l.current_group_id = g.id
      LEFT JOIN member_enrollment e ON e.id = l.enrollment_id
     WHERE g.activity_season_id = ? AND g.group_type = 'STUDY' AND g.deleted_at IS NULL
     ORDER BY CASE p.period_type WHEN 'VACATION' THEN 0 ELSE 1 END, g.name, g.id
  `,
    [season.id],
  );
  return groups.map((group) => {
    const members = queryAll<{ enrollment_id: number; member_id: number }>(
      db,
      'SELECT gm.enrollment_id, e.member_id FROM group_membership gm JOIN member_enrollment e ON e.id = gm.enrollment_id WHERE gm.group_id = ?',
      [group.group_id],
    );
    const records = queryAll<{
      round_no: number;
      enrollment_id: number;
      study_row: string;
      status: string;
      source: string;
    }>(
      db,
      `
      SELECT r.round_no, rec.enrollment_id, s.study_row, rec.status, rec.source
        FROM study_round r JOIN attendance_session s ON s.study_round_id = r.id
        JOIN attendance_record rec ON rec.session_id = s.id
       WHERE r.group_id = ? AND r.round_no <= ?
    `,
      [group.group_id, group.planned_sessions],
    );
    const confirmed = new Set(
      queryAll<{ round_no: number }>(
        db,
        "SELECT round_no FROM attendance_submission WHERE group_id = ? AND status = 'CONFIRMED' AND round_no BETWEEN 1 AND ?",
        [group.group_id, group.planned_sessions],
      ).map((row) => row.round_no),
    );
    // 출결 시트(studyAttendanceRoutes roundsOf)와 같게, 친바는 선택 참여라 직접 입력 인정에 필요한 행이 아니다.
    const rows = group.study_kind === 'MENMEN' ? ['MENMEN'] : ['GENERAL'];
    for (const round of new Set(records.map((record) => record.round_no))) {
      if (
        members.length &&
        members.every((member) =>
          rows.every((row) =>
            records.some(
              (record) =>
                record.round_no === round &&
                record.enrollment_id === member.enrollment_id &&
                record.study_row === row &&
                record.source === 'DIRECT',
            ),
          ),
        )
      )
        confirmed.add(round);
    }
    // 출결 시트처럼, 정정 제출이 승인 대기여도 승인으로 생긴 기록이 있으면 인정된 회차다(ATT-71).
    for (const record of records)
      if (record.source === 'SUBMISSION') confirmed.add(record.round_no);
    const excluded = new Set([
      ...records.map((record) => record.round_no),
      ...queryAll<{ round_no: number }>(
        db,
        'SELECT round_no FROM attendance_submission WHERE group_id = ?',
        [group.group_id],
      ).map((row) => row.round_no),
    ]);
    const missing =
      group.study_kind === 'MENMEN'
        ? queryAll<{ end_date: string }>(
            db,
            `
        SELECT w.end_date FROM season_week w JOIN season_period p ON p.id = w.period_id
         WHERE w.activity_season_id = ? AND w.is_void = 0
           AND (p.period_type = 'VACATION' OR w.start_date < ?)
         ORDER BY w.week_no LIMIT ?
      `,
            [season.id, season.semester_study_start_on, group.planned_sessions],
          ).filter((week, index) => week.end_date < today && !excluded.has(index + 1)).length
        : 0;
    const periodEnded = isStudyPeriodEnded(
      group.period_type,
      season.semester_study_start_on,
      group.end_date,
      today,
    );
    const ended = final || periodEnded;
    const groupsByEnrollment = new Map(
      members.map(({ enrollment_id, member_id }) => {
        const presentIn = (row: string) =>
          new Set(
            records
              .filter(
                (record) =>
                  record.enrollment_id === enrollment_id &&
                  record.study_row === row &&
                  record.status === 'PRESENT' &&
                  confirmed.has(record.round_no),
              )
              .map((record) => record.round_no),
          ).size;
        const present_count = presentIn(rows[0]);
        const chinba = group.study_kind === 'MENMEN' ? presentIn('CHINBA') : null;
        const result = studyResultOf({
          presentCount: present_count,
          plannedSessions: group.planned_sessions,
          roundCount: confirmed.size + missing,
          isFinal: ended,
        });
        const resultPoints = studyResultPoints(rule, result);
        const points = result === 'FAIL' ? 0 : resultPoints;
        const fail_penalty = result === 'FAIL' ? (resultPoints ?? 0) : 0;
        const chinba_points = chinba === null ? null : chinba * STUDY_CHINBA_POINTS;
        const leader_points = studyLeaderPoints(rule, member_id === group.leader_id);
        const score: SeasonStudyGroup = {
          group_id: group.group_id,
          is_leader: member_id === group.leader_id,
          name: group.name,
          study_kind: group.study_kind,
          period_type: group.period_type,
          planned_sessions: group.planned_sessions,
          evaluation_count: group.planned_sessions,
          confirmed_round_count: confirmed.size,
          present_count,
          absent_count: (ended ? group.planned_sessions : confirmed.size + missing) - present_count,
          attendance_rate: (present_count / group.planned_sessions) * 100,
          study_result: result,
          points,
          fail_penalty,
          chinba_present_count: chinba,
          chinba_points,
          leader_points,
          subtotal: (points ?? 0) + fail_penalty + (chinba_points ?? 0) + leader_points,
        };
        return [enrollment_id, score] as const;
      }),
    );
    return {
      groupsByEnrollment,
      leaderId: group.leader_id,
      visible: unit === 'SEASON' || group.period_type === unit,
    };
  });
}

/**
 * 스터디 그룹 하나의 회원별 판정(새 출결 저장소 기준). 예전 점수 API(/attendance/scores, study-scores)도
 * 이 값을 써서 반기 점수 집계·출결 시트와 같은 점수를 낸다. 그룹이 없으면 null.
 */
export function studyGroupScoresByUser(
  db: Database,
  seasonId: number,
  groupId: number,
  rule: ScoreRule,
  final: boolean,
): Map<number, SeasonStudyGroup> | null {
  const season = seasonOf(db, seasonId);
  const group = studyScoresOf(db, season, 'SEASON', rule, final).find((item) =>
    [...item.groupsByEnrollment.values()].some((score) => score.group_id === groupId),
  );
  if (!group) return null;
  const userOf = new Map(
    enrollmentsOf(db, seasonId).map((row) => [row.enrollment_id, row.member_id] as const),
  );
  return new Map(
    [...group.groupsByEnrollment].flatMap(([enrollmentId, score]) => {
      const userId = userOf.get(enrollmentId);
      return userId === undefined ? [] : [[userId, score] as const];
    }),
  );
}

/** ATT-72 `study_kind_subtotals[]`: 종류별 그룹 소계 합. 소속 그룹이 없으면 0. */
function studyKindSubtotals(groups: readonly SeasonStudyGroup[]) {
  return (['MENMEN', 'GENERAL'] as const).map((study_kind) => ({
    study_kind,
    subtotal: groups
      .filter((group) => group.study_kind === study_kind)
      .reduce((sum, group) => sum + group.subtotal, 0),
  }));
}

/**
 * 점수에 넣을 BASE 부문. 병행 회원은 본래 부문과 병행 부문을 합쳐 센다(ATT-72).
 * 부문을 옮긴 회원은 지금 본래 부문의 기록이 없고 다른 부문의 기록이 있다. 그때는 기록이 있는 부문을 한 번씩 센다.
 */
function baseTracksOf(
  sessions: readonly BaseSession[],
  { member_id, track, parallel_track }: Enrollment,
): string[] {
  const recorded = [...recordedBaseTracks(sessions, member_id)];
  const hasMoved =
    (track === parallel_track || !recorded.includes(track)) &&
    recorded.some((item) => item !== track && item !== parallel_track);
  if (hasMoved) return recorded;
  return parallel_track && parallel_track !== track ? [track, parallel_track] : [track];
}

function calculate(
  db: Database,
  season: Season,
  unit: SeasonScoreUnit,
  rule: ScoreRule,
  final: boolean,
  today: string = todayKst(),
): { rows: SeasonScoreRow[]; not_scored: SeasonNotScored[] } {
  const groups = studyScoresOf(db, season, unit, rule, final, today);
  const period = unit === 'VACATION' ? '방학' : unit === 'SEMESTER' ? '학기' : undefined;
  const weeks = queryAll<{ week_no: number; is_void: number; end_date: string }>(
    db,
    'SELECT week_no, is_void, end_date FROM season_week WHERE activity_season_id = ?',
    [season.id],
  );
  const allBaseSessions = loadBaseSessions(db, season.id);
  const baseSessions = allBaseSessions.filter(
    (session) => unit === 'SEASON' || session.period_type === unit,
  );
  const advTeams = listTeams(db, { semesterCohort: season.id, group: 'ADV' }).map((team) => ({
    ...team,
    members: listMembers(db, team),
    sessions: loadAdvSessions(db, team).filter((session) => !period || session.period === period),
  }));
  const events = queryAll<{
    user_id: number;
    status: AttendanceStatus;
    second_status: AttendanceStatus | null;
    attendance_format: string;
  }>(
    db,
    `
    SELECT ea.user_id, ea.status, ea.second_status, e.attendance_format
      FROM events e JOIN event_attendees ea ON ea.event_id = e.id AND ea.is_external = 0
     WHERE e.semester_cohort = ? AND (
       ? = 'SEASON' OR EXISTS (
         SELECT 1 FROM season_period p WHERE p.activity_season_id = e.semester_cohort
           AND p.period_type = ? AND e.event_date BETWEEN p.start_date AND p.end_date
       )
     )
  `,
    [season.id, unit, unit],
  );
  const rows: SeasonScoreRow[] = [];
  const not_scored: SeasonNotScored[] = [];
  const bundleSize = Math.max(1, regularRuleValue(rule, 'unexcusedLatesPerAbsence'));
  for (const enrollment of enrollmentsOf(db, season.id)) {
    const { member_status, track, parallel_track, parallel_quit_on, ...identity } = enrollment;
    const role = identity.season_role;
    if (role === 'COMPLETED' || member_status === 'WITHDRAWN' || member_status === 'EXPELLED') {
      not_scored.push({
        ...identity,
        reason:
          member_status === 'WITHDRAWN' || member_status === 'EXPELLED'
            ? member_status
            : 'COMPLETED',
      });
      continue;
    }
    const ownTeams =
      role === 'ADV'
        ? advTeams.filter((team) =>
            team.members.some((member) => member.userId === identity.member_id),
          )
        : [];
    const team = ownTeams[0];
    let missing = 0;
    // shortcut: 백엔드와 다르게 마감 뒤 미제출을 결석으로 계산하지 않음, 백엔드가 같은 기획으로 바뀌면 이 주석을 지움
    const advStatuses = ownTeams.flatMap((own) => {
      const teamMember = own.members.find((member) => member.userId === identity.member_id);
      return own.sessions.flatMap((session) => {
        const record = session.records.find(
          (item) => item.memberId === teamMember?.id && item.status !== 'unmarked',
        );
        const week = weeks.find(({ week_no }) => week_no === session.weekNum);
        if (week?.is_void && !record) return [];
        if (own.track === parallel_track && isAfterParallelQuit(week?.end_date, parallel_quit_on))
          return [];
        if (record) return [record.status];
        const isClosed = week ? week.end_date < today : session.weekStatus === 'CLOSED';
        if (!isClosed) return [];
        if (session.submitted) return [null];
        // 팀을 만들기 전에 끝난 주차는 미제출로 세지 않는다.
        if (week && week.end_date < own.createdAt) return [];
        missing++;
        return [];
      });
    });
    const statuses =
      role === 'ADV'
        ? advStatuses
        : baseTracksOf(allBaseSessions, enrollment).flatMap((own) =>
            countedBaseWeeks(
              baseSessions,
              own,
              identity.member_id,
              own === parallel_track ? parallel_quit_on : null,
              today,
            ).map((week) => week.status),
          );
    const count = (status: AttendanceStatus) => statuses.filter((item) => item === status).length;
    const converted = Math.floor(count('unexcusedLate') / bundleSize);
    const unexcused = count('unexcusedAbsent') + converted;
    const attended = count('present') + count('late') + count('earlyLeave') + count('remote');
    const attendance = {
      present_count: count('present'),
      late_count: count('late'),
      early_leave_count: count('earlyLeave'),
      excused_absence_count: count('absent'),
      approved_absence_count: count('excusedAbsent'),
      remote_count: count('remote'),
      unexcused_late_count: count('unexcusedLate'),
      unexcused_absence_count: count('unexcusedAbsent'),
      missing_submission_count: missing,
      converted_absence_count: converted,
      total_unexcused_absence_count: unexcused,
      team_remote_count:
        role === 'ADV'
          ? (team?.sessions.filter((session) =>
              session.records.some((record) => record.status === 'remote'),
            ).length ?? 0)
          : null,
      target_week_count: statuses.length,
      attendance_rate: statuses.length
        ? Math.round((attended / statuses.length) * 1000) / 10
        : null,
    };
    const sessionDetails: SeasonScoreDetail[] = [];
    addDetail(sessionDetails, 'LATE', count('late'), regularWeekPoints(rule, 'late'));
    addDetail(
      sessionDetails,
      'EARLY_LEAVE',
      count('earlyLeave'),
      regularWeekPoints(rule, 'earlyLeave'),
    );
    addDetail(
      sessionDetails,
      'EXCUSED_ABSENCE',
      count('absent'),
      regularWeekPoints(rule, 'absent'),
    );
    addDetail(
      sessionDetails,
      'APPROVED_ABSENCE',
      count('excusedAbsent'),
      regularWeekPoints(rule, 'excusedAbsent'),
    );
    addDetail(
      sessionDetails,
      'UNEXCUSED_ABSENCE',
      count('unexcusedAbsent'),
      regularWeekPoints(rule, 'unexcusedAbsent'),
    );
    addDetail(
      sessionDetails,
      'UNEXCUSED_LATE',
      count('unexcusedLate') - converted * bundleSize,
      regularWeekPoints(rule, 'unexcusedLate'),
    );
    addDetail(
      sessionDetails,
      'UNEXCUSED_LATE_BUNDLE',
      converted,
      regularRuleValue(rule, 'unexcusedLatePenalty'),
    );
    // 병행 가점, 감점은 반기 전체 점수에만 넣는다(방학, 학기 구간에는 없다. ATT-72).
    const parallelKey =
      unit === 'SEASON' ? parallelRuleKeyOf(db, season.id, identity.member_id, final, today) : null;
    if (parallelKey) addDetail(sessionDetails, parallelKey, 1, PARALLEL_POINTS[parallelKey]);
    const eventDetails: SeasonScoreDetail[] = [];
    for (const event of events.filter((item) => item.user_id === identity.member_id)) {
      if (event.attendance_format === 'CONFERENCE') {
        addDetail(
          eventDetails,
          'EVENT_CHECK',
          Number(event.status === 'present'),
          rule.conferenceFirstBonus ?? 1,
        );
        addDetail(
          eventDetails,
          'EVENT_CHECK',
          Number(event.second_status === 'present'),
          rule.conferenceSecondBonus ?? 1,
        );
      } else if (event.status !== 'unmarked') {
        const keys: Partial<Record<AttendanceStatus, string>> = {
          late: 'LATE',
          earlyLeave: 'EARLY_LEAVE',
          absent: 'EXCUSED_ABSENCE',
          excusedAbsent: 'APPROVED_ABSENCE',
          unexcusedAbsent: 'UNEXCUSED_ABSENCE',
          unexcusedLate: 'UNEXCUSED_LATE',
        };
        const key = keys[event.status];
        if (key) addDetail(eventDetails, key, 1, regularWeekPoints(rule, event.status));
      }
    }
    const allStudies = groups.flatMap(
      (group) => group.groupsByEnrollment.get(identity.enrollment_id) ?? [],
    );
    const study_groups = groups
      .filter((group) => group.visible)
      .flatMap((group) => group.groupsByEnrollment.get(identity.enrollment_id) ?? []);
    const leaderCount = groups.filter(
      (group) => group.visible && group.leaderId === identity.member_id,
    ).length;
    const leaderPoints = studyRuleValue(rule, 'studyLeaderBonus');
    const studyDetails: SeasonScoreDetail[] = [];
    for (const study of study_groups) {
      if (study.study_result === 'FAIL')
        addDetail(studyDetails, 'STUDY_FAIL', 1, study.fail_penalty);
      else if (study.points !== null)
        addDetail(studyDetails, `STUDY_${study.study_result}`, 1, study.points);
      if (study.chinba_present_count)
        addDetail(
          studyDetails,
          'STUDY_CHINBA_PRESENT',
          study.chinba_present_count,
          STUDY_CHINBA_POINTS,
        );
    }
    addDetail(studyDetails, 'STUDY_LEADER', leaderCount, leaderPoints);
    // 반기 진행 중에도 예상값으로 보이고, 반기가 끝나면 확정한다(BE 회의 2026-12-19 가-5).
    const nonePenalty =
      unit === 'SEASON' &&
      lacksVacationStudy(allStudies.map((study) => ({ periodType: study.period_type })))
        ? studyRuleValue(rule, 'studyNoneCompletedPenalty')
        : 0;
    if (nonePenalty) addDetail(studyDetails, 'STUDY_NONE_COMPLETED', 1, nonePenalty);
    const scores = [
      section('SESSION', sessionDetails),
      section('EVENT', eventDetails),
      section('STUDY', studyDetails),
    ];
    const previous =
      role === 'ADV'
        ? (queryAll<{ total: number | null }>(
            db,
            `
      SELECT SUM(json_extract(s.payload, '$.section.subtotal')) AS total FROM score_snapshot s
       WHERE s.unit = 'SEASON' AND s.enrollment_id = (
         SELECT e.id FROM member_enrollment e JOIN score_snapshot history ON history.enrollment_id = e.id
          WHERE e.member_id = ? AND e.season_role = 'BASE' AND e.activity_season_id < ? AND history.unit = 'SEASON'
          ORDER BY e.activity_season_id DESC LIMIT 1
       )
    `,
            [identity.member_id, season.id],
          )[0]?.total ?? null)
        : null;
    rows.push({
      ...identity,
      season_role: role,
      track,
      parallel_track,
      total_score: scores.reduce((total, score) => total + score.subtotal, 0),
      base_final_score: previous,
      attendance,
      scores,
      study_status: study_groups.length ? 'ASSIGNED' : 'NOT_ASSIGNED',
      study_leader_bonus: { points: leaderCount * leaderPoints, is_final: final },
      study_none_penalty: { points: nonePenalty, is_final: final },
      study_kind_subtotals: studyKindSubtotals(study_groups),
      study_groups,
      warnings: unexcused >= 3 ? ['UNEXCUSED_ABSENCE_3'] : [],
    });
  }
  return { rows, not_scored };
}

interface SnapshotPayload {
  row: Omit<SeasonScoreRow, 'scores'>;
  section: SeasonScoreSection;
  not_scored: SeasonNotScored[];
  rule: SeasonScores['score_rule_set'];
}

const ruleMetadata = (season: Season, rule: ScoreRule): SeasonScores['score_rule_set'] => ({
  rule_set_id: season.score_rule_set_id,
  name: rule.name,
  unexcused_late_bundle_size: regularRuleValue(rule, 'unexcusedLatesPerAbsence'),
  study_complete_max_absences: studyRuleValue(rule, 'studyPassMaxAbsences'),
});

/** 점수를 확정할 때 "오늘"로 칠 날짜를 넘길 수 있다. 생략하면 업무상 오늘이다. */
export function freezeSeasonScores(
  db: Database,
  seasonId: number,
  today: string = todayKst(),
): number {
  const season = seasonOf(db, seasonId);
  const rule = ruleOf(db, season);
  let count = 0;
  for (const unit of UNITS) {
    const { rows, not_scored } = calculate(db, season, unit, rule, true, today);
    for (const { scores, ...row } of rows) {
      for (const score of scores) {
        const payload: SnapshotPayload = {
          row,
          section: score,
          not_scored,
          rule: ruleMetadata(season, rule),
        };
        execute(
          db,
          `
          INSERT INTO score_snapshot (activity_season_id, enrollment_id, kind, unit, payload, calc_version)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (activity_season_id, enrollment_id, kind, unit) DO NOTHING
        `,
          [seasonId, row.enrollment_id, score.kind, unit, JSON.stringify(payload), CALC_VERSION],
        );
        count += db.getRowsModified();
      }
    }
  }
  return count;
}

export function seedArchivedSeasonScores(db: Database): void {
  for (const season of queryAll<{ id: number }>(
    db,
    "SELECT id FROM activity_season WHERE status = 'ARCHIVED' ORDER BY id",
  )) {
    // 종료된 반기는 마지막 주차가 모두 지난 날 기준으로 확정한다(개발 기준 날짜를 따르지 않는다).
    const [last] = queryAll<{ day: string | null }>(
      db,
      "SELECT date(MAX(end_date), '+1 day') AS day FROM season_week WHERE activity_season_id = ?",
      [season.id],
    );
    freezeSeasonScores(db, season.id, last?.day ?? undefined);
  }
}

export function filterOf<T extends string>(
  query: URLSearchParams,
  name: string,
  allowed?: readonly T[],
): string[] {
  const values = query.getAll(name).flatMap((value) => value.split(','));
  if (
    values.some(
      (value) =>
        !value ||
        (allowed && !allowed.some((item) => item === value)) ||
        (name === 'term' && !/^[1-9]\d*$/.test(value)),
    )
  ) {
    throw new ApiError(
      400,
      'INVALID_PARAMETER_TYPE',
      `파라미터 '${name}'의 값이 올바르지 않습니다.`,
    );
  }
  return values;
}

export function readSeasonScores(
  db: Database,
  seasonId: number,
  query: URLSearchParams,
): SeasonScores {
  const season = seasonOf(db, seasonId);
  if (season.status === 'DRAFT') {
    throw new ApiError(
      409,
      'SEASON_NOT_ACTIVE',
      '진행 중이거나 종료된 반기만 점수를 볼 수 있습니다.',
    );
  }
  const [unit = 'SEASON'] = filterOf(query, 'unit', UNITS) as SeasonScoreUnit[];
  const terms = filterOf(query, 'term');
  const tracks = filterOf(query, 'track', ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING']);
  const roles = filterOf(query, 'season_role', ['BASE', 'ADV']);
  let data: ReturnType<typeof calculate>;
  let calc_version = CALC_VERSION;
  let score_rule_set: SeasonScores['score_rule_set'];
  if (season.status === 'ACTIVE') {
    const rule = ruleOf(db, season);
    data = calculate(db, season, unit, rule, false);
    score_rule_set = ruleMetadata(season, rule);
  } else {
    const snapshots = queryAll<{ payload: string; calc_version: number }>(
      db,
      `
    SELECT payload, calc_version FROM score_snapshot WHERE activity_season_id = ? AND unit = ?
  `,
      [season.id, unit],
    );
    const snapshotRows = new Map<number, SeasonScoreRow>();
    let frozenRule: SeasonScores['score_rule_set'] | undefined;
    let notScored: SeasonNotScored[] = [];
    for (const snapshot of snapshots) {
      const payload = JSON.parse(snapshot.payload) as SnapshotPayload;
      calc_version = snapshot.calc_version;
      frozenRule = payload.rule;
      notScored = payload.not_scored;
      const row = snapshotRows.get(payload.row.enrollment_id) ?? { ...payload.row, scores: [] };
      row.scores.push(payload.section);
      snapshotRows.set(row.enrollment_id, row);
    }
    // 필드 추가 전에 확정된 저장본은 study_none_penalty가 없다. 확정 점수는 다시 계산하지 않고 저장된 감점 상세로 채운다.
    for (const row of snapshotRows.values()) {
      row.study_none_penalty ??= {
        points:
          row.scores
            .find((score) => score.kind === 'STUDY')
            ?.details.find((detail) => detail.rule_key === 'STUDY_NONE_COMPLETED')?.subtotal ?? 0,
        is_final: true,
      };
      // 미이수 감점·그룹 소계 분리(ATT-72 2026-12-19) 전 저장본은 감점이 points에 음수로, 팀장 가점이 leader_bonus_points에 있다.
      row.study_groups = row.study_groups.map((group) => {
        if (group.fail_penalty !== undefined) return group;
        const { leader_bonus_points, ...rest } = group as SeasonStudyGroup & {
          leader_bonus_points?: number;
        };
        // 부호가 아니라 판정으로 나눈다(이수 배점도 음수로 정할 수 있다).
        const isFail = rest.study_result === 'FAIL';
        const points = isFail ? 0 : rest.points;
        const fail_penalty = isFail ? (rest.points ?? 0) : 0;
        const leader_points = leader_bonus_points ?? 0;
        return {
          ...rest,
          points,
          fail_penalty,
          leader_points,
          subtotal: (points ?? 0) + fail_penalty + (group.chinba_points ?? 0) + leader_points,
        };
      });
      row.study_kind_subtotals ??= studyKindSubtotals(row.study_groups);
    }
    score_rule_set = frozenRule ?? ruleMetadata(season, ruleOf(db, season));
    data = { rows: [...snapshotRows.values()], not_scored: notScored };
  }
  data.rows.sort(
    (a, b) =>
      (a.season_role === b.season_role ? 0 : a.season_role === 'BASE' ? -1 : 1) ||
      b.term - a.term ||
      a.name.localeCompare(b.name, 'ko'),
  );
  for (const row of data.rows)
    row.scores.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const matches = (row: Pick<SeasonNotScored, 'term' | 'season_role'>, track?: string) =>
    (!terms.length || terms.includes(String(row.term))) &&
    (!roles.length || roles.includes(row.season_role)) &&
    (!tracks.length || (track !== undefined && tracks.includes(track)));
  const rows = data.rows.filter((row) => matches(row, row.track));
  const not_scored = data.not_scored.filter((row) => matches(row));
  const result: SeasonScores = {
    season_id: season.id,
    season_status: season.status,
    unit,
    source: season.status === 'ACTIVE' ? 'LIVE' : 'SNAPSHOT',
    calc_version,
    score_rule_set,
    summary: {
      scored_count: rows.length,
      not_scored_count: not_scored.length,
      warning_count: rows.filter((row) => row.warnings.length > 0).length,
    },
    rows,
    not_scored,
  };
  return result;
}

export const seasonScoreRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/admin/attendance/seasons/:seasonId/scores',
    summary: 'ATT-72 반기 점수 집계',
    handler: ({ db, params, query }) => {
      requireAny(db, 'ATTENDANCE_SCORE_READ');
      return { status: 200, data: readSeasonScores(db, Number(params.seasonId), query) };
    },
  },
];
