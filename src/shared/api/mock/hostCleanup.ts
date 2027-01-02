/**
 * 맡은 그룹이 없어진 HOST 계정을 지우는 임시 API 공용 함수(설계문서 2026-11-06판 3.3·3.4·4.3).
 * 팀장 변경·팀장 해제·팀 삭제·반기 전환이 같은 규칙을 쓴다. 호출한 요청의 트랜잭션 안에서 실행되므로,
 * 중간에 실패하면 계정 정리도 함께 취소된다.
 *  · 운영진 계정은 지우지 않는다. 리더 권한은 그룹장에서 빠지면 함께 빠진다.
 *  · 시작 전이거나 진행 중인 그룹을 하나라도 맡은 HOST 계정은 남긴다(다음 반기 팀장으로 미리 지정된 사람 포함).
 *  · 그 밖의 HOST 계정은 지운다.
 * 맡은 그룹은 그룹의 현재 그룹장(admin_group_leader)으로 판단한다. 다음 반기 그룹도 들어 있다.
 */
import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';

import { groupStates } from './groupState';

/**
 * 맡은 그룹이 없는 HOST 계정을 지우고, 지운 계정 id를 돌려준다.
 * userIds를 주면 그 회원의 계정만 본다(팀장 변경·해제·팀 삭제의 예전 팀장). 주지 않으면 모든 HOST 계정을 본다(반기 전환).
 */
export function cleanupHostAccounts(db: Database, userIds?: readonly (number | null)[]): number[] {
  const targets = userIds?.filter((id): id is number => id !== null);
  if (targets?.length === 0) return [];

  const states = groupStates(db);
  const leadingUserIds = new Set(
    queryAll<{ group_id: number; member_id: number }>(
      db,
      `SELECT l.current_group_id AS group_id, e.member_id
         FROM admin_group_leader l JOIN member_enrollment e ON e.id = l.enrollment_id
        WHERE l.revoked_at IS NULL`,
    )
      .filter(({ group_id }) => states.has(group_id) && states.get(group_id) !== 'ENDED')
      .map(({ member_id }) => member_id),
  );
  const hosts = queryAll<{ id: number; member_id: number }>(
    db,
    "SELECT id, member_id FROM admin WHERE role = 'HOST'",
  ).filter((host) => !targets || targets.includes(host.member_id));

  const deleted = hosts
    .filter((host) => !leadingUserIds.has(host.member_id))
    .map((host) => host.id);
  deleted.forEach((id) => execute(db, 'DELETE FROM admin WHERE id = ?', [id]));
  return deleted;
}
