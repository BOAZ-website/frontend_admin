import type { MyAccount } from '@/entities/admin-account/model/types';
import { invalidApiResponse } from '@/shared/api/responseData';
import type { AuthSession } from './types';

/** 서버가 /accounts/me에서 인증한 뒤, 토큰의 표시용 정보로 기존 화면 세션을 구성한다. */
export function serverSession(token: string, me: MyAccount): AuthSession {
  try {
    const payload = token.split('.')[1];
    const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
      c.charCodeAt(0),
    );
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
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
    // 권한은 토큰에서 추측하지 않는다. /accounts/me의 effective_permissions와 서버가 판정한다.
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
    throw invalidApiResponse();
  }
}
