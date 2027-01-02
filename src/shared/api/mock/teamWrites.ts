/** 그룹 쓰기 API가 함께 쓰는 입력 검사. */
import type { Database } from 'sql.js';

import type { Track } from '@/entities/track/model/track';
import {
  listGeneralStudyUsers,
  listSelectableSemesterUsers,
} from '@/entities/user/api/usersRepository';
import type { UserProfile } from '@/entities/user/model/types';
import { queryAll } from '@/shared/db/createDatabase';

import { ApiError } from './router';

/**
 * id 목록을 회원 프로필로 바꾼다. 반기 명단에 없거나 활동 중이 아닌(탈퇴·수료) 회원이 하나라도 있으면 400.
 * 팀 생성과 팀원 추가가 쓴다. 일반 스터디(isGeneralStudy)만 수료 회원을 받는다.
 */
export function resolveUsers(
  db: Database,
  userIds: readonly number[],
  semesterCohort: number,
  isGeneralStudy = false,
): UserProfile[] {
  const listUsers = isGeneralStudy ? listGeneralStudyUsers : listSelectableSemesterUsers;
  const byId = new Map(listUsers(db, semesterCohort).map((user) => [user.id, user]));
  const missing = userIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new ApiError(
      400,
      'USER_NOT_FOUND',
      `해당 반기 명단에 등록되지 않은 회원입니다(${isGeneralStudy ? '탈퇴' : '탈퇴·수료'} 회원 포함): ${missing.join(', ')}`,
    );
  }
  return userIds.map((id) => byId.get(id) as UserProfile);
}

export function assertTrack(db: Database, track: string): asserts track is Track {
  if (queryAll(db, 'SELECT 1 FROM tracks WHERE code = ?', [track]).length === 0) {
    throw new ApiError(400, 'INVALID_TRACK', `없는 부문입니다: ${track}`);
  }
}
