import type { ClubMember } from './types';

/** 탈동 처리를 막는 사유 하나. code는 임시 API의 409 오류 코드다. */
export interface WithdrawBlock {
  code: 'MEMBER_IS_OPERATOR' | 'MEMBER_HAS_HOST_ACCOUNT' | 'MEMBER_IS_TEAM_LEADER';
  /** 왜 안 되는지와 먼저 할 일. */
  message: string;
}

/**
 * 탈동 처리를 막는 사유 목록(없으면 빈 배열). 화면(버튼을 눌렀을 때 안내)과 임시 API(409)가 같은 규칙을 쓴다.
 * 로그인 계정이 있는 사람(운영진, HOST 계정이 붙는 현재 반기 팀장)은 먼저 해지해야 탈동할 수 있다. 지난 반기 팀장은 막지 않는다.
 */
export function withdrawBlocksOf(
  member: Pick<ClubMember, 'operatorTeam' | 'hostUsernames' | 'leaderTeams'>,
): WithdrawBlock[] {
  const blocks: WithdrawBlock[] = [];
  if (member.operatorTeam) {
    blocks.push({
      code: 'MEMBER_IS_OPERATOR',
      message: `운영진(${member.operatorTeam})입니다. 정보 수정에서 운영진을 '없음'으로 바꿔 운영진 계정을 먼저 해지해 주세요.`,
    });
  }
  // HOST 계정은 팀장에게 붙는다. 출결 화면에서 팀장을 바꾸거나 해제하면 맡은 그룹이 없어진 HOST 계정은
  // 서버가 정리하므로 팀장이면 팀장 사유 하나로 알린다. HOST 계정만 있는 경우(다음 반기 팀장 등)도 같은 방법을 안내한다.
  if (member.leaderTeams) {
    const account = member.hostUsernames ? `(HOST 계정 ${member.hostUsernames})` : '';
    const revoke = member.hostUsernames ? ' 팀장을 바꾸면 HOST 계정도 회수됩니다.' : '';
    blocks.push({
      code: 'MEMBER_IS_TEAM_LEADER',
      message: `현재 반기 ${member.leaderTeams}의 팀장${account}입니다. 출결 화면에서 팀장을 먼저 바꿔 주세요.${revoke}`,
    });
  } else if (member.hostUsernames) {
    blocks.push({
      code: 'MEMBER_HAS_HOST_ACCOUNT',
      message: `HOST 계정(${member.hostUsernames})이 있습니다. 출결 화면에서 이 회원이 맡은 팀의 팀장을 바꾸거나 팀을 지우면 계정이 정리됩니다.`,
    });
  }
  return blocks;
}

/** 막는 사유를 한 번에 보여 줄 안내문. statusLabel은 바꾸려던 상태 이름(탈동·제명). 사유가 없으면 null. */
export function withdrawBlockMessageOf(
  name: string,
  blocks: readonly WithdrawBlock[],
  statusLabel = '탈동',
): string | null {
  if (blocks.length === 0) return null;
  const lines = blocks.map((block) => `- ${block.message}`);
  return [`${name}님은 아래 이유로 ${statusLabel} 처리할 수 없습니다.`, ...lines].join('\n');
}
