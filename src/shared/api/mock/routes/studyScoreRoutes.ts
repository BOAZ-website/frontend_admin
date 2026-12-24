/**
 * 스터디 점수 현황 API. 백엔드 ATT-72(점수 집계)의 스터디 판정 규칙으로 계산해 회원별·스터디별 점수를 돌려준다.
 *   · 출석률 = 출석 회차 ÷ 계획 회차. 100% 개근, 70% 이상 이수, 70% 미만 미이수(studyScore.ts)
 *   · 친바 출석 1건 0.5점(멘멘만), 팀장 가점은 이수 여부와 상관없이 스터디마다
 *   · 이수 0개 감점은 반기 종료(고정 값)에서만, 소속 스터디가 없는 회원은 미배정(0점)
 * 점수는 화면에서 계산하지 않는다. 화면은 이 응답을 표시만 한다.
 */
import type { Database } from 'sql.js';

import type {
  StudyScoreGroupDto,
  StudyScoreRowDto,
  StudyScoreSummaryResponse,
} from '@/entities/attendance/model/dto';
import { getActiveRule } from '@/entities/score-rule/model/lib';
import { PLANNED_SESSIONS_MIN } from '@/entities/study-team/model/groupDto';
import {
  isStudyAttended,
  STUDY_CHINBA_POINTS,
  isStudyPeriodEnded,
  lacksVacationStudy,
  studyLeaderPoints,
  studyResultOf,
  studyResultPoints,
  studyRuleValue,
  type StudyResult,
} from '@/entities/score-rule/model/studyScore';
import type { ScoreRule } from '@/entities/score-rule/model/types';
import type { Track } from '@/entities/track/model/track';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import type { SemesterDto } from '@/entities/cohort/model/dto';
import type { StudyPeriod } from '@/entities/study-team/model/dto';

import {
  listTeams,
  loadSessions,
  PERIOD_TYPE_OF,
  resolveSemester,
  STUDY_PERIODS,
  type TeamDto,
} from '../queries';
import { ApiError, type MockRoute } from '../router';
import { oneOf } from '../validate';
import { listScoreRules } from './scoreRuleRoutes';
import { studyGroupScoresByUser } from './seasonScoreRoutes';

interface GroupMemberRow extends Record<string, unknown> {
  id: string;
  user_id: number;
  name: string;
  term: number;
  track: Track;
  season_role: string;
}

interface MemberInfo {
  userId: number;
  name: string;
  term: number;
  track: Track;
}

/** 이 스터디의 운영 기간이 끝났는지(ATT-72). 반기·기간 정보가 없으면 끝나지 않은 것으로 본다. */
function isTeamPeriodEnded(db: Database, team: TeamDto): boolean {
  const periodType = PERIOD_TYPE_OF[team.period];
  const row = queryAll<{ semester_study_start_on: string | null; end_date: string }>(
    db,
    `SELECT s.semester_study_start_on, p.end_date
       FROM activity_season s JOIN season_period p ON p.activity_season_id = s.id
      WHERE s.id = ? AND p.period_type = ?`,
    [team.cohort, periodType],
  )[0];
  if (!row) return false;
  const today = todayKst();
  return isStudyPeriodEnded(periodType, row.semester_study_start_on, row.end_date, today);
}

export function groupScores(
  db: Database,
  team: TeamDto,
  rule: ScoreRule,
  isSeasonFinal: boolean,
): { member: MemberInfo; group: StudyScoreGroupDto }[] {
  // 반기 종료가 아니라 스터디 운영 기간 종료로 최종 판정한다(ATT-72).
  const isFinal = isSeasonFinal || isTeamPeriodEnded(db, team);
  const planned = team.plannedSessions ?? PLANNED_SESSIONS_MIN[PERIOD_TYPE_OF[team.period]];
  // ponytail: 주차 출석부의 기간 내 번호를 쓴다. ATT-48 연결 시 그룹의 회차 번호로 바꾼다.
  const weekOffset = team.period === '학기' ? 8 : 0;
  const sessions = new Map(
    loadSessions(db, team.id)
      .filter(
        (session) =>
          session.period === team.period &&
          session.weekStatus !== 'UPCOMING' &&
          session.weekNum - weekOffset <= planned,
      )
      .map((session) => [session.weekNum - weekOffset, session]),
  );
  const isMentoring = team.kind === 'MENTORING';
  const members = queryAll<GroupMemberRow>(
    db,
    `SELECT tm.id, tm.user_id, u.name, COALESCE(m.term, u.term) AS term,
            COALESCE(m.track, u.track) AS track, e.season_role
       FROM all_group_members tm
       JOIN member u ON u.id = tm.user_id
       JOIN member_enrollment e ON e.member_id = tm.user_id AND e.activity_season_id = ?
       LEFT JOIN member_history m ON m.id = tm.member_id
      WHERE tm.team_id = ?
      ORDER BY tm.sort_order, tm.id`,
    [team.cohort, team.id],
  );

  const storedScores = studyGroupScoresByUser(
    db,
    team.cohort,
    Number(team.id),
    rule,
    isSeasonFinal,
  );

  return members.map((member) => {
    const statusOf = (round: number, subType: '' | '멘멘' | '친바') =>
      sessions
        .get(round)
        ?.records.find((record) => record.memberId === member.id && record.subType === subType)
        ?.status ?? null;
    const rounds = Array.from({ length: planned }, (_, index) =>
      sessions.has(index + 1)
        ? (statusOf(index + 1, isMentoring ? '멘멘' : '') ?? 'unmarked')
        : null,
    );
    const presentCount = rounds.filter(isStudyAttended).length;
    const absentCount = isFinal
      ? Math.max(0, planned - presentCount)
      : sessions.size - presentCount;
    const chinbaPresentCount = isMentoring
      ? [...sessions.keys()].filter((round) => statusOf(round, '친바') === 'present').length
      : null;
    const chinbaPoints =
      chinbaPresentCount === null ? null : chinbaPresentCount * STUDY_CHINBA_POINTS;
    const stored = storedScores?.get(member.user_id);
    // 새 출결 저장소에 그룹이 있으면 그 판정(반기 점수 집계와 같은 계산)을 쓴다.
    const studyResult =
      stored?.study_result ??
      studyResultOf({
        presentCount,
        plannedSessions: planned,
        roundCount: sessions.size,
        isFinal,
      });
    // 미이수 감점은 이수 점수와 나눠 둔다(ATT-72 2026-12-19).
    const resultPoints = studyResultPoints(rule, studyResult);
    const points = stored ? stored.points : studyResult === 'FAIL' ? 0 : resultPoints;
    const failPenalty = stored
      ? stored.fail_penalty
      : studyResult === 'FAIL'
        ? (resultPoints ?? 0)
        : 0;
    const isLeader = team.leaderId === member.user_id;
    const leaderBonus = studyLeaderPoints(rule, isLeader);

    return {
      member: { userId: member.user_id, name: member.name, term: member.term, track: member.track },
      group: {
        groupId: team.id,
        name: team.teamName,
        study_kind: isMentoring ? 'MENMEN' : 'GENERAL',
        // 일반 스터디에는 부문이 없어 회원의 부문을 쓴다.
        track: (team.track || member.track) as Track,
        plannedSessions: planned,
        confirmedRoundCount: stored?.confirmed_round_count ?? sessions.size,
        presentCount: stored?.present_count ?? presentCount,
        absentCount: stored?.absent_count ?? absentCount,
        attendanceRate: stored?.attendance_rate ?? (presentCount / planned) * 100,
        studyResult,
        points,
        failPenalty,
        chinbaPresentCount: stored ? stored.chinba_present_count : chinbaPresentCount,
        chinbaPoints: stored ? stored.chinba_points : chinbaPoints,
        isLeader,
        leaderBonus,
        // ERD에는 멘토 표시가 없다. 멘멘 조에서 BASE가 아닌 구성원을 멘토로 본다.
        isMentor: isMentoring && member.season_role !== 'BASE',
        rounds,
        totalScore:
          (points ?? 0) +
          failPenalty +
          ((stored ? stored.chinba_points : chinbaPoints) ?? 0) +
          leaderBonus,
      },
    };
  });
}

/**
 * 반기(와 기간)의 회원별 스터디 점수. 점수 현황 API와 출결 점수 집계·점수표 API가 같이 쓴다(점수가 화면마다 달라지지 않게).
 * period를 빼면 방학·학기 스터디를 모두 세고 반기 감점을 적용한다.
 */
export function studyScoreSummary(
  db: Database,
  semester: SemesterDto,
  rule: ScoreRule,
  period?: StudyPeriod,
): StudyScoreSummaryResponse {
  const isFinal = semester.status === 'ENDED';

  const rows = new Map<number, StudyScoreRowDto>();
  const rowOf = (member: MemberInfo) => {
    const row = rows.get(member.userId) ?? {
      ...member,
      studyStatus: 'NOT_ASSIGNED' as const,
      studyGroups: [],
      noneCompletedPenalty: 0,
      studyKindSubtotals: { MENMEN: 0, GENERAL: 0 },
      totalScore: 0,
    };
    rows.set(member.userId, row);
    return row;
  };
  // 반기 명단(BASE·ADV)은 소속 스터디가 없어도 미배정으로 한 줄씩 보인다.
  queryAll<{ id: number; name: string; term: number; track: Track }>(
    db,
    `SELECT u.id, u.name, u.term, u.track
       FROM member_enrollment e JOIN member u ON u.id = e.member_id
      WHERE e.activity_season_id = ? AND e.season_role IN ('BASE', 'ADV')
        AND e.deleted_at IS NULL AND u.deleted_at IS NULL`,
    [semester.cohort],
  ).forEach((user) =>
    rowOf({ userId: user.id, name: user.name, term: user.term, track: user.track }),
  );
  const studiesByUser = new Map<
    number,
    { periodType: 'VACATION' | 'SEMESTER'; result: StudyResult }[]
  >();
  listTeams(db, { semesterCohort: semester.cohort, group: 'STUDY', period }).forEach((team) =>
    groupScores(db, team, rule, isFinal).forEach(({ member, group }) => {
      const row = rowOf(member);
      row.studyStatus = 'ASSIGNED';
      row.studyGroups.push(group);
      studiesByUser.set(member.userId, [
        ...(studiesByUser.get(member.userId) ?? []),
        { periodType: team.period === '방학' ? 'VACATION' : 'SEMESTER', result: group.studyResult },
      ]);
    }),
  );

  return {
    semester,
    period: period ?? '방학',
    isFinal,
    rows: [...rows.values()]
      .map((row) => {
        const noneCompletedPenalty =
          period === undefined && lacksVacationStudy(studiesByUser.get(row.userId) ?? [])
            ? studyRuleValue(rule, 'studyNoneCompletedPenalty')
            : 0;
        return {
          ...row,
          noneCompletedPenalty,
          studyKindSubtotals: {
            MENMEN: kindTotal(row.studyGroups, 'MENMEN'),
            GENERAL: kindTotal(row.studyGroups, 'GENERAL'),
          },
          totalScore:
            row.studyGroups.reduce((sum, group) => sum + group.totalScore, 0) +
            noneCompletedPenalty,
        };
      })
      .sort((a, b) => a.term - b.term || a.name.localeCompare(b.name, 'ko')),
  };
}

const kindTotal = (groups: readonly StudyScoreGroupDto[], kind: StudyScoreGroupDto['study_kind']) =>
  groups
    .filter((group) => group.study_kind === kind)
    .reduce((sum, group) => sum + group.totalScore, 0);

export const studyScoreRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/attendance/study-scores',
    summary: '스터디 점수 현황(semester·period로 거른다). 회원별 스터디 판정·친바·팀장 가점과 합계',
    handler: ({ db, query }): StudyScoreSummaryResponse => {
      const semester = resolveSemester(db, query.get('semester'));
      const period = oneOf(query.get('period') ?? undefined, STUDY_PERIODS, 'period') ?? '방학';
      const rule = getActiveRule(listScoreRules(db));
      if (!rule) {
        throw new ApiError(
          409,
          'SCORE_RULE_NOT_FOUND',
          `${semester.semester} 반기에 적용할 점수 규칙이 없습니다.`,
        );
      }
      return studyScoreSummary(db, semester, rule, period);
    },
  },
];
