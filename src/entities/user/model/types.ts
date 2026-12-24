import type { Track } from '@/entities/track/model/track';

export type UserRole = 'TEAM' | 'HOST' | 'CONTENT_ADMIN' | 'SUPER';

type OAuthProvider = 'kakao' | 'google' | 'naver';
type MemberType = 'OUTSIDER' | 'MEMBER';
type MilitaryStatus = 'COMPLETED_OR_EXEMPT' | 'NOT_COMPLETED';

/**
 * 스터디장 선택 등에 필요한 회원 프로필. id와 이름·기수·부문·연락처는 동아리원(member)의 값이다.
 * 소셜 로그인 계정(users)의 값은 승격 원본 계정이 있는 회원만 있고 없으면 null이다.
 */
export interface UserProfile {
  id: number;
  provider?: OAuthProvider | null;
  provider_id?: string | null;
  nickname?: string | null;
  member_type?: MemberType | null;
  name: string;
  term: number;
  track: Track;
  affiliation?: string;
  email?: string;
  phone?: string;
  university?: string;
  major?: string;
  minor_double_major?: unknown;
  last_semester?: number | null;
  military_status?: MilitaryStatus | null;
  birth_date?: string;
  graduation_date?: string | null;
  grad_school_plan?: boolean | null;
  created_at?: string;
  updated_at?: string;
}
