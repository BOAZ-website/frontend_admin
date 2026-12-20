/**
 * 스터디 활동점수 판정(백엔드 ATT-72). 점수 현황·팀별 점수·점수표 API가 모두 이 판정을 쓴다(studyScoreRoutes.ts).
 *
 * 운영지원팀 운영 기준(엑셀 "BOAZ 세션·스터디 운영 정리" 3-1·3-2)에 따라 스터디마다:
 *   - 운영 기간이 끝났는데 진행한 회차가 최소 회차(방학 7회, 학기 10회)보다 적음 → 무효(점수 0, 팀장 가점도 0)
 *   - 계획 회차를 모두 출석 → 개근 가점(studyPerfectBonus, 기본 +3)
 *   - 필요 출석 = max(최소 회차, 계획 회차 × 70% 올림) 이상 → 이수 가점(studyPassBonus, 기본 +1)
 *   - 그 밖 → 미이수 감점(studyFailPenalty, 기본 -5)
 * 반기가 끝났는데 유효한(무효가 아닌) 방학 스터디가 하나도 없으면 → 감점 한 번(studyNoneCompletedPenalty, 기본 -5). 학기는 감점 없음
 * 본인 이수와 상관없이, 팀장을 맡은 유효한 스터디마다 → 가점(studyLeaderBonus, 기본 +1)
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

/** 판정 전·개근·이수·미이수·무효. 무효(VOID)는 운영 기준을 반영하며 추가한 값이라 백엔드 `study_result`에도 같은 값이 필요하다. */
export type StudyResult = 'NOT_EVALUATED' | 'PERFECT' | 'COMPLETE' | 'FAIL' | 'VOID';

/** 친바 출석 1건의 가점(ATT-72 `STUDY_CHINBA_PRESENT`). 임시 DB 점수 규칙에는 아직 칸이 없다. */
export const STUDY_CHINBA_POINTS = 0.5;

/** 기간 최소 회차(방학 7회, 학기 10회). 무효 판정 기준이고, 계획 회차가 없을 때 계획 회차로도 쓴다. */
export const STUDY_MIN_SESSIONS = { 방학: 7, 학기: 10 } as const;

/** 기간 종류(화면용 한글 또는 API 값)의 최소 회차. */
export function studyMinSessionsOf(period: '방학' | '학기' | 'VACATION' | 'SEMESTER'): number {
  return period === '방학' || period === 'VACATION'
    ? STUDY_MIN_SESSIONS.방학
    : STUDY_MIN_SESSIONS.학기;
}

/** 이수에 필요한 출석 회차 = max(최소 회차, 계획 회차의 70% 올림). 정수로 계산해 10회의 70%가 7회가 되게 한다. */
export function studyRequiredPresent(plannedSessions: number, minSessions: number): number {
  return Math.max(minSessions, Math.ceil((plannedSessions * 7) / 10));
}

export interface StudyResultInput {
  presentCount: number;
  plannedSessions: number;
  /** 판정 전 여부에 쓰는 회차 수(인정 회차 + 제출 누락 회차). */
  roundCount: number;
  /**
   * 무효 판정에 쓰는 진행 회차 수(인정 회차만, 제출 누락 제외).
   * 가정: 운영지원팀이 정정으로 인정한 회차는 인정 회차에 들어 있다고 봄(#266 확인 필요).
   */
  heldCount: number;
  /** 스터디 운영 기간이 끝났는지. 가정: 무효는 기간이 끝난 뒤에만 정함(#266 확인 필요). */
  isFinal: boolean;
  minSessions: number;
}

/** 운영 기간이 끝났는데 진행 회차가 최소 회차보다 적으면 무효다. 스터디 단위라 그룹원 모두 같다. */
export function isStudyVoid(isFinal: boolean, heldCount: number, minSessions: number): boolean {
  return isFinal && heldCount < minSessions;
}

/** 스터디 하나의 판정. 진행 중이고 인정 회차가 없으면 판정 전이다. */
export function studyResultOf({
  presentCount,
  plannedSessions,
  roundCount,
  heldCount,
  isFinal,
  minSessions,
}: StudyResultInput): StudyResult {
  if (!isFinal && roundCount === 0) return 'NOT_EVALUATED';
  if (isStudyVoid(isFinal, heldCount, minSessions)) return 'VOID';
  if (presentCount >= plannedSessions) return 'PERFECT';
  if (presentCount >= studyRequiredPresent(plannedSessions, minSessions)) return 'COMPLETE';
  return 'FAIL';
}

/** 팀장 가점. 본인 이수와 상관없고, 스터디가 무효면 0이다. */
export function studyLeaderPoints(
  rule: Pick<ScoreRule, StudyScoreKey>,
  isLeader: boolean,
  result: StudyResult,
): number {
  return isLeader && result !== 'VOID' ? studyRuleValue(rule, 'studyLeaderBonus') : 0;
}

/**
 * 방학 감점 대상인지. 반기 종료 뒤 유효한(무효가 아닌) 방학 스터디가 하나도 없으면 대상이다.
 * 가정: BASE·ADV 모두 대상이고, 휴동 회원은 아직 구분하지 못함(#266 확인 필요).
 */
export function lacksValidVacationStudy(
  studies: readonly { periodType: 'VACATION' | 'SEMESTER'; result: StudyResult }[],
): boolean {
  return !studies.some((study) => study.periodType === 'VACATION' && study.result !== 'VOID');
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

/** 판정 점수(개근·이수 가점 또는 미이수 감점). 무효는 0, 판정 전이면 null(미부여)이다. 개근은 이수 점수를 더하지 않는다. */
export function studyResultPoints(
  rule: Pick<ScoreRule, StudyScoreKey>,
  result: StudyResult,
): number | null {
  if (result === 'PERFECT') return studyRuleValue(rule, 'studyPerfectBonus');
  if (result === 'COMPLETE') return studyRuleValue(rule, 'studyPassBonus');
  if (result === 'FAIL') return studyRuleValue(rule, 'studyFailPenalty');
  if (result === 'VOID') return 0;
  return null;
}

/** 출석으로 세는 상태인지. 지각·조퇴·비대면도 스터디에서는 출석이다. */
export function isStudyAttended(status: AttendanceStatus | null | undefined): boolean {
  return status != null && ATTENDED_STATUSES.includes(status);
}
