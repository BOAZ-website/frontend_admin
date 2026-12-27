/**
 * 스터디 개별 회차 출결 표의 열 너비(px). 일반·멘멘 두 표에서 회차 열과 사유 열이 같은 자리에서 시작하도록,
 * 멘멘의 앞쪽 네 열(#·기수·이름·유형) 합을 일반의 앞쪽 세 열 합과 같게 둔다.
 */
import { NAME_WIDTH } from '@/shared/ui/table/nameColumn';

type LeadColumn = 'study_team_index' | 'study_team_term' | 'study_team_name' | 'study_team_type';

const GENERAL = {
  study_team_index: 52,
  study_team_term: 96,
  study_team_name: NAME_WIDTH,
  study_team_type: 0,
} satisfies Record<LeadColumn, number>;

const MENTORING = {
  study_team_index: 36,
  study_team_term: 56,
  study_team_name: NAME_WIDTH,
  study_team_type: 56,
} satisfies Record<LeadColumn, number>;

/** 회차 열: 출석/결석 버튼 묶음(135px)에 칸 여백을 더한 값. */
export const STUDY_ROUND_WIDTH = 156;
/** 개별 회차의 회차 열: 출석/결석/미기록 버튼 묶음(202px)에 칸 여백을 더한 값. */
export const STUDY_SINGLE_ROUND_WIDTH = 222;
/** 사유 열의 최소 너비. 끌기 전에는 상자에 남는 폭을 쓴다. */
export const STUDY_REASON_MIN_WIDTH = 120;

/** 앞쪽 열의 너비. 개별 회차에서는 정한 너비 그대로, 전체 회차에서는 끌어 바꾼 너비(없으면 fallback). */
export function studyColWidth(
  view: { isRoundView: boolean; isMentoring: boolean; nameWidth: number },
  colWidths: Readonly<Record<string, number>>,
  key: LeadColumn,
  fallback: number,
): number {
  if (!view.isRoundView) return colWidths[key] || fallback;
  if (key === 'study_team_name') return colWidths.study_round_name || view.nameWidth;
  return (view.isMentoring ? MENTORING : GENERAL)[key];
}
