import type { Database } from 'sql.js';

import type {
  AttendanceOverview,
  OverviewCellState,
  OverviewColumn,
  OverviewRow,
  OverviewStatus,
} from '@/entities/attendance/model/attendanceOverviewDto';
import { seasonScoreParts } from '@/entities/attendance/model/seasonScoreParts';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { loadAdvSessions } from '../advRecords';
import { isAfterParallelQuit, loadBaseSessions, recordedBaseTracks } from '../baseRecords';
import { listMembers, listTeams } from '../queries';
import { ApiError, type MockRoute } from '../router';
import { hasPermission, requireAny } from './adminAccountRoutes';
import { enrollmentsOf, filterOf, readSeasonScores, seasonOf } from './seasonScoreRoutes';

// shortcut: 스터디, 행사 열은 만들지 않는다. 점수 집계 화면은 BASE, ADV 열만 쓴다. 출결 종합 화면을 만들 때 더한다.
const TYPES = ['BASE', 'ADV'] as const;
const ROLES = ['BASE', 'ADV', 'COMPLETED'] as const;

const STATUS: Record<AttendanceStatus, OverviewStatus | null> = {
  present: 'PRESENT',
  late: 'LATE',
  earlyLeave: 'EARLY_LEAVE',
  absent: 'EXCUSED_ABSENCE',
  excusedAbsent: 'APPROVED_ABSENCE',
  remote: 'REMOTE',
  unexcusedLate: 'UNEXCUSED_LATE',
  unexcusedAbsent: 'UNEXCUSED_ABSENCE',
  unmarked: null,
};

const BLANK: OverviewCellState = {
  status: null,
  source: null,
  is_missing_submission: false,
  is_pending: false,
};

interface Week extends Record<string, unknown> {
  id: number;
  week_no: number;
  is_void: number;
  end_date: string;
  period_type: 'VACATION' | 'SEMESTER';
  period_week_no: number;
}

export function readAttendanceOverview(
  db: Database,
  seasonId: number,
  query: URLSearchParams,
): AttendanceOverview {
  const actor = requireAny(
    db,
    'ATTENDANCE_BASE_READ',
    'ATTENDANCE_ADV_READ',
    'ATTENDANCE_STUDY_READ',
    'ATTENDANCE_EVENT_READ',
  );
  const season = seasonOf(db, seasonId);
  const terms = filterOf(query, 'term');
  const tracks = filterOf(query, 'track', ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING']);
  const roles = filterOf(query, 'season_role', ROLES);
  const asked = filterOf(query, 'activity_type', ['BASE', 'ADV', 'STUDY', 'EVENT']);
  const [periodType] = filterOf(query, 'period_type', ['VACATION', 'SEMESTER']);
  if (asked.some((type) => !hasPermission(db, actor, `ATTENDANCE_${type}_READ`))) {
    throw new ApiError(403, 'ACCESS_DENIED', '해당 리소스에 접근할 권한이 없습니다.');
  }
  const types = TYPES.filter(
    (type) =>
      (!asked.length || asked.includes(type)) &&
      hasPermission(db, actor, `ATTENDANCE_${type}_READ`),
  );

  const today = todayKst();
  let activityWeekNo = 0;
  const weeks = queryAll<Week>(
    db,
    `SELECT w.id, w.week_no, w.is_void, w.end_date, p.period_type,
            (SELECT COUNT(*) FROM season_week x
              WHERE x.period_id = w.period_id AND x.week_no <= w.week_no) AS period_week_no
       FROM season_week w JOIN season_period p ON p.id = w.period_id
      WHERE w.activity_season_id = ? ORDER BY w.week_no`,
    [season.id],
  )
    // shortcut: 활동 주차는 반기 1주차부터 센다(base_start_on, adv_start_on은 보지 않는다). 시작 주차가 다른 반기를 다룰 때 고친다.
    .map((week) => ({ ...week, activity_week_no: week.is_void ? null : ++activityWeekNo }))
    .filter((week) => !periodType || week.period_type === periodType);
  const columns = weeks.flatMap((week) =>
    types.map((type): OverviewColumn => ({
      column_key: `${type}:${week.id}`,
      activity_type: type,
      // shortcut: BASE 활동 날짜(부문 요일)는 계산하지 않는다. 날짜를 보여 주는 화면이 생기면 채운다.
      date: null,
      week_id: week.id,
      week_no: week.week_no,
      period_type: week.period_type,
      period_week_no: week.period_week_no,
      group_id: null,
      group_name: null,
      round_no: null,
      event_id: null,
      event_name: null,
      column_name: null,
      is_void: week.is_void === 1,
      is_closed: week.end_date < today,
    })),
  );

  const baseSessions = loadBaseSessions(db, season.id);
  const baseStateOf = (track: string, memberId: number, week: Week): OverviewCellState => {
    const status = baseSessions
      .find((session) => session.track === track && session.week_no === week.week_no)
      ?.statuses.get(memberId);
    return status ? { ...BLANK, status: STATUS[status], source: 'DIRECT' } : BLANK;
  };
  const advTeams = listTeams(db, { semesterCohort: season.id, group: 'ADV' }).map((team) => ({
    ...team,
    members: listMembers(db, team),
    sessions: loadAdvSessions(db, team),
  }));
  type Team = (typeof advTeams)[number];
  const advStateOf = (team: Team | undefined, memberId: number, week: Week): OverviewCellState => {
    const teamMember = team?.members.find((member) => member.userId === memberId);
    const session = team?.sessions.find((item) => item.weekNo === week.week_no);
    const record = session?.records.find(
      (item) => item.memberId === teamMember?.id && item.subType === '' && STATUS[item.status],
    );
    if (record) return { ...BLANK, status: STATUS[record.status], source: 'DIRECT' };
    // ATT-72와 같게, 마감이 지나도록 제출하지 않은 ADV 주차는 무단결석으로 본다.
    return session?.isMissing
      ? { ...BLANK, status: 'UNEXCUSED_ABSENCE', is_missing_submission: true }
      : BLANK;
  };

  const scores =
    hasPermission(db, actor, 'ATTENDANCE_SCORE_READ') && season.status !== 'DRAFT'
      ? new Map(
          readSeasonScores(db, season.id, new URLSearchParams()).rows.map((row) => [
            row.enrollment_id,
            row,
          ]),
        )
      : null;

  const rows = enrollmentsOf(db, season.id)
    .filter(
      (row) =>
        (!terms.length || terms.includes(String(row.term))) &&
        (!roles.length || roles.includes(row.season_role)) &&
        (!tracks.length ||
          tracks.includes(row.track) ||
          (row.parallel_track !== null && tracks.includes(row.parallel_track))),
    )
    .sort(
      (a, b) =>
        ROLES.indexOf(a.season_role) - ROLES.indexOf(b.season_role) ||
        b.term - a.term ||
        a.name.localeCompare(b.name, 'ko'),
    )
    .map(({ member_status, parallel_quit_on, ...row }): OverviewRow => {
      const parallelTrack = row.parallel_track;
      // 본래 부문의 기록을 먼저 고른다. 부문을 옮긴 회원만 옮기기 전 부문의 기록을 보인다.
      const recordedTracks = recordedBaseTracks(baseSessions, row.member_id);
      const ownTrack = recordedTracks.has(row.track)
        ? row.track
        : ([...recordedTracks].find((track) => track !== parallelTrack) ?? row.track);
      const ownAdvTeams = advTeams.filter((team) =>
        team.members.some((member) => member.userId === row.member_id),
      );
      // 두 ADV 팀이면 하나는 병행 부문 팀이다(groupRoutes.ts canJoinAdvTeam).
      const ownAdvTeam = ownAdvTeams.find((team) => team.track !== parallelTrack);
      const parallelAdvTeam = ownAdvTeams.find((team) => team.track === parallelTrack);
      const stateOf = (week: Week) =>
        row.season_role === 'ADV'
          ? advStateOf(ownAdvTeam, row.member_id, week)
          : baseStateOf(ownTrack, row.member_id, week);
      const parallelStateOf = (track: string, week: Week) =>
        row.season_role === 'ADV'
          ? advStateOf(parallelAdvTeam, row.member_id, week)
          : baseStateOf(track, row.member_id, week);
      const cells = weeks.flatMap((week) =>
        types.map((type) => {
          const isApplicable = type === row.season_role;
          return {
            column_key: `${type}:${week.id}`,
            is_applicable: isApplicable,
            activity_week_no: isApplicable ? week.activity_week_no : null,
            ...(isApplicable ? stateOf(week) : BLANK),
            parallel:
              isApplicable && parallelTrack
                ? {
                    track: parallelTrack,
                    // shortcut: 포기일부터의 병행 칸은 비운다. 포기 표시 방법이 명세에서 정해지면 맞춘다(ATT-72 협의 항목).
                    ...(isAfterParallelQuit(week.end_date, parallel_quit_on)
                      ? BLANK
                      : parallelStateOf(parallelTrack, week)),
                  }
                : null,
          };
        }),
      );
      // ATT-72와 같게, 휴강 주차는 BASE만 뺀다. ADV는 기록이 있는 칸만 세어진다(빈 칸은 null).
      const statuses = cells.flatMap((cell, index) =>
        cell.is_applicable && !(columns[index]?.is_void && row.season_role === 'BASE')
          ? [cell.status, ...(cell.parallel ? [cell.parallel.status] : [])]
          : [],
      );
      const count = (...keys: OverviewStatus[]) =>
        statuses.filter((status) => status !== null && keys.includes(status)).length;
      const recorded = statuses.filter((status) => status !== null).length;
      const attended = count('PRESENT', 'LATE', 'EARLY_LEAVE', 'REMOTE');
      const scored = scores?.get(row.enrollment_id);
      return {
        ...row,
        cells,
        summaries: types
          .filter((type) => type === row.season_role)
          .map((type) => ({
            activity_type: type,
            present_count: count('PRESENT'),
            late_count: count('LATE', 'UNEXCUSED_LATE'),
            absence_count: count('EXCUSED_ABSENCE', 'APPROVED_ABSENCE', 'UNEXCUSED_ABSENCE'),
            attendance_rate: recorded ? Math.round((attended / recorded) * 1000) / 10 : null,
          })),
        score: scored
          ? {
              source: season.status === 'ACTIVE' ? 'LIVE' : 'SNAPSHOT',
              ...seasonScoreParts(scored),
              is_final: season.status !== 'ACTIVE',
            }
          : null,
        not_scored_reason:
          member_status === 'WITHDRAWN' || member_status === 'EXPELLED'
            ? member_status
            : row.season_role === 'COMPLETED'
              ? 'COMPLETED'
              : null,
      };
    });

  return { columns, rows };
}

export const attendanceOverviewRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/admin/attendance/seasons/:seasonId/overview',
    summary: 'ATT-79 출결 종합 조회(BASE, ADV 열과 회원별 점수)',
    handler: ({ db, params, query }) => ({
      status: 200,
      data: readAttendanceOverview(db, Number(params.seasonId), query),
    }),
  },
];
