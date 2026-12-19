import type { Database } from 'sql.js';

import { execute, queryAll } from '@/shared/db/createDatabase';

import { type ClubMember, type ClubMemberTermScope, LEFT_CLUB_STATUSES } from '../model/types';
import type { NameSuffixResult, SameNameMember } from '../model/nameSuffix';

/** 부문 순서(분석 → 시각화 → 엔지니어링)는 tracks.sort_order를 따른다. 표에 없는 부문은 맨 뒤다. */
const TRACK_ORDER = 'COALESCE((SELECT t.sort_order FROM tracks t WHERE t.code = users.track), 999)';

/** 현재 반기 팀 중 이 회원이 팀장인 팀의 이름을 ', '로 이은 값. 없으면 NULL. */
const CURRENT_LEADER_TEAMS = `(SELECT group_concat(t.team_name, ', ') FROM teams t
   WHERE t.leader_id = users.id
     AND t.semester_cohort = (SELECT cohort FROM cohorts WHERE is_current = 1))`;

/** SQL에 넣는 미수료·탈동 상태 목록. 코드 값은 LEFT_CLUB_STATUSES 한 곳에서 온다. */
const LEFT_STATUS_SQL = LEFT_CLUB_STATUSES.map((status) => `'${status}'`).join(', ');

/**
 * 운영진 팀은 운영진 명단(admin, HOST가 아닌 계정)에서 읽는다. 운영진 계정 관리와 같은 데이터다.
 * 스터디장·ADV 팀장의 HOST 계정도 admin 표에 있지만(role = 'HOST') 운영진이 아니라 아이디만 따로 읽는다.
 */
const SELECT_CLUB_MEMBERS = `
  SELECT id, name, email, phone, university, major, term, track,
         parallel_track AS parallelTrack, birth_date AS birthDate,
         club_status AS status, club_role AS role, version, name_suffix AS nameSuffix,
         (SELECT a.team_name FROM admin a WHERE a.user_id = users.id AND a.role <> 'HOST') AS operatorTeam,
         ${CURRENT_LEADER_TEAMS} AS leaderTeams,
         (SELECT a.username FROM admin a WHERE a.user_id = users.id AND a.role = 'HOST')
           AS hostUsernames
    FROM users
   WHERE deleted_at IS NULL`;

/**
 * 임시 DB의 users 테이블에서 동아리원 목록을 읽는다. 화면은 정렬하지 않고 이 순서를 그대로 쓴다.
 * 1차는 활동 상태(활동기수 → 수료 → 탈동), 2차는 부문(분석 → 시각화 → 엔지니어링), 3차는 이름 가나다순이다.
 * 그래서 부문 명단은 활동기수 → 수료 → 이름 순, 활동기수·수료기수 목록은 부문 → 이름 순으로 보인다.
 * 탈동한 사람만은 부문 대신 기수(최신 기수부터)로 정렬한다.
 */
export function listClubMembers(db: Database): ClubMember[] {
  return queryAll<ClubMember & Record<string, unknown>>(
    db,
    `${SELECT_CLUB_MEMBERS}
     ORDER BY CASE club_status WHEN 'ACTIVE' THEN 0 WHEN 'COMPLETED' THEN 1 ELSE 2 END,
              CASE WHEN club_status IN (${LEFT_STATUS_SQL}) THEN -term ELSE 0 END,
              ${TRACK_ORDER},
              name, id`,
  );
}

/**
 * 기수 페이지 조건(status·track)을 WHERE 조각과 바인딩 값으로 만든다. 값은 모두 ?로 넘긴다.
 * status가 없으면 활동·수료(ACTIVE·COMPLETED)만 고른다(탈동은 기수 페이지에 넣지 않는다).
 */
function termScopeFilter(scope: ClubMemberTermScope): { sql: string; params: string[] } {
  const statusFilter = scope.status
    ? { sql: 'club_status = ?', params: [scope.status] }
    : { sql: "club_status IN ('ACTIVE', 'COMPLETED')", params: [] };
  if (!scope.track) return statusFilter;
  return {
    sql: `${statusFilter.sql} AND track = ?`,
    params: [...statusFilter.params, scope.track],
  };
}

/** 조건(status·track)에 맞는 사람이 있는 기수 목록. 큰 기수부터. */
export function listClubMemberTerms(db: Database, scope: ClubMemberTermScope): number[] {
  const filter = termScopeFilter(scope);
  return queryAll<{ term: number }>(
    db,
    `SELECT DISTINCT term FROM users WHERE ${filter.sql} ORDER BY term DESC`,
    filter.params,
  ).map((row) => row.term);
}

/**
 * 한 기수에서 조건(status·track)에 맞는 동아리원.
 * 활동 상태(활동 → 수료) → 부문(분석 → 시각화 → 엔지니어링) → 이름 → id 순이다.
 * 그래서 status만 주면 부문 → 이름 순, track만 주면 활동 → 수료 → 이름 순이 된다.
 */
export function listClubMembersByTerm(
  db: Database,
  scope: ClubMemberTermScope,
  term: number,
): ClubMember[] {
  const filter = termScopeFilter(scope);
  return queryAll<ClubMember & Record<string, unknown>>(
    db,
    `${SELECT_CLUB_MEMBERS}
       AND ${filter.sql} AND term = ?
     ORDER BY CASE club_status WHEN 'ACTIVE' THEN 0 WHEN 'COMPLETED' THEN 1 ELSE 2 END,
              ${TRACK_ORDER},
              name, id`,
    [...filter.params, term],
  );
}

export function findClubMember(db: Database, id: string): ClubMember | undefined {
  return queryAll<ClubMember & Record<string, unknown>>(db, `${SELECT_CLUB_MEMBERS} AND id = ?`, [
    id,
  ])[0];
}

/** 같은 기수·부문·이름의 다른 회원(지운 회원 제외, 활동 상태 무관). 동명이인 구분값을 정할 때 쓴다. */
export function sameNameMembers(
  db: Database,
  member: Pick<ClubMember, 'id' | 'name' | 'term' | 'track'>,
): SameNameMember[] {
  return queryAll<SameNameMember & Record<string, unknown>>(
    db,
    `SELECT id, name_suffix AS nameSuffix, birth_date AS birthDate FROM users
      WHERE term = ? AND track = ? AND name = ? AND id <> ? AND deleted_at IS NULL`,
    [member.term, member.track, member.name, member.id],
  );
}

/** 회원의 지금 동명이인 구분값. 없는 회원이면 null이다. */
export function nameSuffixOf(db: Database, memberId: string): string | null {
  return (
    queryAll<{ name_suffix: string | null }>(db, 'SELECT name_suffix FROM users WHERE id = ?', [
      memberId,
    ])[0]?.name_suffix ?? null
  );
}

/** 구분값을 저장한다. 구분값이 없던 동명이인에게 새로 붙이면 그 회원의 version도 올린다(백엔드와 같은 트랜잭션). */
export function saveNameSuffix(db: Database, memberId: string, result: NameSuffixResult): void {
  execute(db, 'UPDATE users SET name_suffix = ? WHERE id = ?', [result.suffix, memberId]);
  result.assign.forEach((suffix, id) =>
    execute(
      db,
      "UPDATE users SET name_suffix = ?, version = version + 1, updated_at = datetime('now') WHERE id = ?",
      [suffix, id],
    ),
  );
}

/** 동아리원을 새로 넣는다. 역할은 일반 회원(MEMBER)으로 시작한다. */
export function insertClubMember(db: Database, member: ClubMember): void {
  execute(
    db,
    `INSERT INTO users (id, name, term, track, email, phone, university, major,
                        parallel_track, birth_date, club_status, club_role)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MEMBER')`,
    [
      member.id,
      member.name,
      member.term,
      member.track,
      member.email,
      member.phone,
      member.university,
      member.major,
      member.parallelTrack,
      member.birthDate,
      member.status,
    ],
  );
}

/** 운영진 명단(admin, HOST 계정 제외)에 있는 회원인지. 운영진은 운영진에서 먼저 빼야 탈동 처리할 수 있다. */
export function isOperator(db: Database, userId: string): boolean {
  return (
    queryAll(db, "SELECT 1 FROM admin WHERE user_id = ? AND role <> 'HOST'", [userId]).length > 0
  );
}

/** 탈동한 동아리원인지. 없는 회원이면 false다(없는 회원은 부르는 쪽이 따로 404로 막는다). */
export function isWithdrawn(db: Database, userId: string): boolean {
  return (
    queryAll(db, "SELECT 1 FROM users WHERE id = ? AND club_status = 'WITHDRAWN'", [userId])
      .length > 0
  );
}

/**
 * 운영진으로 정하거나 뺄 때 동아리원 역할을 맞춘다. 운영진이면 OPERATOR, 아니면 MEMBER다.
 * 대표(PRESIDENT)는 운영진 지정과 따로 정하므로 그대로 둔다.
 */
export function syncOperatorRole(db: Database, userId: string, isOperator: boolean): void {
  execute(
    db,
    `UPDATE users
        SET club_role = CASE WHEN club_role = 'PRESIDENT' THEN 'PRESIDENT' ELSE ? END,
            updated_at = datetime('now')
      WHERE id = ?`,
    [isOperator ? 'OPERATOR' : 'MEMBER', userId],
  );
}

/** 회원 행을 고친다. 제명(EXPELLED)은 명세 수정 API(MEM-03)만 쓰고, 화면 상태 목록에는 아직 없다(#169). */
export function updateClubMember(
  db: Database,
  member: Omit<ClubMember, 'status'> & { status: ClubMember['status'] | 'EXPELLED' },
): void {
  execute(
    db,
    `UPDATE users
        SET name = ?, term = ?, track = ?, email = ?, phone = ?, university = ?, major = ?,
            parallel_track = ?, birth_date = ?, club_status = ?, club_role = ?,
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
      member.parallelTrack,
      member.birthDate,
      member.status,
      member.role,
      member.id,
    ],
  );
}

/**
 * 활동 기록이 있는 회원인지: 팀원(팀 명단)이었거나 팀장이었으면 true. 출결 기록은 팀원 행에 붙어 있어 함께 잡힌다.
 * 반기 등록(member_enrollment)만 있는 것은 활동 기록으로 보지 않는다(추가하면 현재 반기 명단에 자동으로 들어가기 때문).
 */
export function hasActivityRecords(db: Database, userId: string): boolean {
  return (
    queryAll(
      db,
      `SELECT 1 FROM team_members
        WHERE user_id = ? OR member_id IN (SELECT id FROM members WHERE user_id = ?)
       UNION ALL
       SELECT 1 FROM teams WHERE leader_id = ?
       LIMIT 1`,
      [userId, userId, userId],
    ).length > 0
  );
}

/** 잘못 등록한 회원을 지운다. 회원 행은 남기고 deleted_at만 적는다(목록·조회에서 빠진다). */
export function deleteClubMember(db: Database, userId: string): void {
  execute(db, "UPDATE users SET deleted_at = datetime('now') WHERE id = ?", [userId]);
  // 활동 기록이 없을 때만 지우므로, 남은 반기 등록(추가할 때 자동으로 들어간 것)도 함께 뺀다.
  execute(db, 'DELETE FROM member_enrollment WHERE member_id = ?', [userId]);
}
