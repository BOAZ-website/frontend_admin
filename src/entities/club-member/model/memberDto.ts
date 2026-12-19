/** 백엔드 회원 API(MEM-01) 응답 모양. 필드 이름은 명세 그대로 snake_case다. */
import type { MemberStatusValue } from '@/entities/cohort/model/seasonDto';
import type { Track } from '@/entities/track/model/track';

/** MEM-01 동아리원 목록의 한 줄. member_id는 임시 DB의 users.id(문자열)다. */
export interface MemberListItem {
  member_id: string;
  version: number;
  name: string;
  name_suffix: string | null;
  display_name: string;
  term: number;
  track: Track;
  status: MemberStatusValue;
  parallel_track: Track | null;
  phone: string | null;
  email: string | null;
  birth_date: string | null;
  university: string | null;
  major: string | null;
  team_name: string | null;
  is_leader: boolean | null;
}

/** MEM-06 탈동 목록의 한 줄. MEM-01 한 줄에서 운영진 필드(team_name, is_leader)를 뺀 것이다. */
export type WithdrawnMemberItem = Omit<MemberListItem, 'team_name' | 'is_leader'>;

/** MEM-06 탈동 목록 한 쪽(아카이빙 목록과 같은 쪽 나눔 필드). */
export interface WithdrawnMemberPage {
  current_page: number;
  total_pages: number;
  size: number;
  current_size: number;
  total_size: number;
  has_previous: boolean;
  has_next: boolean;
  members: WithdrawnMemberItem[];
}

/** MEM-05 운영진 계정 생성용 회원 선택지 한 줄. admin_id는 그 회원의 HOST 계정 id(없으면 null)다. */
export interface MemberOptionItem {
  member_id: string;
  name: string;
  display_name: string;
  term: number;
  track: Track;
  admin_id: string | null;
}
