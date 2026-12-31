import type { RosterEntryDto } from '@/entities/cohort/model/dto';
import { ApiError } from '@/shared/api/apiError';

/** 발급 요청(ATT-81)에 보낼 팀장의 반기 등록 id. 명단에 없으면 화면이 알림창으로 보일 오류를 던진다. */
export function leaderEnrollmentIdOf(
  roster: readonly RosterEntryDto[],
  leaderUserId: number | undefined,
): number {
  const enrollmentId = roster.find(({ userId }) => userId === leaderUserId)?.enrollmentId;
  if (enrollmentId === undefined) {
    throw new ApiError(
      404,
      'HTTP_ERROR',
      '반기 명단에서 팀장을 찾을 수 없습니다. 반기 관리에서 명단을 확인해 주세요.',
    );
  }
  return enrollmentId;
}
