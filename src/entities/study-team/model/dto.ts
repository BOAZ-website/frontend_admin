/** 팀의 주차 출결 API(옛 경로)가 쓰는 타입. 그룹의 조회와 구성은 그룹 API(groupDto.ts, ATT-24~32)를 쓴다. */
import type { SessionDto } from '@/entities/attendance/model/dto';

export type TeamGroup = 'STUDY' | 'ADV' | 'BASE';
export type StudyPeriod = '방학' | '학기';
export type StudyKind = 'GENERAL' | 'MENTORING';

/** 옛 경로로 주차 출결을 저장하는 구분. 스터디는 스터디 출결 API를 쓴다. */
export type TeamApiGroup = Exclude<TeamGroup, 'STUDY'>;

/** 구분별 주차 출결 경로의 앞부분. */
export const TEAM_API_PATHS: Readonly<Record<TeamApiGroup, string>> = {
  ADV: '/api/v1/adv-teams',
  BASE: '/api/v1/base-tracks',
};

export interface MemberDto {
  /** 그룹 소속 id(group_membership.id). 출결 기록은 이 값으로 사람을 가리킨다. */
  id: string;
  userId: number;
  name: string;
  term: number;
  track: string;
  /** 그 반기 등록의 병행 부문(member_enrollment.parallel_track). null이면 병행하지 않는다. */
  parallelTrack: string | null;
}

/** ADV 팀 한 곳의 팀원과 주차별 출결. */
export interface TeamAttendanceDto {
  /** 그룹 id(activity_group.id) */
  teamId: string;
  members: MemberDto[];
  sessions: SessionDto[];
}
