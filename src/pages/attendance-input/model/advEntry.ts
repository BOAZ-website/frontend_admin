/** ADV 팀장 입력 화면의 계산: 주차 버튼, 출결 대상, 처음 보일 출결. */
import type { AdvLeaderStatus, AdvLeaderWeek } from '@/entities/attendance/api/advLeaderApi';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { defaultWeekNum, type WeekInfo } from '@/entities/attendance/model/week';
import type { SeasonWeek } from '@/entities/cohort/model/season';

/** 출결 상태의 글자와 색. */
export const ADV_STATUS: Record<AdvLeaderStatus, { label: string; tone: AttendanceStatus }> = {
  PRESENT: { label: '출석', tone: 'present' },
  LATE: { label: '지각', tone: 'late' },
  EARLY_LEAVE: { label: '조퇴', tone: 'earlyLeave' },
  EXCUSED_ABSENCE: { label: '사유결석', tone: 'absent' },
  REMOTE: { label: '비대면', tone: 'remote' },
  UNEXCUSED_LATE: { label: '무단지각', tone: 'unexcusedLate' },
  UNEXCUSED_ABSENCE: { label: '무단결석', tone: 'unexcusedAbsent' },
};

/** 팀장이 고르는 상태. 서버는 더 받지만 나머지는 운영지원팀이 출결 관리에서 정한다(2027-01-02). */
export const ADV_ENTRY_STATUSES: readonly AdvLeaderStatus[] = [
  'PRESENT',
  'EXCUSED_ABSENCE',
  'REMOTE',
];

export interface AdvEntryWeek extends WeekInfo {
  weekId: number;
  /** 팀장 입력 시작 주차 전이라 고를 수 없는 주차. */
  isBlocked: boolean;
}

/** 반기 주차(ATT-08)를 주차 버튼으로. 팀장 입력 시작 주차가 없으면 모두 막는다. */
export function advEntryWeeksOf(
  weeks: readonly Pick<
    SeasonWeek,
    | 'weekId'
    | 'weekNo'
    | 'periodType'
    | 'isVoid'
    | 'isCurrent'
    | 'isClosed'
    | 'isAdvLeaderEntryStart'
  >[],
): AdvEntryWeek[] {
  const firstWeekNo = weeks.find((week) => week.isAdvLeaderEntryStart)?.weekNo ?? Infinity;
  return weeks.map((week) => ({
    id: `w${week.weekNo}`,
    weekId: week.weekId,
    weekNum: week.weekNo,
    period: week.periodType === 'VACATION' ? '방학' : '학기',
    label: `${week.weekNo}주차`,
    status: week.isClosed ? 'CLOSED' : week.isCurrent ? 'OPEN' : 'UPCOMING',
    isVoid: week.isVoid,
    isBlocked: week.weekNo < firstWeekNo,
  }));
}

/** 처음 여는 주차: 고를 수 있는 주차 중 진행 중, 마지막 종료, 첫 주차 순. 모두 막혔으면 막힌 주차 중에서 고른다. */
export function defaultAdvEntryWeek(weeks: readonly AdvEntryWeek[]): AdvEntryWeek | null {
  const selectable = weeks.filter((week) => !week.isBlocked);
  const pool = selectable.length > 0 ? selectable : weeks;
  return pool.find((week) => week.weekNum === defaultWeekNum(pool)) ?? null;
}

type Member = AdvLeaderWeek['members'][number];

/** 그 주차에 출결을 내는 팀원인지. 휴동, 병행 포기일이 든 주차부터, 팀 배정일이 든 주차 전은 뺀다. */
export const isAdvEntryTarget = (
  member: Pick<Member, 'is_on_leave' | 'parallel_quit_on' | 'assigned_on'>,
  weekEnd: string,
): boolean =>
  !member.is_on_leave &&
  (member.parallel_quit_on === null || weekEnd < member.parallel_quit_on) &&
  (member.assigned_on === null || weekEnd >= member.assigned_on);

/** 등록 id → 처음 보일 출결. 낼 수 있는 주차는 출석에서 시작하고, 낸 값은 목록에 없는 상태라도 그대로 둔다. */
export function initialAdvStatuses(
  week: Pick<AdvLeaderWeek, 'members' | 'can_submit' | 'week'>,
): Partial<Record<number, AdvLeaderStatus>> {
  return Object.fromEntries(
    week.members.flatMap((member) => {
      const status =
        member.item?.status ??
        (week.can_submit && isAdvEntryTarget(member, week.week.end_date) ? 'PRESENT' : null);
      return status ? [[member.enrollment_id, status] as const] : [];
    }),
  );
}
