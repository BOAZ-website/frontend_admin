import type { OverviewStatus } from '@/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScoreRow } from '@/entities/attendance/model/seasonScoreDto';

import type { TrackScoreValues } from './scoreColumns';

/**
 * 병행 부문 줄의 지각, 조퇴, 결석, 세션 출석 점수. 병행 부문 출결 칸의 횟수에 점수 응답의 항목별 배점을 곱한다.
 * 점수에 들어가지 않는 칸(휴강 주차)은 호출하는 쪽이 null로 넘긴다.
 * shortcut: 점수 API(ATT-72)가 부문별 감점을 주지 않아 화면에서 나눈다. 무단지각이 묶음 감점으로 환산되면 어느 부문 몫인지 알 수 없어 무단지각 감점을 모두 본래 부문 줄에 남긴다. API가 부문별 값을 주면 그 값으로 바꾼다.
 */
export function parallelDeductions(
  row: SeasonScoreRow,
  statuses: readonly (OverviewStatus | null)[],
): Record<keyof TrackScoreValues, number> {
  const session = row.scores.find((score) => score.kind === 'SESSION')?.details ?? [];
  const isBundled = session.some((detail) => detail.rule_key === 'UNEXCUSED_LATE_BUNDLE');
  const deduction = (...ruleKeys: string[]) =>
    ruleKeys.reduce(
      (sum, ruleKey) =>
        sum +
        statuses.filter((status) => status === ruleKey).length *
          (session.find((detail) => detail.rule_key === ruleKey)?.points ?? 0),
      0,
    );
  const late = deduction('LATE', ...(isBundled ? [] : ['UNEXCUSED_LATE']));
  const earlyLeave = deduction('EARLY_LEAVE');
  const absent = deduction('EXCUSED_ABSENCE', 'APPROVED_ABSENCE', 'UNEXCUSED_ABSENCE');
  // 병행 점수는 넣지 않는다. 세션 출석 점수는 출결로 생긴 점수만이다(ATT-72).
  return { late, earlyLeave, absent, attendance: late + earlyLeave + absent };
}

/** 반기 전체 점수(unit=SEASON)의 병행 가점, 감점(ATT-72 PARALLEL_ABSENCE, PARALLEL_QUIT, PARALLEL_COMPLETE). 없으면 0. */
export function parallelPointsOf(row: SeasonScoreRow | undefined): number {
  return (row?.scores.find((score) => score.kind === 'SESSION')?.details ?? [])
    .filter((detail) => detail.rule_key.startsWith('PARALLEL_'))
    .reduce((sum, detail) => sum + detail.subtotal, 0);
}
