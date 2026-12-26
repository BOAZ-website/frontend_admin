import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';

import type { ClubMember } from '../model/types';
import type { NameSuffixResult, SameNameMember } from '../model/nameSuffix';

/** 임시 DB의 동아리원 한 명. 병행 부문은 회원이 아니라 반기 등록(member_enrollment)에 있어 뺀다. */
export type StoredClubMember = Omit<ClubMember, 'parallelTrack'>;

/** 현재 반기 팀 중 이 회원이 팀장인 팀의 이름을 ', '로 이은 값. 없으면 NULL. */
const CURRENT_LEADER_TEAMS = `(SELECT group_concat(t.team_name, ', ') FROM all_groups t
   WHERE t.leader_id = member.id
     AND t.semester_cohort = (SELECT cohort FROM cohorts WHERE is_current = 1))`;

/**
 * 운영진 팀은 운영진 명단(admin, HOST가 아닌 계정)에서 읽는다. 운영진 계정 관리와 같은 데이터다.
 * 스터디장·ADV 팀장의 HOST 계정도 admin 표에 있지만(role = 'HOST') 운영진이 아니라 아이디만 따로 읽는다.
 */
const SELECT_CLUB_MEMBERS = `
  SELECT id, name, email, phone, university, major, term, track,
         birth_date AS birthDate, status, club_role AS role, version, name_suffix AS nameSuffix,
         (SELECT a.team_name FROM admin a WHERE a.member_id = member.id AND a.role <> 'HOST') AS operatorTeam,
         ${CURRENT_LEADER_TEAMS} AS leaderTeams,
         (SELECT a.username FROM admin a WHERE a.member_id = member.id AND a.role = 'HOST')
           AS hostUsernames
    FROM member
   WHERE deleted_at IS NULL`;

export function findClubMember(db: Database, id: number): StoredClubMember | undefined {
  return queryAll<StoredClubMember & Record<string, unknown>>(
    db,
    `${SELECT_CLUB_MEMBERS} AND id = ?`,
    [id],
  )[0];
}

/** 같은 기수·부문·이름의 다른 회원(지운 회원 제외, 활동 상태 무관). 동명이인 구분값을 정할 때 쓴다. */
export function sameNameMembers(
  db: Database,
  member: Pick<ClubMember, 'id' | 'name' | 'term' | 'track'>,
): SameNameMember[] {
  return queryAll<SameNameMember & Record<string, unknown>>(
    db,
    `SELECT id, name_suffix AS nameSuffix, birth_date AS birthDate FROM member
      WHERE term = ? AND track = ? AND name = ? AND id <> ? AND deleted_at IS NULL`,
    [member.term, member.track, member.name, member.id],
  );
}

/** 회원의 지금 동명이인 구분값. 없는 회원이면 null이다. */
export function nameSuffixOf(db: Database, memberId: number): string | null {
  return (
    queryAll<{ name_suffix: string | null }>(db, 'SELECT name_suffix FROM member WHERE id = ?', [
      memberId,
    ])[0]?.name_suffix ?? null
  );
}

/** 구분값을 저장한다. 구분값이 없던 동명이인에게 새로 붙이면 그 회원의 version도 올린다(백엔드와 같은 트랜잭션). */
export function saveNameSuffix(db: Database, memberId: number, result: NameSuffixResult): void {
  execute(db, 'UPDATE member SET name_suffix = ? WHERE id = ?', [result.suffix, memberId]);
  result.assign.forEach((suffix, id) =>
    execute(
      db,
      "UPDATE member SET name_suffix = ?, version = version + 1, updated_at = datetime('now') WHERE id = ?",
      [suffix, id],
    ),
  );
}

/** 운영진 명단(admin, HOST 계정 제외)에 있는 회원인지. 운영진은 운영진에서 먼저 빼야 탈동 처리할 수 있다. */
export function isOperator(db: Database, userId: number): boolean {
  return (
    queryAll(db, "SELECT 1 FROM admin WHERE member_id = ? AND role <> 'HOST'", [userId]).length > 0
  );
}

/** 탈동한 동아리원인지. 없는 회원이면 false다(없는 회원은 부르는 쪽이 따로 404로 막는다). */
export function isWithdrawn(db: Database, userId: number): boolean {
  return (
    queryAll(db, "SELECT 1 FROM member WHERE id = ? AND status = 'WITHDRAWN'", [userId]).length > 0
  );
}

/**
 * 운영진 계정을 만들거나 지울 때 동아리원 역할을 맞춘다. 운영진이면 OPERATOR, 아니면 MEMBER다.
 * 대표진인지는 회원 역할이 아니라 운영진 계정의 팀(대표진)으로 정한다.
 */
export function syncOperatorRole(db: Database, userId: number, isOperator: boolean): void {
  execute(
    db,
    `UPDATE member
        SET club_role = ?,
            updated_at = datetime('now')
      WHERE id = ?`,
    [isOperator ? 'OPERATOR' : 'MEMBER', userId],
  );
}

/** 회원 행을 고친다. */
export function updateClubMember(db: Database, member: StoredClubMember): void {
  execute(
    db,
    `UPDATE member
        SET name = ?, term = ?, track = ?, email = ?, phone = ?, university = ?, major = ?,
            birth_date = ?, status = ?, club_role = ?,
            version = version + 1, updated_at = datetime('now')
      WHERE id = ?`,
    [
      member.name,
      member.term,
      member.track,
      member.email,
      member.phone,
      member.university,
      member.major,
      member.birthDate,
      member.status,
      member.role,
      member.id,
    ],
  );
}
