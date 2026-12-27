/**
 * 부문 병행 가점과 감점(회칙 제3장 제2조, 백엔드 ATT-72). 한 반기에 셋 가운데 하나만 한 번 적용한다.
 * shortcut: 점수 규칙에 항목이 없어 회칙 값을 상수로 둔다. 출결 규정 화면에 입력칸이 생기면 규칙 값으로 바꾼다.
 */
export const PARALLEL_POINTS = {
  PARALLEL_ABSENCE: -20,
  PARALLEL_QUIT: -10,
  PARALLEL_COMPLETE: 10,
} as const;

export type ParallelRuleKey = keyof typeof PARALLEL_POINTS;

export const PARALLEL_QUIT_TYPES = ['GIVE_UP', 'FORCE_MAJEURE'] as const;
export type ParallelQuitType = (typeof PARALLEL_QUIT_TYPES)[number];

/** 결석 초과 기준. 점수 규칙 버전에서 바꾸지 않는 고정값이다. */
const MAX_CONSECUTIVE_ABSENCES = 4;
const MAX_TOTAL_ABSENCES = 6;

/**
 * 병행 회원에게 적용할 항목. 없으면 null.
 * @param absences 병행 부문의 출석 대상 주차를 순서대로 놓고, 결석(사유결석, 무단결석, 마감 뒤 미제출)이면 true.
 *   휴강처럼 대상이 아닌 주차와 포기일부터의 주차는 넣지 않는다.
 */
export function parallelRuleKey(
  absences: readonly boolean[],
  quitType: ParallelQuitType | null,
  isFinal: boolean,
): ParallelRuleKey | null {
  // 불가항력으로 인정한 포기는 결석 조건에 해당해도 감점하지 않는다.
  if (quitType === 'FORCE_MAJEURE') return null;
  let run = 0;
  let longest = 0;
  for (const isAbsent of absences) {
    run = isAbsent ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  if (
    longest >= MAX_CONSECUTIVE_ABSENCES ||
    absences.filter(Boolean).length >= MAX_TOTAL_ABSENCES
  ) {
    return 'PARALLEL_ABSENCE';
  }
  if (quitType === 'GIVE_UP') return 'PARALLEL_QUIT';
  // 가점은 반기를 마감할 때만 넣는다.
  return isFinal ? 'PARALLEL_COMPLETE' : null;
}
