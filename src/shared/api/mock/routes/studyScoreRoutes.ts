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
import {
  isStudyAttended,
  STUDY_CHINBA_POINTS,
  STUDY_MIN_SESSIONS,
  studyResultOf,
  studyResultPoints,
  studyRuleValue,
} from '@/entities/score-rule/model/studyScore';
import type { ScoreRule } from '@/entities/score-rule/model/types';
import type { Track } from '@/entities/track/model/track';
import { queryAll } from '@/shared/db/createDatabase';

import type { SemesterDto } from '@/entities/cohort/model/dto';
import type { StudyPeriod } from '@/entities/study-team/model/dto';

import { listTeams, loadSessions, resolveSemester, STUDY_PERIODS, type TeamDto } from '../queries';
import { ApiError, type MockRoute } from '../router';
import { oneOf } from '../validate';
import { listScoreRules } from './scoreRuleRoutes';

interface GroupMemberRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  name: string;
  term: number;
  track: Track;
  is_mentor: number;
}

interface MemberInfo {
  userId: string;
  name: string;
  term: number;
  track: Track;
}

export function groupScores(
  db: Database,
  team: TeamDto,
  rule: ScoreRule,
  isFinal: boolean,
): { member: MemberInfo; group: StudyScoreGroupDto }[] {
  const planned =
    queryAll<{ planned_sessions: number | null }>(
      db,
      'SELECT planned_sessions FROM teams WHERE id = ?',
      [team.id],
    )[0]?.planned_sessions ?? STUDY_MIN_SESSIONS[team.period];
  // shortcut: 임시 DB는 회차를 주차 출석부로 기록하므로 진행한 주차를 순서대로 1회차부터 센다. 회차 API(#176)가 생기면 study_round로 바꾼다.
  const sessions = loadSessions(db, team.id)
    .filter((session) => session.weekStatus !== 'UPCOMING')
    .slice(0, planned);
  const isMentoring = team.kind === 'MENTORING';
  const members = queryAll<GroupMemberRow>(
    db,
    `SELECT tm.id, tm.user_id, u.name, COALESCE(m.term, u.term) AS term,
            COALESCE(m.track, u.track) AS track, tm.is_mentor
       FROM team_members tm
       JOIN users u ON u.id = tm.user_id
       LEFT JOIN members m ON m.id = tm.member_id
      WHERE tm.team_id = ?
      ORDER BY tm.sort_order, tm.id`,
    [team.id],
  );

  return members.map((member) => {
    const statusOf = (index: number, subType: '' | '멘멘' | '친바') =>
      sessions[index]?.records.find(
        (record) => record.memberId === member.id && record.subType === subType,
      )?.status ?? null;
    const rounds = Array.from({ length: planned }, (_, index) =>
      index < sessions.length ? (statusOf(index, isMentoring ? '멘멘' : '') ?? 'unmarked') : null,
    );
    const presentCount = rounds.filter(isStudyAttended).length;
    const absentCount = isFinal
      ? Math.max(0, planned - presentCount)
      : sessions.length - presentCount;
    const chinbaPresentCount = isMentoring
      ? sessions.filter((_, index) => statusOf(index, '친바') === 'present').length
      : null;
    const chinbaPoints =
      chinbaPresentCount === null ? null : chinbaPresentCount * STUDY_CHINBA_POINTS;
    const studyResult = studyResultOf(presentCount, planned, sessions.length, isFinal);
    const points = studyResultPoints(rule, studyResult);
    const isLeader = team.leaderId === member.user_id;
    const leaderBonus = isLeader ? studyRuleValue(rule, 'studyLeaderBonus') : 0;

    return {
      member: { userId: member.user_id, name: member.name, term: member.term, track: member.track },
      group: {
        groupId: team.id,
        name: team.teamName,
        studyKind: team.kind,
        track: team.track as Track,
        plannedSessions: planned,
        confirmedRoundCount: sessions.length,
        presentCount,
        absentCount,
        attendanceRate: (presentCount / planned) * 100,
        studyResult,
        points,
        chinbaPresentCount,
        chinbaPoints,
        isLeader,
        leaderBonus,
        isMentor: member.is_mentor === 1,
        rounds,
        totalScore: (points ?? 0) + (chinbaPoints ?? 0) + leaderBonus,
      },
    };
  });
}

/**
 * 반기(와 기간)의 회원별 스터디 점수. 점수 현황 API와 출결 점수 집계·점수표 API가 같이 쓴다(점수가 화면마다 달라지지 않게).
 * period를 빼면 방학·학기 스터디를 모두 센다.
 */
export function studyScoreSummary(
  db: Database,
  semester: SemesterDto,
  rule: ScoreRule,
  period?: StudyPeriod,
): StudyScoreSummaryResponse {
  const isFinal = semester.status === 'ENDED';

  const rows = new Map<string, StudyScoreRowDto>();
  const rowOf = (member: MemberInfo) => {
    const row = rows.get(member.userId) ?? {
      ...member,
      studyStatus: 'NOT_ASSIGNED' as const,
      studyGroups: [],
      noneCompletedPenalty: 0,
      totalScore: 0,
    };
    rows.set(member.userId, row);
    return row;
  };
  // 반기 명단(BASE·ADV)은 소속 스터디가 없어도 미배정으로 한 줄씩 보인다.
  queryAll<{ id: string; name: string; term: number; track: Track }>(
    db,
    `SELECT u.id, u.name, u.term, u.track
       FROM member_enrollment e JOIN users u ON u.id = e.member_id
      WHERE e.activity_season_id = ? AND e.season_role IN ('BASE', 'ADV')
        AND e.deleted_at IS NULL AND u.deleted_at IS NULL`,
    [semester.cohort],
  ).forEach((user) =>
    rowOf({ userId: user.id, name: user.name, term: user.term, track: user.track }),
  );
  listTeams(db, { semesterCohort: semester.cohort, group: 'STUDY', period }).forEach((team) =>
    groupScores(db, team, rule, isFinal).forEach(({ member, group }) => {
      const row = rowOf(member);
      row.studyStatus = 'ASSIGNED';
      row.studyGroups.push(group);
    }),
  );

  return {
    semester,
    period: period ?? '방학',
    isFinal,
    rows: [...rows.values()]
      .map((row) => {
        const hasCompleted = row.studyGroups.some(
          (group) => group.studyResult === 'PERFECT' || group.studyResult === 'COMPLETE',
        );
        const noneCompletedPenalty =
          isFinal && row.studyStatus === 'ASSIGNED' && !hasCompleted
            ? studyRuleValue(rule, 'studyNoneCompletedPenalty')
            : 0;
        return {
          ...row,
          noneCompletedPenalty,
          totalScore:
            row.studyGroups.reduce((sum, group) => sum + group.totalScore, 0) +
            noneCompletedPenalty,
        };
      })
      .sort((a, b) => a.term - b.term || a.name.localeCompare(b.name, 'ko')),
  };
}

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
