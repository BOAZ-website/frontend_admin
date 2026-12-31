import type { Database } from 'sql.js';

import {
  parallelRuleKey,
  type ParallelQuitType,
  type ParallelRuleKey,
} from '@/entities/score-rule/model/parallelScore';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { countedBaseWeeks, loadBaseSessions } from './baseRecords';

/**
 * 그 반기에 회원에게 적용할 병행 가점, 감점 항목(ATT-72). 병행 회원이 아니면 null.
 * 점수 API(ATT-72), BASE 출결 관리 점수 API, 재병행 금지(ATT-19, ATT-21)가 같이 쓴다.
 * shortcut: 병행 점수는 BASE 출결로만 계산한다. ADV 병행 점수와 휴동을 계산하게 되면 여기에 더한다.
 */
export function parallelRuleKeyOf(
  db: Database,
  seasonId: number,
  memberId: number,
  isFinal: boolean,
  today: string = todayKst(),
): ParallelRuleKey | null {
  const [enrollment] = queryAll<{
    parallel_track: string | null;
    parallel_quit_on: string | null;
    parallel_quit_type: ParallelQuitType | null;
  }>(
    db,
    `SELECT parallel_track, parallel_quit_on, parallel_quit_type FROM member_enrollment
      WHERE activity_season_id = ? AND member_id = ? AND deleted_at IS NULL AND season_role = 'BASE'`,
    [seasonId, memberId],
  );
  if (!enrollment?.parallel_track) return null;
  const absences = countedBaseWeeks(
    loadBaseSessions(db, seasonId),
    enrollment.parallel_track,
    memberId,
    enrollment.parallel_quit_on,
    today,
  )
    .filter((week) => week.isClosed)
    .map(({ status }) => status === 'absent' || status === 'unexcusedAbsent');
  return parallelRuleKey(absences, enrollment.parallel_quit_type, isFinal);
}
