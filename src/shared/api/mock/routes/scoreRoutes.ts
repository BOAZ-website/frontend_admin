/**
 * 출결 점수 집계 API. 팀·회원(멘멘 스터디는 멘멘/친바 줄별)의 주차별 상태와 점수, 합계를 돌려준다.
 * 계산식은 출결 관리 화면(InternalCategoryAttendancePage)의 점수 계산과 같다.
 *   · 스터디: 스터디 점수 현황과 같은 계산(studyScoreRoutes.ts의 groupScores, 백엔드 ATT-72)으로 스터디 하나의 총점
 *   · ADV·BASE: 지각·조퇴·결석·무단결석 감점 + 무단지각 3회 환산(attendanceScore.ts)
 *   · BASE의 휴강 주차와 병행 부문의 포기일부터의 주차는 뺀다(seasonScoreRoutes.ts의 calculate와 같은 조건)
 *   · 병행 가점, 감점은 넣지 않는다. 출결 관리 탭의 총점은 출결로 생긴 점수만이다(ATT-72)
 *   · ADV의 미제출 주차는 기록이 없는 출결 대상을 무단결석으로 센다(seasonScoreRoutes.ts의 calculate와 같다)
 *   · period(방학·학기)를 주면 그 기간의 주차만 계산한다
 *   · BASE의 weekNum은 공통 주차 번호다(ADV는 ADV 활동 주차 번호, 스터디는 옛 주차 번호)
 *   · ADV의 기간은 공통 주차의 기간(방학·학기)으로 가르고, 시작하지 않은 주차는 기록이 있을 때만 준다
 * 점수 규칙은 DB(score_rules)에서 반기 시작일에 적용되던 버전을 쓴다.
 * shortcut: ADV의 휴강 주차는 활동 주차 번호가 없어 직접 입력한 기록이 있어도 빠진다. ADV 화면을 ERD 점수 API로 옮기면 ADV를 이 API에서 뺀다.
 * shortcut: BASE 줄은 옛 주차 번호로 방학과 학기를 가른다. BASE 화면을 /admin/attendance/base로 옮기면(#372) BASE를 이 API에서 뺀다.
 */
import type { Database } from 'sql.js';

import type { AttendanceScoresResponse, TeamScoreDto } from '@/entities/attendance/model/dto';
import {
  regularAttendanceSummary,
  regularWeekPoints,
} from '@/entities/score-rule/model/attendanceScore';
import { getActiveRule } from '@/entities/score-rule/model/lib';
import type { ScoreRule } from '@/entities/score-rule/model/types';
import type { StudyPeriod } from '@/entities/study-team/model/dto';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { loadAdvSessions } from '../advRecords';
import {
  type BaseSession,
  countedBaseWeeks,
  isAfterParallelQuit,
  loadBaseSessions,
} from '../baseRecords';
import {
  listMembers,
  listTeams,
  loadSessions,
  MENTORING_SUB_TYPES,
  PERIOD_TYPE_OF,
  resolveSemester,
  semesterWeeks,
  STUDY_PERIODS,
  type SubType,
  TEAM_GROUPS,
  type TeamDto,
} from '../queries';
import { ApiError, type MockRoute } from '../router';
import { oneOf, parsePositiveInt } from '../validate';
import { listScoreRules } from './scoreRuleRoutes';
import { enrollmentsOf } from './seasonScoreRoutes';
import { groupScores } from './studyScoreRoutes';

function teamScores(
  db: Database,
  team: TeamDto,
  rule: ScoreRule,
  weekNum: number | undefined,
  period: StudyPeriod | undefined,
  periodWeekNums: ReadonlySet<number> | undefined,
  isFinal: boolean,
  seasonId: number,
): TeamScoreDto {
  // 스터디 점수는 주차를 골라도 스터디 전체 회차로 매긴다(판정이 계획 회차 대비 출석률이라서).
  const studyScores =
    team.group === 'STUDY'
      ? new Map(
          groupScores(db, team, rule, isFinal).map(({ member, group }) => [member.userId, group]),
        )
      : undefined;
  const isBase = team.group === 'BASE';
  // shortcut: 화면의 방학·학기 탭이 옛 주차 번호로 칸을 나눠 총점도 그 번호로 가른다. BASE 화면을 옮기면(#372) period_type만 본다.
  const legacyWeekNums = new Map(
    queryAll<{ session_id: number; week_num: number }>(
      db,
      `SELECT b.session_id, w.week_num FROM base_team_sessions b JOIN weeks w ON w.id = b.week_id
        WHERE b.team_id = ?`,
      [team.id],
    ).map((row) => [row.session_id, row.week_num]),
  );
  const isInPeriod = (session: BaseSession): boolean => {
    if (period === undefined || periodWeekNums === undefined) return true;
    const legacyWeekNum = legacyWeekNums.get(session.id);
    return legacyWeekNum === undefined
      ? session.period_type === PERIOD_TYPE_OF[period]
      : periodWeekNums.has(legacyWeekNum);
  };
  const baseSessions = (isBase ? loadBaseSessions(db, seasonId) : []).filter(
    (session) => (weekNum === undefined || session.week_no === weekNum) && isInPeriod(session),
  );
  const advSessions = () =>
    loadAdvSessions(db, team).flatMap(
      ({ activityNo, periodType, startDate, endDate, isMissing, records }) =>
        activityNo !== null &&
        (startDate <= todayKst() || records.length > 0) &&
        (period === undefined || periodType === PERIOD_TYPE_OF[period])
          ? [{ weekNum: activityNo, endDate, isMissing, records }]
          : [],
    );
  const studySessions = () =>
    loadSessions(db, team)
      .filter(
        (session) =>
          session.weekStatus !== 'UPCOMING' &&
          (periodWeekNums === undefined || periodWeekNums.has(session.weekNum)),
      )
      .map((session) => ({ ...session, endDate: undefined, isMissing: false }));
  const sessions = (isBase ? [] : team.group === 'ADV' ? advSessions() : studySessions()).filter(
    (session) => weekNum === undefined || session.weekNum === weekNum,
  );
  const subTypes: readonly SubType[] = team.kind === 'MENTORING' ? MENTORING_SUB_TYPES : [''];
  const enrollments = new Map(enrollmentsOf(db, seasonId).map((row) => [row.member_id, row]));

  const rows = listMembers(db, team).flatMap((member) =>
    subTypes.map((subType) => {
      const enrollment = enrollments.get(member.userId);
      const quitOn = team.track === enrollment?.parallel_track ? enrollment.parallel_quit_on : null;
      const baseWeeks = countedBaseWeeks(
        baseSessions,
        team.track,
        member.userId,
        quitOn,
        todayKst(),
      ).map(({ weekNo, status }) => ({
        weekNum: weekNo,
        status: status ?? 'unmarked',
        points: regularWeekPoints(rule, status ?? 'unmarked'),
      }));
      const groupWeeks = sessions.flatMap((session) => {
        if (isAfterParallelQuit(session.endDate, quitOn)) return [];
        const status =
          session.records.find(
            (record) => record.memberId === member.id && record.subType === subType,
          )?.status ?? (session.isMissing ? 'unexcusedAbsent' : 'unmarked');
        return [{ weekNum: session.weekNum, status, points: regularWeekPoints(rule, status) }];
      });
      const weeks = isBase ? baseWeeks : groupWeeks;
      const study = studyScores?.get(member.userId);
      const isChinba = subType === '친바';
      // 이 API의 points는 판정 점수 하나로 준다(이수 점수 + 미이수 감점).
      const points =
        isChinba || !study || study.points === null ? null : study.points + study.failPenalty;
      const chinbaPoints = isChinba ? (study?.chinbaPoints ?? null) : null;
      const leaderBonus = isChinba ? 0 : (study?.leaderBonus ?? 0);
      const attendedCount = study
        ? isChinba
          ? (study.chinbaPresentCount ?? 0)
          : study.presentCount
        : weeks.filter((week) => week.status === 'present').length;
      const isLeader = !isChinba && team.leaderId === member.userId;
      return {
        memberId: member.id,
        userId: member.userId,
        name: member.name,
        term: member.term,
        track: member.track,
        subType,
        isLeader,
        weeks,
        attendedCount,
        ...(study && { points, chinba_points: chinbaPoints, leader_bonus: leaderBonus }),
        totalScore: study
          ? (points ?? 0) + (chinbaPoints ?? 0) + leaderBonus
          : regularAttendanceSummary(
              rule,
              weeks.map((week) => week.status),
            ).totalDeduction,
      };
    }),
  );

  return {
    teamId: team.id,
    teamName: team.teamName,
    group: team.group,
    track: team.track,
    kind: team.kind,
    members: rows,
  };
}

export const scoreRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/attendance/scores',
    summary: '팀·회원별 출결 점수 집계와 주차별 점수(semester·group·teamId·weekNum으로 거른다)',
    handler: ({ db, query }) => {
      const semester = resolveSemester(db, query.get('semester'));
      const group = oneOf(query.get('group') ?? undefined, TEAM_GROUPS, 'group');
      const teamId = query.get('teamId') ?? undefined;
      const weekNum = parsePositiveInt(query.get('weekNum'), 'weekNum');
      const period = oneOf(query.get('period') ?? undefined, STUDY_PERIODS, 'period');
      const periodWeekNums = period
        ? new Set(
            semesterWeeks(db, semester.cohort)
              .filter((week) => week.period === period)
              .map((week) => week.weekNum),
          )
        : undefined;
      const rule = getActiveRule(listScoreRules(db));
      if (!rule) {
        throw new ApiError(
          409,
          'SCORE_RULE_NOT_FOUND',
          `${semester.semester} 반기에 적용할 점수 규칙이 없습니다.`,
        );
      }

      const response: AttendanceScoresResponse = {
        semester,
        rule: { id: rule.id ?? null, name: rule.name, term: rule.term, version: rule.version },
        teams: listTeams(db, { semesterCohort: semester.cohort, group })
          .filter((team) => !teamId || team.id === teamId)
          .map((team) =>
            teamScores(
              db,
              team,
              rule,
              weekNum,
              period,
              periodWeekNums,
              semester.status === 'ENDED',
              semester.cohort,
            ),
          ),
      };
      return response;
    },
  },
];
