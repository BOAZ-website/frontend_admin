/**
 * 출결 점수 집계 API. 팀·회원(멘멘 스터디는 멘멘/친바 줄별)의 주차별 상태와 점수, 합계를 돌려준다.
 * 계산식은 출결 관리 화면(InternalCategoryAttendancePage)의 점수 계산과 같다.
 *   · 스터디: 스터디 점수 현황과 같은 계산(studyScoreRoutes.ts의 groupScores, 백엔드 ATT-72)으로 스터디 하나의 총점
 *   · ADV·BASE: 지각·조퇴·결석·무단결석 감점 + 무단지각 3회 환산(attendanceScore.ts)
 *   · BASE의 휴강 주차와 병행 부문의 포기일부터의 주차는 뺀다(seasonScoreRoutes.ts의 calculate와 같은 조건)
 *   · BASE 병행 부문 팀의 줄: 병행 가점, 감점을 더한다(parallelScore.ts. 주차를 고르거나 방학만 볼 때는 뺀다)
 *   · period(방학·학기)를 주면 그 기간의 주차만 계산한다
 * 점수 규칙은 DB(score_rules)에서 반기 시작일에 적용되던 버전을 쓴다.
 */
import type { Database } from 'sql.js';

import type { AttendanceScoresResponse, TeamScoreDto } from '@/entities/attendance/model/dto';
import {
  regularAttendanceSummary,
  regularWeekPoints,
} from '@/entities/score-rule/model/attendanceScore';
import { PARALLEL_POINTS } from '@/entities/score-rule/model/parallelScore';
import { getActiveRule } from '@/entities/score-rule/model/lib';
import type { ScoreRule } from '@/entities/score-rule/model/types';
import { queryAll } from '@/shared/db/createDatabase';

import { isAfterParallelQuit, parallelRuleKeyOf } from '../parallelScore';
import {
  listMembers,
  listTeams,
  loadSessions,
  MENTORING_SUB_TYPES,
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
  periodWeekNums: ReadonlySet<number> | undefined,
  isFinal: boolean,
  isVacation: boolean,
  seasonId: number,
): TeamScoreDto {
  // 스터디 점수는 주차를 골라도 스터디 전체 회차로 매긴다(판정이 계획 회차 대비 출석률이라서).
  const studyScores =
    team.group === 'STUDY'
      ? new Map(
          groupScores(db, team, rule, isFinal).map(({ member, group }) => [member.userId, group]),
        )
      : undefined;
  const sessions = loadSessions(db, team.id).filter(
    (session) =>
      session.weekStatus !== 'UPCOMING' &&
      (weekNum === undefined || session.weekNum === weekNum) &&
      (periodWeekNums === undefined || periodWeekNums.has(session.weekNum)),
  );
  const subTypes: readonly SubType[] = team.kind === 'MENTORING' ? MENTORING_SUB_TYPES : [''];
  // 병행 점수는 반기에 한 번 주는 점수라 학기 보기(주차를 고르지 않았을 때)에만 넣는다.
  const showsParallel = team.group === 'BASE' && weekNum === undefined && !isVacation;
  const weekOf = new Map(
    queryAll<{ week_no: number; is_void: number; end_date: string }>(
      db,
      'SELECT week_no, is_void, end_date FROM season_week WHERE activity_season_id = ?',
      [seasonId],
    ).map((week) => [week.week_no, week]),
  );
  const enrollments = new Map(enrollmentsOf(db, seasonId).map((row) => [row.member_id, row]));

  const rows = listMembers(db, team.id).flatMap((member) =>
    subTypes.map((subType) => {
      const enrollment = enrollments.get(member.userId);
      const weeks = sessions.flatMap((session) => {
        const week = weekOf.get(session.weekNum);
        if (
          (team.group === 'BASE' && week?.is_void) ||
          (team.group !== 'STUDY' &&
            team.track === enrollment?.parallel_track &&
            isAfterParallelQuit(week?.end_date, enrollment.parallel_quit_on))
        )
          return [];
        const status =
          session.records.find(
            (record) => record.memberId === member.id && record.subType === subType,
          )?.status ?? 'unmarked';
        return [{ weekNum: session.weekNum, status, points: regularWeekPoints(rule, status) }];
      });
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
      const parallelKey =
        showsParallel && member.parallelTrack === team.track
          ? parallelRuleKeyOf(db, seasonId, member.userId, isFinal)
          : null;
      const parallelPoints = parallelKey ? PARALLEL_POINTS[parallelKey] : 0;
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
        ...(team.group === 'BASE' && { parallelPoints }),
        totalScore: study
          ? (points ?? 0) + (chinbaPoints ?? 0) + leaderBonus
          : regularAttendanceSummary(
              rule,
              weeks.map((week) => week.status),
            ).totalDeduction + parallelPoints,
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
              periodWeekNums,
              semester.status === 'ENDED',
              period === '방학',
              semester.cohort,
            ),
          ),
      };
      return response;
    },
  },
];
