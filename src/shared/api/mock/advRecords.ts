import type { Database } from 'sql.js';

import type { SessionDto } from '@/entities/attendance/model/dto';
import type { PeriodTypeValue } from '@/entities/cohort/model/seasonDto';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { advScheduleOf, isAdvWeekMissing, loadAdvTeamWeeks } from './advAttendance';
import { STATUS_OF } from './baseRecords';
import type { TeamDto } from './queries';
import { seasonRowOrThrow } from './seasonQueries';

/** 점수(ATT-72)와 출결 종합(ATT-79)이 읽는 ADV 팀의 한 주차. */
interface AdvSession {
  /** 공통 주차 번호. 칸 위치는 이 번호로 찾는다. */
  weekNo: number;
  /** 휴강을 뺀 ADV 활동 주차 번호. 휴강 주차는 null이다. */
  activityNo: number | null;
  periodType: PeriodTypeValue;
  startDate: string;
  endDate: string;
  /** 미제출 주차인지. 기록이 없는 출결 대상만 미제출 무단결석으로 센다. */
  isMissing: boolean;
  records: SessionDto['records'];
}

/** ADV 팀의 주차별 확정 기록. ADV 1주차부터 반기 끝까지, 기록이 없는 주차도 비어 있는 채로 준다. */
export function loadAdvSessions(
  db: Database,
  team: TeamDto,
  today: string = todayKst(),
): AdvSession[] {
  const groupId = Number(team.id);
  const schedule = advScheduleOf(db, seasonRowOrThrow(db, team.seasonId));
  const teamWeekOf = loadAdvTeamWeeks(db, team.seasonId);
  const memberIdOf = new Map(
    queryAll<{ enrollment_id: number; id: string }>(
      db,
      'SELECT enrollment_id, CAST(id AS TEXT) AS id FROM group_membership WHERE group_id = ?',
      [groupId],
    ).map((row) => [row.enrollment_id, row.id]),
  );
  return schedule.weeks
    .filter((week) => week.week_no >= schedule.firstWeekNo)
    .map((week) => {
      const { records, submission } = teamWeekOf(groupId, week.id);
      return {
        weekNo: week.week_no,
        activityNo: schedule.activityNoOf(week),
        periodType: week.period_type,
        startDate: week.start_date,
        endDate: week.end_date,
        isMissing: isAdvWeekMissing(schedule, week, submission, team.createdAt, today),
        records: [...records].flatMap(([enrollmentId, record]) => {
          const memberId = memberIdOf.get(enrollmentId);
          return memberId === undefined
            ? []
            : [{ memberId, subType: '' as const, status: STATUS_OF[record.status], memo: null }];
        }),
      };
    });
}
