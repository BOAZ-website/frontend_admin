import type { components } from '@/shared/api/schema';

type LeaderAccountSchema = components['schemas']['GroupLeaderAccountResponse'];

/**
 * 그룹 계정 관리 표의 한 행(ADMIN-13). 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 * 계정이 없는 팀장은 admin_id·username·role이 모두 null이다.
 */
export interface GroupLeaderAccountResponse extends Required<
  Pick<
    LeaderAccountSchema,
    'group_name' | 'group_type' | 'member_id' | 'name' | 'display_name' | 'term' | 'track'
  >
> {
  /** 스터디는 activity_group.id(숫자). 임시 API의 ADV 팀은 아직 teams.id(글자)다. */
  group_id: number | string;
  study_kind: NonNullable<LeaderAccountSchema['study_kind']> | null;
  admin_id: number | null;
  username: string | null;
  role: NonNullable<LeaderAccountSchema['role']> | null;
}

/** HOST 계정 발급(ATT-81) 요청. */
export interface HostIssueRequest {
  /** 발급 대상 팀장의 반기 등록 id. */
  enrollment_id: number;
  username: string;
  /** 운영지원팀이 정한 초기 비밀번호. 응답에는 담기지 않는다. */
  password: string;
}

/** HOST 계정 발급(ATT-81) 응답. */
export interface HostIssueResponse {
  admin_id: number;
  username: string;
  role: 'HOST';
  team_name: string;
  member_id: number;
  group_id: number | string;
  leader: {
    enrollment_id: number;
    member_id: number;
    name: string;
    name_suffix: string | null;
    host_account_status: 'HAS_ACCOUNT';
    username: string;
  };
}
