/**
 * 스터디 활동점수 판정(백엔드 ATT-72). 점수 현황·팀별 점수·점수표 API가 모두 이 판정을 쓴다(studyScoreRoutes.ts).
 *
 * 스터디마다(ATT-72, BE 회의 2026-11-26·12-19 결정). 분모는 항상 계획 회차이고, 진행하지 않은 회차는 결석이다:
 *   - 계획 회차를 모두 출석 → 개근 가점(studyPerfectBonus, 기본 +3)
 *   - 계획 회차의 70%(올림) 이상 출석 → 이수 가점(studyPassBonus, 기본 +1)
 *   - 그 밖 → 미이수 감점(studyFailPenalty, 기본 -5)
 * 방학 스터디에 하나도 참여하지 않았으면 → 감점 한 번(studyNoneCompletedPenalty, 기본 -5). 학기는 감점 없음.
 *   반기 진행 중에는 예상값, 반기가 끝나면 확정값이다(BE 회의 2026-12-19 가-5).
 * 본인 이수와 상관없이, 팀장을 맡은 유효한 스터디마다 → 가점(studyLeaderBonus, 기본 +1)
 *
 * 스터디 안에서 지각·조퇴로 처리해도 활동점수상으로는 출석으로 본다.
 */
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { PLANNED_SESSIONS_MIN } from '@/entities/study-team/model/groupDto';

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

/** 판정 전·개근·이수·미이수(ATT-72 `study_result`). */
export type StudyResult = 'NOT_EVALUATED' | 'PERFECT' | 'COMPLETE' | 'FAIL';

/** 친바 출석 1건의 가점(ATT-72 `STUDY_CHINBA_PRESENT`). 임시 DB 점수 규칙에는 아직 칸이 없다. */
export const STUDY_CHINBA_POINTS = 0.5;

/** 기간 최소 회차. 계획 회차의 하한(PLANNED_SESSIONS_MIN)이고, 계획 회차가 없을 때 계획 회차로 쓴다. 키만 임시 DB의 기간 이름이다. */
export const STUDY_MIN_SESSIONS = {
  방학: PLANNED_SESSIONS_MIN.VACATION,
  학기: PLANNED_SESSIONS_MIN.SEMESTER,
} as const;

/** 이수에 필요한 출석 회차 = 계획 회차의 70% 올림. 정수로 계산해 10회의 70%가 7회가 되게 한다. */
export function studyRequiredPresent(plannedSessions: number): number {
  return Math.ceil((plannedSessions * 7) / 10);
}

export interface StudyResultInput {
  presentCount: number;
  plannedSessions: number;
  /** 판정 전 여부에 쓰는 회차 수(인정 회차 + 제출 누락 회차). */
  roundCount: number;
  /** 스터디 운영 기간이 끝났는지. 끝나면 출석 0회여도 판정한다. */
  isFinal: boolean;
}

/** 스터디 하나의 판정. 진행 중이고 인정 회차가 없으면 판정 전이다. */
export function studyResultOf({
  presentCount,
  plannedSessions,
  roundCount,
  isFinal,
}: StudyResultInput): StudyResult {
  if (!isFinal && roundCount === 0) return 'NOT_EVALUATED';
  if (presentCount >= plannedSessions) return 'PERFECT';
  if (presentCount >= studyRequiredPresent(plannedSessions)) return 'COMPLETE';
  return 'FAIL';
}

/** 팀장 가점. 본인 이수와 상관없이 팀장을 맡은 스터디마다 준다(12-19 가-7). */
export function studyLeaderPoints(rule: Pick<ScoreRule, StudyScoreKey>, isLeader: boolean): number {
  return isLeader ? studyRuleValue(rule, 'studyLeaderBonus') : 0;
}

/**
 * 방학 스터디 미참여 감점 대상인지(12-19 가-4·가-5). 방학 스터디가 하나도 없으면 대상이다(미배정 포함, BASE·ADV).
 * 휴동 회원은 아직 구분하지 못한다(#266 확인 필요).
 */
export function lacksVacationStudy(
  studies: readonly { periodType: 'VACATION' | 'SEMESTER' }[],
): boolean {
  return !studies.some((study) => study.periodType === 'VACATION');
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
