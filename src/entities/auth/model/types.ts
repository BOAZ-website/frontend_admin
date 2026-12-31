/**
 * 화면의 로그인 세션. 관리자 인증·내 계정·담당 그룹 조회 결과(임시 API의 새로고침 복구는 세션 전환 응답)로 구성한다.
 * 비밀번호는 담지 않는다.
 */
export interface AuthSession {
  /** 운영진 계정이면 ADMIN, 스터디장·ADV 팀장 계정(role = HOST)이면 HOST. */
  kind: 'ADMIN' | 'HOST';
  /** 화면에 보일 이름(계정 주인 회원 이름). */
  name: string;
  username: string;
  /** admin.role. 운영진은 MASTER·SUPER·TEAM, 스터디장·ADV 팀장은 HOST. */
  role: 'MASTER' | 'SUPER' | 'TEAM' | 'HOST';
  /** 운영진의 팀(자리). HOST 계정은 null. */
  teamName: string | null;
  /** 계정 id(admin.id). */
  accountId: number;
  /** 계정 주인이 지금 팀장인 현재 반기 ADV 팀(teams.id)과 스터디(activity_group.id). HOST 진입 화면과 출결 입력 탭이 쓰므로 운영진은 비어 있을 수 있다. HOST는 withLeaderGroups가 채운다. */
  leaderTeamIds: string[];
}

/** POST /api/v1/auth/admin/login 요청. */
export interface LoginRequest {
  username: string;
  password: string;
}
