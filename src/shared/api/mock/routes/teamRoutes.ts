/**
 * ADV, BASE 팀 API. 두 구분은 같은 팀 구조를 쓰므로 조회·수정·팀원 관리는 한 번에 정의하고,
 * 생성은 BASE 트랙에만 있다. ADV 팀의 생성·삭제와 스터디는 그룹 API(groupRoutes.ts, ATT-24~32)를 쓴다.
 *
 *   /api/v1/adv-teams    ADV 팀
 *   /api/v1/base-tracks  BASE 트랙(반기마다 분석·시각화·엔지니어링)
 *
 * 조회는 반기(?semester=26-2, 생략하면 현재 반기)로 거른다. ADV 팀의 기수는 회원 기수라서
 * 반기로 조회하면 그 반기의 ADV 기수 팀이 나오고, ?term=26처럼 기수로도 조회할 수 있다.
 */
import type { Database } from 'sql.js';

import { baseTeamId, createBaseAttendanceRecords } from '@/entities/study-team/model/db';
import type { TeamApiGroup } from '@/entities/study-team/model/dto';
import { loadTeamState } from '@/entities/study-team/api/teamRepository';
import { execute, queryAll } from '@/shared/db/createDatabase';

import {
  findTeam,
  listMembers,
  listTeams,
  loadSessions,
  currentSemester,
  resolveSemester,
  STUDY_KINDS,
  STUDY_PERIODS,
  summarizeSession,
  TEAM_PATHS,
  type TeamGroup,
} from '../queries';
import { entryTeamFilter } from '../groupEntry';
import { cleanupHostAccounts } from '../hostCleanup';
import { ApiError, type MockRequest, type MockRoute } from '../router';
import {
  addMembersToTeam,
  assertTrack,
  assertUniqueTeamName,
  resolveUsers,
  saveTeamWithAttendance,
} from '../teamWrites';
import {
  oneOf,
  optionalNumber,
  optionalString,
  parsePositiveInt,
  readBody,
  requiredString,
  positiveIntArray,
  weekDatesOf,
} from '../validate';

const GROUP_LABELS: Record<TeamGroup, string> = {
  STUDY: '스터디',
  ADV: 'ADV 팀',
  BASE: 'BASE 트랙',
};

/** 팀 상세 응답: 팀 정보 + 팀원 + 주차별 출결. */
function teamDetail(db: Database, teamId: string, group: TeamApiGroup, weekNum?: number) {
  return {
    team: findTeam(db, teamId, group),
    members: listMembers(db, teamId),
    sessions: loadSessions(db, teamId, weekNum),
  };
}

function weekNumsOf(body: Readonly<Record<string, unknown>>): number[] | undefined {
  const value = body.weekNums;
  if (value === undefined || value === null) return undefined;
  if (
    !Array.isArray(value) ||
    value.some((item) => !Number.isInteger(item) || item < 1 || item > 16)
  ) {
    throw new ApiError(
      400,
      'INVALID_INPUT_VALUE',
      'weekNums 값은 1~16 주차 번호 배열이어야 합니다.',
    );
  }
  return [...new Set(value as number[])].sort((a, b) => a - b);
}

// ───────────────────────────── BASE 트랙 생성 ─────────────────────────────

/**
 * 미래 반기에는 팀·출결을 미리 만들지 않는다. 다음 반기는 '새 반기 시작'으로 현재 반기가 된 뒤에
 * 명단을 불러와 만든다.
 */
function assertNotFutureSemester(db: Database, cohort: number): void {
  if (cohort > currentSemester(db).cohort) {
    throw new ApiError(
      409,
      'FUTURE_SEMESTER',
      '아직 시작하지 않은 반기에는 만들 수 없습니다. 새 반기를 시작한 뒤 만들어 주세요.',
    );
  }
}

function createBaseTrack({ db, body }: MockRequest) {
  const input = readBody(body);
  const track = requiredString(input, 'track');
  const label = optionalString(input, 'semester');
  // 반기를 생략하면 현재 반기에 만든다. 미래 반기는 여기서 만들지 않는다(새 반기 시작 때만 생긴다).
  const { cohort } = resolveSemester(db, label);
  assertNotFutureSemester(db, cohort);
  const memberIds = positiveIntArray(input, 'memberIds', { required: true });
  assertTrack(db, track);

  const state = loadTeamState(db);
  const result = createBaseAttendanceRecords(
    {
      cohort,
      track,
      members: resolveUsers(db, memberIds, cohort),
      weekNums: weekNumsOf(input),
    },
    state.baseTeams,
    state.members,
    state.attendance,
  );
  if (result.addedMembers.length === 0) {
    throw new ApiError(409, 'ALREADY_REGISTERED', '선택한 회원은 이미 모두 등록되어 있습니다.');
  }
  saveTeamWithAttendance(db, {
    group: 'BASE',
    team: result.team,
    members: result.addedMembers,
    attendance: result.attendance,
    semesterCohort: cohort,
    weekDates: weekDatesOf(input),
  });
  return { ...teamDetail(db, baseTeamId(cohort, track), 'BASE'), isNewTeam: result.isNewTeam };
}

const createBaseTrackRoute: MockRoute = {
  method: 'POST',
  pattern: TEAM_PATHS.BASE,
  summary:
    'BASE 트랙 출결 생성(반기 생략 시 다음 반기, 트랙이 없으면 만들고 회원을 트랙원으로 추가)',
  handler: createBaseTrack,
};

// ───────────────────────────── 공통 조회·수정 ─────────────────────────────

function teamListRoute(group: TeamApiGroup): MockRoute {
  return {
    method: 'GET',
    pattern: TEAM_PATHS[group],
    summary: `${GROUP_LABELS[group]} 목록 + 팀원 + 주차별 제출·출결 현황(semester[all이면 전체 반기]·term·period·kind·track으로 거른다. include=sessions면 주차별 출결 기록까지. scope=entry면 출결 입력 탭에서 요청자가 볼 수 있는 그룹만)`,
    handler: ({ db, query }) => {
      const isAllSemesters = query.get('semester') === 'all';
      const semester = resolveSemester(db, isAllSemesters ? null : query.get('semester'));
      const term = parsePositiveInt(query.get('term'), 'term');
      const includeSessions = query.get('include') === 'sessions';
      const periodParam = query.get('period');
      const period =
        periodParam === 'all'
          ? undefined
          : oneOf(periodParam ?? undefined, STUDY_PERIODS, 'period');
      const teams = listTeams(db, {
        group,
        ...(term !== undefined
          ? { cohort: term }
          : isAllSemesters
            ? {}
            : { semesterCohort: semester.cohort }),
        period,
        kind: oneOf(query.get('kind') ?? undefined, STUDY_KINDS, 'kind'),
        track: query.get('track') ?? undefined,
      });
      // scope=entry: 출결 입력 탭(리더 전용)의 그룹 목록. 요청자가 볼 수 있는 그룹만 돌려준다(설계 5.5).
      const isEntryScope = query.get('scope') === 'entry' && group === 'ADV';
      const visibleTeams = isEntryScope ? teams.filter(entryTeamFilter(db)) : teams;
      return {
        semester,
        teams: visibleTeams.map((team) => {
          const sessions = loadSessions(db, team.id);
          return {
            ...team,
            members: listMembers(db, team.id),
            weeks: sessions.map(summarizeSession),
            ...(includeSessions ? { sessions } : {}),
          };
        }),
      };
    },
  };
}

/** 팀을 바꿨으면 version을 올린다. 그룹 API의 삭제(ATT-28)가 이 값으로 동시 수정을 막는다. */
function bumpTeamVersion(db: Database, teamId: string): void {
  execute(db, 'UPDATE teams SET version = version + 1 WHERE id = ?', [teamId]);
}

function teamRoutesFor(group: TeamApiGroup): MockRoute[] {
  const base = TEAM_PATHS[group];
  const label = GROUP_LABELS[group];

  return [
    teamListRoute(group),
    {
      method: 'GET',
      pattern: `${base}/:teamId`,
      summary: `${label} 상세: 팀원과 주차별 출결 상태·사진·PDF·제출 여부(weekNum으로 한 주차만)`,
      handler: ({ db, params, query }) =>
        teamDetail(db, params.teamId, group, parsePositiveInt(query.get('weekNum'), 'weekNum')),
    },
    {
      method: 'PATCH',
      pattern: `${base}/:teamId`,
      summary: `${label} 정보 수정(팀명·스터디명·팀장·일정·설명). leaderId를 null로 보내면 팀장 해제`,
      handler: ({ db, params, body }) => {
        const team = findTeam(db, params.teamId, group);
        const input = readBody(body);
        const teamName = optionalString(input, 'teamName');
        const studyName = optionalString(input, 'studyName');
        if (teamName !== undefined) {
          if (!teamName) throw new ApiError(400, 'INVALID_INPUT_VALUE', '팀 이름을 입력해 주세요.');
          assertUniqueTeamName(
            db,
            resolveSemester(db, team.semester).cohort,
            team.track,
            teamName,
            team.id,
          );
        }
        if ('leaderId' in input) {
          const leaderId = optionalNumber(input, 'leaderId') ?? null;
          const isMember = listMembers(db, team.id).some((member) => member.userId === leaderId);
          if (leaderId && !isMember) {
            throw new ApiError(400, 'LEADER_NOT_MEMBER', '팀장은 팀원 중에서 골라야 합니다.');
          }
          const previousLeaderId = team.leaderId ?? null;
          const isLeaderChange =
            group !== 'BASE' && previousLeaderId !== null && leaderId !== previousLeaderId;
          // 새 팀장에게 계정이 있으면 바로 이 팀 권한이 생기고, 없으면 그룹 계정 관리에서 발급한다.
          execute(db, 'UPDATE teams SET leader_id = ? WHERE id = ?', [leaderId, team.id]);
          // 예전 팀장은 팀원으로 남고, 맡은 그룹이 더 없는 HOST 계정이면 지운다(설계 3.3).
          if (isLeaderChange) cleanupHostAccounts(db, [previousLeaderId]);
        }
        // ADV는 팀 이름(분석 1팀)과 프로젝트 이름이 따로 있고, BASE는 두 이름이 같다.
        const nextStudyName = studyName ?? (group === 'ADV' ? undefined : teamName);
        execute(
          db,
          `UPDATE teams SET team_name = COALESCE(?, team_name), study_name = COALESCE(?, study_name),
                            schedule = COALESCE(?, schedule), description = COALESCE(?, description),
                            version = version + 1
            WHERE id = ?`,
          [
            teamName ?? null,
            nextStudyName ?? null,
            optionalString(input, 'schedule') ?? null,
            optionalString(input, 'description') ?? null,
            team.id,
          ],
        );
        return findTeam(db, team.id, group);
      },
    },
    {
      method: 'POST',
      pattern: `${base}/:teamId/members`,
      summary: `${label} 팀원 추가(userId 또는 userIds). 만들어진 주차마다 미정 출결이 함께 생긴다`,
      handler: ({ db, params, body }) => {
        findTeam(db, params.teamId, group);
        const input = readBody(body);
        const single = optionalNumber(input, 'userId');
        const userIds = single ? [single] : positiveIntArray(input, 'userIds', { required: true });
        const semesterCohort = queryAll<{ semester_cohort: number }>(
          db,
          'SELECT semester_cohort FROM team_semesters WHERE team_id = ?',
          [params.teamId],
        )[0]?.semester_cohort;
        if (!semesterCohort)
          throw new ApiError(409, 'SEMESTER_NOT_FOUND', '팀의 반기를 찾을 수 없습니다.');
        const addedMemberIds = addMembersToTeam(
          db,
          params.teamId,
          resolveUsers(db, userIds, semesterCohort),
        );
        if (addedMemberIds.length === 0) {
          throw new ApiError(409, 'ALREADY_MEMBER', '이미 팀에 소속된 회원입니다.');
        }
        bumpTeamVersion(db, params.teamId);
        return { addedMemberIds, members: listMembers(db, params.teamId) };
      },
    },
    {
      method: 'DELETE',
      pattern: `${base}/:teamId/members/:memberId`,
      summary: `${label} 팀원 삭제. 그 팀원의 출결 기록도 함께 지워지고, 팀장이었다면 팀장이 해제된다(맡은 그룹이 더 없는 HOST 계정은 삭제)`,
      handler: ({ db, params }) => {
        const team = findTeam(db, params.teamId, group);
        const member = listMembers(db, team.id).find((item) => item.id === params.memberId);
        if (!member) throw new ApiError(404, 'NOT_FOUND', '팀원을 찾을 수 없습니다.');
        const isLeader = team.leaderId === member.userId;
        if (isLeader) {
          execute(db, 'UPDATE teams SET leader_id = NULL WHERE id = ?', [team.id]);
        }
        execute(db, 'DELETE FROM team_members WHERE team_id = ? AND id = ?', [team.id, member.id]);
        if (isLeader) cleanupHostAccounts(db, [member.userId]);
        bumpTeamVersion(db, team.id);
        return { members: listMembers(db, team.id) };
      },
    },
  ];
}

export const teamRoutes: MockRoute[] = [
  createBaseTrackRoute,
  ...(['ADV', 'BASE'] as const).flatMap(teamRoutesFor),
];
