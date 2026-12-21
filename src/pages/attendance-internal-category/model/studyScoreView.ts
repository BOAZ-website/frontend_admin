import type { MemberScoreDto } from '@/entities/attendance/model/dto';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type { SeasonScoreRow, SeasonStudyGroup } from '@/entities/attendance/model/seasonScoreDto';

export function studyMemberScore(
  row: SeasonScoreRow,
  group: SeasonStudyGroup,
  subType: '' | '멘멘' | '친바',
): MemberScoreDto & { hasAllStudyRounds: boolean } {
  const isChinba = subType === '친바';
  return {
    memberId: String(row.enrollment_id),
    userId: String(row.member_id),
    name: displayNameOf(row.name, row.name_suffix),
    term: row.term,
    track: row.track,
    subType,
    isLeader: !isChinba && group.is_leader,
    weeks: [],
    hasAllStudyRounds: group.confirmed_round_count >= group.planned_sessions,
    attendedCount: isChinba ? (group.chinba_present_count ?? 0) : group.present_count,
    totalScore: isChinba
      ? (group.chinba_points ?? 0)
      : (group.points ?? 0) + group.fail_penalty + group.leader_points,
  };
}

/** 스터디 출결 화면의 점수 현황 표 종류: 전체(멘멘+일반), 멘멘 전체, 일반 전체. */
export type StudyScoreView = 'ALL' | 'MENTORING' | 'GENERAL';

export const STUDY_SCORE_VIEW_TITLES: Record<StudyScoreView, string> = {
  ALL: '스터디 총 점수 집계',
  MENTORING: '멘멘 스터디 점수 집계',
  GENERAL: '일반 스터디 점수 집계',
};
