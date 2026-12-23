import type { MyAccount } from '@/entities/admin-account/model/types';
import { invalidApiResponse } from '@/shared/api/responseData';
import type { AuthSession } from './types';

/** 서버가 /accounts/me에서 인증한 뒤, 토큰의 표시용 정보로 기존 화면 세션을 구성한다. */
export function serverSession(token: string, me: MyAccount): AuthSession {
  let stage = 'token-format';
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) throw new Error('토큰 형식 불일치');
    const payload = parts[1];
    stage = 'payload-decode';
    const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
      c.charCodeAt(0),
    );
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    stage = 'session-claims';
    const role = claims.role;
    if (
      claims.type !== 'ADMIN' ||
      claims.tokenType !== 'ACCESS' ||
      Number(claims.sub) !== me.admin_id ||
      typeof claims.username !== 'string' ||
      (role !== 'MASTER' && role !== 'SUPER' && role !== 'TEAM' && role !== 'HOST')
    ) {
      throw new Error('관리자 세션 정보 불일치');
    }
    // role은 클라이언트에서 서명을 검증하지 않은 토큰을 읽어 화면 분기에만 사용한다.
    // 요청 권한은 인증된 /accounts/me의 effective_permissions와 서버가 판정한다.
    return {
      kind: role === 'HOST' ? 'HOST' : 'ADMIN',
      name: me.display_name,
      username: claims.username,
      role,
      teamName: role === 'HOST' ? null : me.team_name,
      accountId: me.admin_id,
      leaderTeamIds: [],
    };
  } catch {
    // 토큰·클레임 원문·계정 정보 대신 실패 단계만 남긴다.
    console.error('관리자 세션 응답 해석 실패', { stage });
    throw invalidApiResponse();
  }
}
