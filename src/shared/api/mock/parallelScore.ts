import type { Database } from 'sql.js';

import {
  parallelRuleKey,
  type ParallelQuitType,
  type ParallelRuleKey,
} from '@/entities/score-rule/model/parallelScore';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { listMembers, listTeams, loadSessions } from './queries';

/**
 * 그 반기에 회원에게 적용할 병행 가점, 감점 항목(ATT-72). 병행 회원이 아니면 null.
 * 점수 API(ATT-72), BASE 출결 관리 점수 API, 재병행 금지(ATT-19, ATT-21)가 같이 쓴다.
 * shortcut: 병행 점수는 BASE 팀 출결로만 계산한다. ADV 병행 점수와 휴동을 계산하게 되면 여기에 더한다.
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
  const weeks = queryAll<{ week_no: number; is_void: number; end_date: string }>(
    db,
    'SELECT week_no, is_void, end_date FROM season_week WHERE activity_season_id = ?',
    [seasonId],
  );
  const team = listTeams(db, { semesterCohort: seasonId }).find(
    (item) => item.group === 'BASE' && item.track === enrollment.parallel_track,
  );
  const teamMember = team && listMembers(db, team.id).find((item) => item.userId === memberId);
  const absences = (team ? loadSessions(db, team.id) : [])
    .sort((a, b) => a.weekNum - b.weekNum)
    .flatMap((session) => {
      const week = weeks.find(({ week_no }) => week_no === session.weekNum);
      if (
        week?.is_void ||
        isAfterParallelQuit(week?.end_date, enrollment.parallel_quit_on) ||
        (week ? week.end_date >= today : session.weekStatus !== 'CLOSED')
      ) {
        return [];
      }
      const status = session.records.find((record) => record.memberId === teamMember?.id)?.status;
      return [status === 'absent' || status === 'unexcusedAbsent'];
    });
  return parallelRuleKey(absences, enrollment.parallel_quit_type, isFinal);
}

/**
 * 포기일부터는 병행 부문 출결을 세지 않는다(ATT-72).
 * shortcut: 세션에 날짜가 없어 주차로 가른다. 포기일이 든 주차부터 뺀다. 세션 날짜가 생기면 날짜로 비교한다.
 */
export const isAfterParallelQuit = (
  weekEndDate: string | undefined,
  quitOn: string | null,
): boolean => quitOn !== null && weekEndDate !== undefined && weekEndDate >= quitOn;
