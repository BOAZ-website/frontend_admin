/** 스터디 출결 화면의 점수 현황 표 종류: 전체(멘멘+일반), 멘멘 전체, 일반 전체. */
export type StudyScoreView = 'ALL' | 'MENTORING' | 'GENERAL';

export const STUDY_SCORE_VIEW_TITLES: Record<StudyScoreView, string> = {
  ALL: '전체 스터디',
  MENTORING: '멘멘 스터디',
  GENERAL: '일반 스터디',
};
