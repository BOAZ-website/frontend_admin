/**
 * 스터디 활동점수 판정(백엔드 ATT-72). 점수 현황·팀별 점수·점수표 API가 모두 이 판정을 쓴다(studyScoreRoutes.ts).
 *
 * 스터디마다 출석률 = 출석 회차 ÷ 계획 회차:
 *   - 100% → 개근 가점(studyPerfectBonus, 기본 +3)
 *   - 70% 이상 → 이수 가점(studyPassBonus, 기본 +1)
 *   - 70% 미만 → 미이수 감점(studyFailPenalty, 기본 -5)
 * 반기가 끝났는데 이수한 스터디가 하나도 없으면 → 감점(studyNoneCompletedPenalty, 기본 -5)
 * 이수와 상관없이, 팀장을 맡은 스터디마다 → 가점(studyLeaderBonus, 기본 +1)
 *
 * 스터디 안에서 지각·조퇴로 처리해도 활동점수상으로는 출석으로 본다.
 */
import type { AttendanceStatus } from '@/entities/attendance/model/types';

import type { ScoreRule } from './types';

const ATTENDED_STATUSES: readonly AttendanceStatus[] = [
  'present',
  'late',
  'unexcusedLate',
  'earlyLeave',
  'remote',
];

export const STUDY_SCORE_DEFAULTS = {
  studyPerfectBonus: 3,
  studyPassBonus: 1,
  studyPassMaxAbsences: 2,
  studyFailPenalty: -5,
  studyNoneCompletedPenalty: -5,
  studyLeaderBonus: 1,
} as const;

type StudyScoreKey = keyof typeof STUDY_SCORE_DEFAULTS;

export function studyRuleValue(rule: Pick<ScoreRule, StudyScoreKey>, key: StudyScoreKey): number {
  return rule[key] ?? STUDY_SCORE_DEFAULTS[key];
}

// ───────── 스터디 점수 현황(백엔드 ATT-72 study_groups[] 기준) ─────────

/** 판정 전·개근·이수·미이수. 백엔드 `study_result`와 같은 값이다. */
export type StudyResult = 'NOT_EVALUATED' | 'PERFECT' | 'COMPLETE' | 'FAIL';

/** 친바 출석 1건의 가점(ATT-72 `STUDY_CHINBA_PRESENT`). 임시 DB 점수 규칙에는 아직 칸이 없다. */
export const STUDY_CHINBA_POINTS = 0.5;

/** 계획 회차가 없을 때 쓰는 기간 최소 회차(방학 7회, 학기 10회). */
export const STUDY_MIN_SESSIONS = { 방학: 7, 학기: 10 } as const;

/**
 * 출석 회차 수와 계획 회차로 판정한다. 100%면 개근, 70% 이상이면 이수, 그 밖은 미이수다.
 * 정수로 비교해 정확히 70%(10회 중 7회)를 이수로 본다. 진행 중이고 인정 회차가 없으면 판정 전이다.
 */
export function studyResultOf(
  presentCount: number,
  plannedSessions: number,
  confirmedRoundCount: number,
  isFinal: boolean,
): StudyResult {
  if (!isFinal && confirmedRoundCount === 0) return 'NOT_EVALUATED';
  if (presentCount >= plannedSessions) return 'PERFECT';
  if (presentCount * 100 >= plannedSessions * 70) return 'COMPLETE';
  return 'FAIL';
}

/**
 * 스터디 운영 기간이 끝났는지(ATT-72 비즈니스 규칙). 끝나면 출석 0회여도 70%·100% 판정을 한다.
 * 방학 스터디는 학기 스터디 시작일(`semester_study_start_on`) 00:00, 학기 스터디는 기간 끝 날짜 다음 날 00:00에 끝난다.
 * 날짜는 모두 Asia/Seoul의 YYYY-MM-DD 글자다.
 */
export function isStudyPeriodEnded(
  periodType: 'VACATION' | 'SEMESTER',
  semesterStudyStartOn: string | null,
  periodEndDate: string,
  today: string,
): boolean {
  return periodType === 'VACATION' && semesterStudyStartOn !== null
    ? today >= semesterStudyStartOn
    : today > periodEndDate;
}

/** 판정 점수(개근·이수 가점 또는 미이수 감점). 판정 전이면 null(미부여)이다. 개근은 이수 점수를 더하지 않는다. */
export function studyResultPoints(
  rule: Pick<ScoreRule, StudyScoreKey>,
  result: StudyResult,
): number | null {
  if (result === 'PERFECT') return studyRuleValue(rule, 'studyPerfectBonus');
  if (result === 'COMPLETE') return studyRuleValue(rule, 'studyPassBonus');
  if (result === 'FAIL') return studyRuleValue(rule, 'studyFailPenalty');
  return null;
}

/** 출석으로 세는 상태인지. 지각·조퇴·비대면도 스터디에서는 출석이다. */
export function isStudyAttended(status: AttendanceStatus | null | undefined): boolean {
  return status != null && ATTENDED_STATUSES.includes(status);
}
