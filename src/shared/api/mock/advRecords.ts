import type { Database } from 'sql.js';

import type { SessionDto } from '@/entities/attendance/model/dto';
import { queryAll } from '@/shared/db/createDatabase';

import { advScheduleOf, loadAdvTeamWeeks } from './advAttendance';
import { STATUS_OF } from './baseRecords';
import { semesterWeeks, type TeamDto } from './queries';
import { seasonRowOrThrow } from './seasonQueries';

/** 점수(ATT-72)와 출결 종합(ATT-79)이 읽는 ADV 팀의 한 주차. */
type AdvSession = Pick<SessionDto, 'weekNum' | 'period' | 'weekStatus' | 'submitted' | 'records'>;

/**
 * ADV 팀의 주차별 확정 기록. weekNum은 휴강을 뺀 ADV 활동 주차 번호이고, 기록이 없는 주차도 비어 있는 채로 준다.
 * 주차 표(1~16주차)를 넘는 주차는 기록이나 제출이 있을 때만 준다. 팀장이 낸 주차(승인 대기 포함)는 submitted다.
 */
export function loadAdvSessions(db: Database, team: TeamDto): AdvSession[] {
  const groupId = Number(team.id);
  const { weeks, activityNoOf } = advScheduleOf(db, seasonRowOrThrow(db, team.seasonId));
  const teamWeekOf = loadAdvTeamWeeks(db, team.seasonId);
  const tableWeeks = new Map(semesterWeeks(db, team.seasonId).map((week) => [week.weekNum, week]));
  const memberIdOf = new Map(
    queryAll<{ enrollment_id: number; id: string }>(
      db,
      'SELECT enrollment_id, CAST(id AS TEXT) AS id FROM group_membership WHERE group_id = ?',
      [groupId],
    ).map((row) => [row.enrollment_id, row.id]),
  );
  return weeks.flatMap((week): AdvSession[] => {
    const weekNum = activityNoOf(week);
    if (weekNum === null) return [];
    const { records, submission } = teamWeekOf(groupId, week.id);
    const tableWeek = tableWeeks.get(weekNum);
    if (!tableWeek && records.size === 0 && !submission) return [];
    const status = tableWeek?.status ?? 'UPCOMING';
    return [
      {
        weekNum,
        period: tableWeek?.period ?? (week.period_type === 'VACATION' ? '방학' : '학기'),
        // 기록이 있으면 이미 진행한 주차다. 주차 표의 상태는 날짜가 지나도 바뀌지 않는다.
        weekStatus: status === 'UPCOMING' && records.size > 0 ? 'OPEN' : status,
        submitted: submission !== undefined,
        records: [...records].flatMap(([enrollmentId, record]) => {
          const memberId = memberIdOf.get(enrollmentId);
          return memberId === undefined
            ? []
            : [{ memberId, subType: '' as const, status: STATUS_OF[record.status], memo: null }];
        }),
      },
    ];
  });
}
