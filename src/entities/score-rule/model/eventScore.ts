/**
 * 행사 출결 점수 계산. 행사 점수 API(GET /api/v1/attendance/event-scores)가 이 함수로 계산하고, 화면은 결과를 보여 준다.
 * 배점은 모두 점수 규칙(DB)의 값을 쓴다. 행사 출결 방식마다 계산이 다르다.
 *
 *   · 일반 행사형: 정규 활동과 같은 감점(attendanceScore.ts). ADV 회원의 불참(사유결석·무단결석)은 감점하지 않는다
 *   · 신입 특칙형: 지각·조퇴와 인정결석은 신입 특칙 감점, 결석은 점수 없이 제명 대상
 *   · 컨퍼런스 1차·2차형: 참석한 차수마다 가점. 그 행사의 가장 최근 기수(신입)는 가점 대신 1차·2차를 각각 신입 특칙형으로 센다
 *
 * 운영지원팀 확인 전인 규칙(2026-12-24 기준)은 지금 값으로 계산하고 화면에 "확인 필요"로 알린다:
 * ADV 회원의 지각·조퇴·무단지각 감점, 컨퍼런스 지각·조퇴 가점, ADV 이수 조건에 홈커밍데이를 세는지.
 */
import type { AttendStatus } from '@/entities/event/model/types';

import { regularAttendanceSummary } from './attendanceScore';
import { scoreOf } from './ruleSections';
import type { ScoreRule } from './types';

export type EventActivity = 'BASE' | 'ADV';

/** ADV 이수 조건에 세는 일반 행사. 이 가운데 하나 이상 참석해야 한다. */
export const ADV_COMPLETION_SESSIONS: readonly string[] = ['MT', '해커톤', '컨퍼톡'];

const ATTENDED: readonly AttendStatus[] = ['present', 'late', 'earlyLeave', 'unexcusedLate'];
const MISSED: readonly AttendStatus[] = ['absent', 'unexcusedAbsent'];

/** 참석으로 세는 출결인지(지각·조퇴·무단지각 포함). */
export const isAttended = (status: AttendStatus | null | undefined): boolean =>
  status != null && ATTENDED.includes(status);

export interface GeneralEventSummary {
  lateCount: number;
  earlyLeaveCount: number;
  /** 사유결석 횟수(무단결석은 따로 센다). */
  absentCount: number;
  unexcusedLateCount: number;
  unexcusedAbsentCount: number;
  /** 감점 합계. 무단지각 환산을 포함한다. */
  deduction: number;
}

/** 일반 행사형 한 사람의 횟수와 감점. statuses는 행사별 출결이고 기록이 없는 행사는 null이다. */
export function generalEventSummary(
  rule: ScoreRule,
  statuses: readonly (AttendStatus | null)[],
  activity: EventActivity,
): GeneralEventSummary {
  const count = (target: AttendStatus) => statuses.filter((status) => status === target).length;
  const scored =
    activity === 'ADV'
      ? statuses.filter((status) => status === null || !MISSED.includes(status))
      : statuses;
  return {
    lateCount: count('late'),
    earlyLeaveCount: count('earlyLeave'),
    absentCount: count('absent'),
    unexcusedLateCount: count('unexcusedLate'),
    unexcusedAbsentCount: count('unexcusedAbsent'),
    deduction: regularAttendanceSummary(rule, scored).totalDeduction,
  };
}

/** 신입 특칙형 행사 하나의 감점. 결석(사유·무단)은 점수 대신 제명 대상이라 null이다. */
export function newcomerEventPoints(rule: ScoreRule, status: AttendStatus): number | null {
  switch (status) {
    case 'late':
    case 'earlyLeave':
    case 'unexcusedLate':
      return scoreOf(rule, 'newcomerLatePenalty');
    case 'excusedAbsent':
      return scoreOf(rule, 'newcomerExcusedAbsentPenalty');
    case 'absent':
    case 'unexcusedAbsent':
      return null;
    default:
      return 0;
  }
}

/** 컨퍼런스 한 차수의 가점. 참석만 가점이고 지각·조퇴·불참은 0점이다. */
export function conferenceBonus(
  rule: ScoreRule,
  status: AttendStatus | undefined,
  round: 'first' | 'second',
): number {
  if (status !== 'present') return 0;
  return scoreOf(rule, round === 'first' ? 'conferenceFirstBonus' : 'conferenceSecondBonus');
}
