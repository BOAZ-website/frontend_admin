import type { components } from '@/shared/api/schema';

import type {
  BaseSetColumn,
  BaseSetKey,
  BaseSetRule,
  LeadershipGroup,
  PermissionGroup,
  PermissionOverrides,
} from './permissions';
import {
  NEXT_PRESIDENT_TEAM,
  OPERATIONS_SUPPORT_TEAM,
  PRESIDENT_TEAM,
  SERVICE_OPERATIONS_TEAM,
} from './teams';

export const ADMIN_ROLES = ['MASTER', 'SUPER', 'TEAM'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];
/** admin 표의 역할. 스터디장·ADV 팀장의 HOST 계정도 같은 표에 role = 'HOST'로 있다. */
export type AccountRole = AdminRole | 'HOST';

/**
 * 운영진 팀(자리) 목록. 백엔드 Admin.TeamName enum과 같고(그룹리더 제외), 서버는 이 밖의 이름을 400으로 거절한다.
 * 백엔드에 팀이 더해지면 여기에도 더한다. 이름으로 정한 기본 권한 세트가 없는 팀은
 * 기타 운영진(TEAM 폴백) 권한을 받으므로 권한 표는 고치지 않는다.
 * 가나다순으로 둔다. 화면 순서는 teams.ts의 compareTeamNames(백엔드 enum 순서)를 따른다.
 * 고를 수 있는 팀 목록은 권한 카탈로그 API(GET /api/v1/admin/permissions)가 이 목록 그대로 준다.
 * 차기대표진은 팀이 아니라 대표진 안의 자리지만, 권한 세트가 달라 따로 둔다.
 */
export const ADMIN_TEAM_NAMES: readonly MyAccount['team_name'][] = [
  '기획팀',
  '대외협력팀',
  PRESIDENT_TEAM,
  '디자인팀',
  SERVICE_OPERATIONS_TEAM,
  OPERATIONS_SUPPORT_TEAM,
  '자료연구팀',
  NEXT_PRESIDENT_TEAM,
];

/**
 * 계정 응답(백엔드 ADMIN-01 목록·ADMIN-03 상세). 필드 이름은 명세 그대로(snake_case)다.
 * base_set_key·leadership·overrides·effective_permissions는 권한 화면에 쓰려고 임시 API가 더 싣는 값이다(백엔드 협의 필요).
 */
export interface AdminAccount {
  admin_id: number;
  /** 계정 주인(회원) id. 이름·기수·부문은 회원 정보에서 온다. */
  member_id: number;
  /** 로그인 아이디. 만든 뒤에는 바뀌지 않는다. */
  username: string;
  role: AccountRole;
  /** 원본 이름. 검색에 쓰고, 화면에는 display_name을 보인다. */
  name: string;
  /** 동명이인 구분값을 구분자 없이 붙인 이름(예: 김민수98). */
  display_name: string;
  /** 회원 부문. 백엔드 코드다. 예: 'ANALYSIS'. 화면 이름은 trackLabelOf로 고른다. */
  track: string;
  term: number;
  /** 운영진의 자리(대표진·서비스운영팀 등). HOST는 그룹리더. */
  team_name: string;
  /** 운영진 팀장인지. 팀마다 수를 제한하지 않고, 권한과는 관계없이 표시·점수 계산에 쓴다. */
  is_leader: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  /** (role, team_name)의 기본 권한 세트. 정해지지 않은 조합이면 null(권한 0). */
  base_set_key: BaseSetKey | null;
  /** 맡은 그룹의 종류. 출결 입력 권한(_OWN_GROUP_)이 여기서 계산된다. */
  leadership: LeadershipGroup[];
  /** 계정별 예외. true는 추가(GRANT), false는 제외(REVOKE). */
  overrides: PermissionOverrides;
  /** 기본 세트 − 제외 + 추가 + 맡은 그룹 파생. */
  effective_permissions: string[];
}

/**
 * 내 계정(GET /api/v1/admin/accounts/me, 백엔드 ADMIN-07). 상단바 표시와 메뉴·버튼 제어에 쓰는 다섯 필드뿐이다.
 * 부문·기수·아이디가 필요하면 본인 상세(ADMIN-03)를 읽는다.
 * HOST의 team_name은 그룹리더다. 화면은 effective_permissions로 버튼·메뉴를 보이거나 숨기고, 서버도 요청마다 다시 검사한다.
 * 백엔드 문서에 필수 표시가 없어, 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 */
export type MyAccount = Required<
  Pick<
    components['schemas']['AdminMeResponse'],
    'admin_id' | 'name' | 'display_name' | 'team_name' | 'effective_permissions'
  >
>;

/**
 * 권한 카탈로그(GET /api/v1/admin/permissions). 권한 목록, 기본 권한 세트 열과 규칙, 운영진 팀 목록이다.
 * 화면은 권한 체크박스·매트릭스를 하드코딩하지 않고 이 응답으로 그린다(설계 §7.3).
 */
export interface PermissionCatalog {
  groups: PermissionGroup[];
  baseSets: BaseSetColumn[];
  rules: BaseSetRule[];
  /** 계정 발급·수정에서 고를 수 있는 운영진 팀(ADMIN_TEAM_NAMES, 백엔드 enum). */
  teamNames: string[];
}

/** 이번 반기에 맡은 그룹(ADV 팀·스터디). 현재 팀장이 이 회원이면 들어간다. */
export interface LeaderGroup {
  teamId: string;
  name: string;
  groupType: 'ADV' | 'STUDY';
  /** 스터디만. MENTORING(멘멘)·GENERAL */
  studyKind: 'MENTORING' | 'GENERAL' | null;
}

/** 스터디장·ADV 팀장 로그인 계정(HOST). */
export interface HostLogin {
  id: string;
  username: string;
  active: boolean;
  lastLogin: string | null;
}

/**
 * 계정 통합 목록(GET /api/v1/admin/account-holders, 임시 API 전용 제안). 계정을 가진 사람 한 명이 한 행이다.
 * 운영진 계정(운영 권한)과 HOST 계정(맡은 그룹 출결 입력)을 회원 단위로 합친다.
 * 백엔드 설계(2026-10-16)는 두 계정을 admin 하나로 합치므로, 실서버에서는 응답 형태가 바뀔 수 있다.
 */
export interface AccountHolder {
  /** 회원 id(member.id). */
  key: number;
  userId: number | null;
  name: string;
  term: number | null;
  track: string | null;
  /** 운영진 계정. 없으면 운영 권한이 없다. */
  adminAccount: AdminAccount | null;
  hostLogins: HostLogin[];
  leaderGroups: LeaderGroup[];
}
