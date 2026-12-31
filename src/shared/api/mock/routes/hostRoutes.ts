/**
 * 그룹 계정 관리(HOST 계정) API. 표는 ADMIN-13, 발급은 ATT-81이다.
 *   · 계정은 회원에 묶인다. 계정이 있는 회원은 팀장으로 지정되는 순간 그 팀 권한이 생기므로 "권한 추가" 단계가 없다.
 *   · 계정이 없는 팀장에게만 HOST 계정을 발급한다. 운영진이 팀장이면 운영진 계정을 그대로 쓴다.
 *   · 계정 삭제 API는 없다. 팀장 변경·팀 삭제·반기 전환 때 서버가 정리한다(hostCleanup.ts).
 *   · 비밀번호 초기화는 운영진 계정과 같은 PATCH /api/v1/admin/accounts/:accountId/password를 쓴다.
 */
import type { Database } from 'sql.js';

import { insertAdmin, hasAdminAccount } from '@/entities/admin-account/api/adminAccountRepository';
import { GROUP_LEADER_TEAM } from '@/entities/admin-account/model/teams';
import { listGroupLeaderAccounts } from '@/entities/host-account/api/hostRepository';
import type { HostIssueResponse } from '@/entities/host-account/model/dto';
import { queryAll } from '@/shared/db/createDatabase';

import { groupStates } from '../groupState';
import { ApiError, type MockRoute } from '../router';
import { readBody, requiredNewPassword, requiredPositiveInt } from '../validate';
import { requireAny, requiredUsername } from './adminAccountRoutes';
import { requireUnusedLoginUsername } from './authRoutes';

const conflict = (code: string, message: string) => new ApiError(409, code, message);

/** 진행 중인 그룹(ADV 팀·스터디) id. 그룹 계정 관리 표가 이 그룹만 보인다. */
function inProgressTeamIds(db: Database): Set<string> {
  return new Set(
    [...groupStates(db).entries()]
      .filter(([, state]) => state === 'IN_PROGRESS')
      .map(([teamId]) => teamId),
  );
}

function groupTypeOf(query: URLSearchParams): 'ADV_TEAM' | 'STUDY' {
  const value = query.get('group_type');
  if (!value) throw new ApiError(400, 'MISSING_PARAMETER', 'group_type 값이 필요합니다.');
  if (value !== 'ADV_TEAM' && value !== 'STUDY') {
    throw new ApiError(400, 'INVALID_PARAMETER_TYPE', 'group_type 값이 올바르지 않습니다.');
  }
  return value;
}

interface IssueTarget extends Record<string, unknown> {
  season_status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  /** 현재 팀장의 반기 등록. 팀장이 없으면 null. */
  enrollment_id: number | null;
  member_id: number | null;
  name: string;
  name_suffix: string | null;
  member_status: string;
  deleted_at: string | null;
}

/** 발급 대상 그룹의 현재 팀장(ATT-81). */
function issueTargetOf(db: Database, groupId: string): IssueTarget {
  const target = queryAll<IssueTarget>(
    db,
    `SELECT s.status AS season_status, e.id AS enrollment_id, m.id AS member_id, m.name, m.name_suffix,
            m.status AS member_status, m.deleted_at
       FROM all_groups t
       JOIN activity_season s ON s.id = t.semester_cohort
       LEFT JOIN member_enrollment e
         ON e.member_id = t.leader_id AND e.activity_season_id = s.id AND e.deleted_at IS NULL
       LEFT JOIN member m ON m.id = e.member_id
      WHERE t.id = ? AND t.group_type IN ('ADV', 'STUDY')`,
    [groupId],
  )[0];
  if (!target) throw new ApiError(404, 'GROUP_NOT_FOUND', '그룹을 찾을 수 없습니다.');
  if (target.season_status === 'ARCHIVED') throw conflict('SEASON_ARCHIVED', '종료된 반기입니다.');
  if (target.season_status === 'DRAFT') {
    throw conflict('SEASON_NOT_ACTIVE', '진행 중인 반기에서만 계정을 발급할 수 있습니다.');
  }
  return target;
}

export const hostRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/admin/host-accounts/groups',
    summary: 'ADMIN-13 그룹 계정 관리 표(group_type 필수). 진행 중인 그룹의 현재 팀장과 그 계정',
    handler: ({ db, query }) => {
      requireAny(db, 'HOST_ACCOUNT_READ');
      const groupType = groupTypeOf(query);
      return { status: 200, data: listGroupLeaderAccounts(db, groupType, inProgressTeamIds(db)) };
    },
  },
  {
    method: 'POST',
    pattern: '/api/v1/admin/attendance/groups/:groupId/leader/account',
    summary: 'ATT-81 그룹의 현재 팀장에게 HOST 계정 발급 { enrollment_id, username, password }',
    audit: {
      action: 'HOST_ACCOUNT_CREATE',
      targetType: 'HOST',
      targets: (_request, result) => {
        const adminId = (result as { data?: HostIssueResponse } | undefined)?.data?.admin_id;
        return adminId === undefined ? [] : [String(adminId)];
      },
      // 어느 팀 출결을 맡는 계정인지 남긴다.
      detail: ({ db, params }) => {
        const row = queryAll<{ team_name: string; group_type: string }>(
          db,
          'SELECT team_name, group_type FROM all_groups WHERE id = ?',
          [params.groupId],
        )[0];
        return row ? { teamName: row.team_name, group: row.group_type } : {};
      },
    },
    handler: ({ db, params, body }): { status: number; data: HostIssueResponse } => {
      const actor = requireAny(db, 'HOST_ACCOUNT_WRITE');
      const input = readBody(body);
      const enrollmentId = requiredPositiveInt(input, 'enrollment_id');
      const username = requiredUsername(input);
      const password = requiredNewPassword(input, 'password');
      const target = issueTargetOf(db, params.groupId);
      if (target.enrollment_id !== enrollmentId) {
        throw conflict('LEADER_CHANGED', '그룹장이 바뀌었습니다. 새로고침 후 다시 시도해 주세요.');
      }
      requireUnusedLoginUsername(db, username);
      if (target.member_id === null || target.deleted_at !== null) {
        throw new ApiError(404, 'MEMBER_NOT_FOUND', '회원을 찾을 수 없습니다.');
      }
      if (target.member_status === 'WITHDRAWN') {
        throw conflict('MEMBER_WITHDRAWN', '탈퇴한 동아리원에게는 계정을 발급할 수 없습니다.');
      }
      if (target.member_status === 'EXPELLED') {
        throw conflict('MEMBER_EXPELLED', '제명된 회원입니다.');
      }
      if (hasAdminAccount(db, target.member_id)) {
        throw conflict('DUPLICATE_MEMBER_ACCOUNT', '이 팀장은 이미 계정이 있습니다.');
      }
      // 맡은 그룹은 저장하지 않는다. 이 회원이 팀장인 현재 반기 그룹의 권한이 바로 생긴다.
      const adminId = insertAdmin(db, {
        member_id: target.member_id,
        username,
        password,
        role: 'HOST',
        team_name: GROUP_LEADER_TEAM,
        created_by: actor.id,
      });
      return {
        status: 201,
        data: {
          admin_id: adminId,
          username,
          role: 'HOST',
          team_name: GROUP_LEADER_TEAM,
          member_id: target.member_id,
          // shortcut: ADV 팀 id는 아직 teams.id(글자)다. ADV 팀을 activity_group으로 옮기면 숫자만 남긴다.
          group_id: /^\d+$/.test(params.groupId) ? Number(params.groupId) : params.groupId,
          leader: {
            enrollment_id: enrollmentId,
            member_id: target.member_id,
            name: target.name,
            name_suffix: target.name_suffix,
            host_account_status: 'HAS_ACCOUNT',
            username,
          },
        },
      };
    },
  },
];
