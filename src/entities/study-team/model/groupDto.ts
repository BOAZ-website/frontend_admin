/**
 * 출결 그룹 API(백엔드 ATT-24~32) 요청·응답 타입. 필드 이름은 백엔드 응답 그대로(snake_case) 둔다.
 */
export type GroupType = 'ADV_TEAM' | 'STUDY';
export type GroupStudyKind = 'MENMEN' | 'GENERAL';
export type PeriodType = 'VACATION' | 'SEMESTER';

/** 기간별 계획 회차 하한(ATT-26·32). */
export const PLANNED_SESSIONS_MIN: Record<PeriodType, number> = { VACATION: 7, SEMESTER: 10 };
/** 기간별 화면 입력 상한(하한의 2배, 프론트 결정 2026-12-19). 명세(ATT-26·32)는 상한 없음이라 API는 막지 않는다. */
export const PLANNED_SESSIONS_MAX: Record<PeriodType, number> = { VACATION: 14, SEMESTER: 20 };

export interface GroupLeaderDto {
  enrollment_id: number | null;
  member_id: number;
  name: string;
  name_suffix: string | null;
}

export interface GroupMemberDto {
  membership_id: number;
  enrollment_id: number | null;
  member_id: number;
  name: string;
  /** 동명이인 구분값(ATT-25). 없으면 null */
  name_suffix: string | null;
  term: number;
  season_role: string | null;
}

/** ATT-24 목록 한 줄. */
export interface GroupSummaryDto {
  group_id: number;
  name: string;
  group_type: GroupType;
  study_kind: GroupStudyKind | null;
  track: string | null;
  season_period_id: number | null;
  period_type: PeriodType | null;
  planned_sessions: number | null;
  member_count: number;
  leader: GroupLeaderDto | null;
  version: number;
  activity_first_week: { week_id: number; week_no: number };
}

/** ATT-25 상세. */
export interface GroupDetailDto extends Omit<GroupSummaryDto, 'group_id'> {
  id: number;
  season_id: number;
  /** 계획 회차를 이보다 작게 정정할 수 없다(기간 하한과 이미 쓴 회차 중 큰 값). 스터디가 아니면 null. */
  min_allowed: number | null;
  members: GroupMemberDto[];
}

/** ATT-26 스터디 생성 요청. */
export interface CreateStudyGroupRequest {
  group_type: 'STUDY';
  study_kind: GroupStudyKind;
  season_period_id: number;
  track?: string;
  name: string;
  planned_sessions: number;
  leader_enrollment_id: number;
  member_enrollment_ids: number[];
}

/** ATT-26 ADV 팀 생성 요청. */
export interface CreateAdvTeamGroupRequest {
  group_type: 'ADV_TEAM';
  track: string;
  name: string;
  leader_enrollment_id: number;
  member_enrollment_ids: number[];
}

/** 화면이 스터디 생성을 요청할 때 넘기는 값. 기간 id는 데이터 Hook이 반기 상세에서 찾아 채운다. */
export interface CreateStudyGroupInput {
  /** 화면이 보는 반기의 BASE 기수. 만들 때 반기 ID(ATT-01 `id`)로 바꾼다. */
  baseTerm: number;
  periodType: PeriodType;
  request: Omit<CreateStudyGroupRequest, 'season_period_id'>;
}

/** ATT-29·30 응답. */
export interface GroupMembershipResult {
  group_id: number;
  member_count: number;
  members: GroupMemberDto[];
  version: number;
}

/** ATT-31 응답. */
export interface GroupLeaderResult {
  leader: GroupLeaderDto | null;
  previous_leader: GroupLeaderDto | null;
  previous_leader_account_removed: boolean;
  changed: boolean;
  version: number;
}

/** ATT-32 응답. */
export interface PlannedSessionsResult {
  group_id: number;
  planned_sessions: number;
  period_type: PeriodType;
  period_min_sessions: number;
  max_used_round_no: number;
  min_allowed: number;
  version: number;
}
