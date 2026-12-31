import type { MemberScoreDto } from '@/entities/attendance/model/dto';
import type { SeasonScoreRow } from '@/entities/attendance/model/seasonScoreDto';

/** 표가 점수 API 응답에서 쓰는 값. */
export type MemberScore = Pick<MemberScoreDto, 'isLeader' | 'attendedCount' | 'totalScore'> & {
  hasAllStudyRounds?: boolean;
};

/** 점수 API 결과를 찾는 키: 팀 · 팀원 · 멘멘 스터디 줄 구분(일반 팀은 빈 문자열). */
export function memberScoreKey(teamId: string, memberId: string, subType: string): string {
  return `${teamId}|${memberId}|${subType}`;
}

/** BASE 점수는 반기 등록 하나에 한 줄이라 트랙으로 나누지 않는다(ATT-72). 팀 자리는 빈 문자열이다. */
export function baseMemberScores(
  rows: readonly Pick<SeasonScoreRow, 'enrollment_id' | 'attendance' | 'scores'>[],
): Map<string, MemberScore> {
  return new Map(
    rows.map((row) => [
      memberScoreKey('', String(row.enrollment_id), ''),
      {
        isLeader: false,
        attendedCount: row.attendance.present_count,
        totalScore: row.scores.find((score) => score.kind === 'SESSION')?.subtotal ?? 0,
      },
    ]),
  );
}

/** 회원 한 줄의 점수. 멘멘 스터디는 줄 구분(멘멘·친바)이 있고, 구분을 모르면 멘멘 줄을 쓴다. */
export function memberScoreOf(
  scores: ReadonlyMap<string, MemberScore> | null,
  teamId: string,
  memberId: string,
  subType?: '멘멘' | '친바' | null,
): MemberScore | undefined {
  return (
    scores?.get(memberScoreKey(teamId, memberId, subType ?? '')) ??
    (subType ? undefined : scores?.get(memberScoreKey(teamId, memberId, '멘멘')))
  );
}
