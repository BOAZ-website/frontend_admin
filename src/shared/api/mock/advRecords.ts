import type { Database } from 'sql.js';

import type { SessionDto } from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import type { PeriodTypeValue } from '@/entities/cohort/model/seasonDto';
import { TRACKS, type Track } from '@/entities/track/model/track';
import { queryAll } from '@/shared/db/createDatabase';
import { todayKst } from '@/shared/lib/clock';

import { advScheduleOf, isAdvWeekMissing, loadAdvSheets } from './advAttendance';
import { isAfterParallelQuit, STATUS_OF } from './baseRecords';
import { listTeams, type TeamDto } from './queries';
import { seasonRowOrThrow } from './seasonQueries';

/** 출결 관리 점수와 팀 비대면 횟수(ATT-72)가 읽는 ADV 팀의 한 주차. */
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
  const { teamWeekOf } = loadAdvSheets(db, team.seasonId, schedule);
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

/** 점수(ATT-72)와 출결 종합(ATT-79)이 세는 회원의 ADV 한 주차. 병행 회원은 부문마다 하나씩이다. */
interface AdvMemberWeek {
  /** 공통 주차 번호 */
  weekNo: number;
  periodType: PeriodTypeValue;
  isParallel: boolean;
  status: AttendanceStatus;
  /** 마감이 지나도록 팀장이 내지 않아 무단결석으로 세는 주차인지 */
  isMissing: boolean;
}

/**
 * 반기의 ADV 출결을 회원(등록)별로 읽는 함수를 준다. 기록도 미제출도 없는 주차는 빼고, 포기일부터의 병행 부문도 뺀다.
 * 부문 입력 주차는 팀 소속과 관계없이 부문 출석부에서, 팀장 입력 주차는 소속 팀의 출석부에서 읽는다.
 */
export function loadAdvMemberWeeks(
  db: Database,
  seasonId: number,
  today: string = todayKst(),
): (enrollment: {
  enrollment_id: number;
  track: string;
  parallel_track: string | null;
  parallel_quit_on: string | null;
}) => AdvMemberWeek[] {
  const schedule = advScheduleOf(db, seasonRowOrThrow(db, seasonId));
  const { trackWeekOf, teamWeekOf } = loadAdvSheets(db, seasonId, schedule);
  const weeks = schedule.weeks.filter((week) => week.week_no >= schedule.firstWeekNo);
  const teams = listTeams(db, { semesterCohort: seasonId, group: 'ADV' });
  const memberships = queryAll<{ group_id: number; enrollment_id: number }>(
    db,
    'SELECT group_id, enrollment_id FROM group_membership',
  );

  return ({ enrollment_id, track, parallel_track, parallel_quit_on }) => {
    const ownTeams = teams.filter((team) =>
      memberships.some(
        (row) => row.group_id === Number(team.id) && row.enrollment_id === enrollment_id,
      ),
    );
    return weeks.flatMap((week) => {
      const toWeek = (
        isParallel: boolean,
        status: keyof typeof STATUS_OF | undefined,
        isMissing = false,
      ): AdvMemberWeek[] =>
        (!status && !isMissing) ||
        (isParallel && isAfterParallelQuit(week.end_date, parallel_quit_on))
          ? []
          : [
              {
                weekNo: week.week_no,
                periodType: week.period_type,
                isParallel,
                status: status ? STATUS_OF[status] : 'unexcusedAbsent',
                isMissing: !status,
              },
            ];
      if (schedule.isLeaderEntry(week))
        return ownTeams.flatMap((team) => {
          const { records, submission } = teamWeekOf(Number(team.id), week.id);
          return toWeek(
            team.track === parallel_track,
            records.get(enrollment_id)?.status,
            isAdvWeekMissing(schedule, week, submission, team.createdAt, today),
          );
        });
      const statusIn = (item: Track) =>
        trackWeekOf(item, week.id).records.get(enrollment_id)?.status;
      // 본래 부문의 기록을 먼저 고른다. 부문을 옮긴 회원만 옮기기 전 부문의 기록을 센다.
      const ownTracks = TRACKS.filter((item) => item !== parallel_track && statusIn(item));
      const ownTrack = ownTracks.find((item) => item === track) ?? ownTracks[0];
      const parallelTrack = TRACKS.find((item) => item === parallel_track);
      return [
        ...toWeek(false, ownTrack && statusIn(ownTrack)),
        ...toWeek(true, parallelTrack && statusIn(parallelTrack)),
      ];
    });
  };
}
