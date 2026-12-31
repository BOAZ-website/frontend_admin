import type { Database } from 'sql.js';

import type { ClubMemberStatus } from '@/entities/club-member/model/types';
import { queryAll } from '@/shared/db/createDatabase';

import type { UserProfile } from '../model/types';

/** 회원(member u)과 승격 원본 계정(users a)에서 읽는 프로필 열. 계정이 없는 회원은 계정 열이 null이다. */
const PROFILE_COLUMNS = `u.id, a.provider, a.provider_id, a.nickname, a.member_type, u.name, u.term, u.track,
            u.affiliation, u.email, u.phone, u.university, u.major, a.minor_double_major,
            a.last_semester, a.military_status, u.birth_date, a.graduation_date,
            a.grad_school_plan, u.created_at, u.updated_at`;

/** 임시 DB의 동아리원 명단(member)에서 회원 목록을 읽는다. */
export function listUsers(db: Database): UserProfile[] {
  return queryAll<UserProfile & Record<string, unknown>>(
    db,
    `SELECT ${PROFILE_COLUMNS}
       FROM member u
       LEFT JOIN users a ON a.id = u.source_user_id
      ORDER BY u.term, u.name`,
  );
}

/**
 * 반기 등록(member_enrollment)이 살아 있는 회원. 이름·기수·부문은 동아리원 명단(member)의 지금 값을 쓴다.
 * 동아리원 명단이 회원 마스터라, 동아리원 관리에서 고친 값이 출결 화면에도 그대로 보여야 하기 때문이다
 * (docs/spec/05-attendance.md 4.1).
 */
function semesterUsers(
  db: Database,
  cohort: number,
  statuses: readonly ClubMemberStatus[],
): UserProfile[] {
  return queryAll<UserProfile & Record<string, unknown>>(
    db,
    `SELECT ${PROFILE_COLUMNS}
       FROM member_enrollment e
       JOIN member u ON u.id = e.member_id
       LEFT JOIN users a ON a.id = u.source_user_id
      WHERE e.activity_season_id = ? AND e.deleted_at IS NULL
        AND u.status IN (${statuses.map(() => '?').join(', ')})
      ORDER BY u.term, u.name`,
    [cohort, ...statuses],
  );
}

/** 반기 명단 중 지금 활동 중인 회원. BASE·ADV·멘멘의 팀장·팀원·트랙원을 고를 때 쓴다(탈퇴·수료 회원은 고를 수 없다). */
export const listSelectableSemesterUsers = (db: Database, cohort: number): UserProfile[] =>
  semesterUsers(db, cohort, ['ACTIVE']);

/** 반기 명단 중 일반 스터디에 넣을 수 있는 회원. 활동 중인 회원에 수료 회원을 더한다(#517). */
export const listGeneralStudyUsers = (db: Database, cohort: number): UserProfile[] =>
  semesterUsers(db, cohort, ['ACTIVE', 'COMPLETED']);

/** 동아리원 명단(member)에 있는 회원 기수 목록(중복 없이 큰 기수부터). */
export function listUserTerms(db: Database): number[] {
  return queryAll<{ term: number }>(db, 'SELECT DISTINCT term FROM member ORDER BY term DESC').map(
    ({ term }) => term,
  );
}
