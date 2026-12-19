/**
 * 운영진 팀(자리) 규칙. 팀 이름 상수와 화면 순서·묶음 규칙을 이 파일 한 곳에 둔다.
 * 기본 권한 세트 규칙(permissions.ts), 임시 API, 동아리원 명단·권한 관리 화면이 모두 여기서 가져다 쓴다.
 * 고를 수 있는 팀 목록(ADMIN_TEAM_NAMES, 백엔드 enum)은 서버가 권한 카탈로그로 준다.
 */

/** 대표진. 팀장을 두지 않는다. */
export const PRESIDENT_TEAM = '대표진';

/** 차기대표진. 팀장을 두지 않는다. 권한 세트(서류 평가 범위)가 대표진과 다르다. */
export const NEXT_PRESIDENT_TEAM = '차기대표진';

/** 서비스운영팀. 서비스운영팀장(MASTER)이 있는 팀이고, 이 팀의 TEAM 계정은 콘텐츠 관리자로 들어간다. */
export const SERVICE_OPERATIONS_TEAM = '서비스운영팀';

/** 운영지원팀. 출결 운영 권한을 받는 팀이다. */
export const OPERATIONS_SUPPORT_TEAM = '운영지원팀';

/** 그룹 리더(HOST) 계정의 소속. 운영진 팀이 아니라 계정 만들기·팀 변경에 보낼 수 없다. */
export const GROUP_LEADER_TEAM = '그룹리더';

/**
 * 운영진 팀 순서. 백엔드 Admin.TeamName enum 선언 순서이고, 계정 목록(ADMIN-01) 정렬과 팀 목록(ADMIN-08)이 이 순서다.
 * 여기에 없는 팀은 뒤에 가나다순으로 둔다.
 */
const TEAM_ORDER: readonly string[] = [
  PRESIDENT_TEAM,
  NEXT_PRESIDENT_TEAM,
  '디자인팀',
  '자료연구팀',
  OPERATIONS_SUPPORT_TEAM,
  '기획팀',
  '대외협력팀',
  SERVICE_OPERATIONS_TEAM,
];

/** 팀장을 두지 않는 팀. */
export const TEAMS_WITHOUT_LEAD: readonly string[] = [PRESIDENT_TEAM, NEXT_PRESIDENT_TEAM];

const teamRankOf = (teamName: string): number => {
  const index = TEAM_ORDER.indexOf(teamName);
  return index === -1 ? TEAM_ORDER.length : index;
};

/** 팀 이름 순서(백엔드 enum 순서 → 그 밖의 팀은 가나다순). Array.prototype.sort에 넘긴다. */
export const compareTeamNames = (a: string, b: string): number =>
  teamRankOf(a) - teamRankOf(b) || a.localeCompare(b, 'ko');
