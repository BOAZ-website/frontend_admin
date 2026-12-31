/**
 * ADV 팀과 BASE 트랙, 팀원, 주차별 출결을 임시 DB(SQLite)에서 읽고 쓰는 저장소 계층.
 * 화면은 DB를 직접 다루지 않고 이 함수들로만 조회·저장한다. 백엔드가 붙으면 이 파일만 API 호출로 바꾸면 된다.
 */
import type { Database } from 'sql.js';

import { sessionKey } from '@/entities/attendance/model/lib';
import type { CohortWeekDates } from '@/entities/cohort/api/cohortRepository';
import type { AttendanceState, SessionRecord } from '@/entities/attendance/model/types';
import type { WeekInfo } from '@/entities/attendance/model/week';
import type { UserProfile } from '@/entities/user/model/types';
import { ApiError } from '@/shared/api/apiError';
import { execute, inTransaction, queryAll } from '@/shared/db/createDatabase';
import { resolveFileUrl, toFilePath } from '@/shared/lib/file';
import { resolveImageUrl, toImagePath } from '@/shared/lib/imagePath';
import { toTrackCode } from '@/entities/track/model/track';

import type { Member, StudyTeamInfo } from '../model/types';

export interface TeamDbState {
  users: UserProfile[];
  advTeams: StudyTeamInfo[];
  /** BASE Term 트랙(기수마다 분석·시각화·엔지니어링). 트랙원과 출결은 members·attendance에 함께 담긴다. */
  baseTeams: StudyTeamInfo[];
  /** 팀 id → 팀원. 스터디와 ADV를 함께 담는다. 팀 이름은 부문이 다르면 겹칠 수 있어 id로 가리킨다. */
  members: Record<string, Member[]>;
  /** sessionKey(주차ID, 'study', 팀 id) → 제출 상태·사진·멤버별 출결 */
  attendance: AttendanceState;
  /** 주차와 그 활성 상태(weeks 테이블). 화면의 주차 활성 여부는 이 값을 따른다. */
  weeks: WeekInfo[];
  /** 활동 기수 목록(큰 기수부터). 가장 큰 기수가 현재 기수다. */
  cohorts: number[];
  /** 기수별 주차 날짜 매핑. 출결 생성 창과 CSV 추출 설정이 같은 값을 쓴다. */
  weekDates: CohortWeekDates;
}

type GroupType = 'ADV' | 'BASE';

interface TeamRow extends Record<string, unknown> {
  id: string;
  group_type: GroupType;
  cohort: number;
  track: string;
  team_name: string;
  study_name: string;
  leader_name: string | null;
  leader_id: number | null;
  schedule: string;
  period: '방학' | '학기';
  kind: 'GENERAL' | 'MENTORING';
  description: string;
  created_at: string;
}

// ───────────────────────────── 조회 ─────────────────────────────

export function loadTeamState(
  db: Database,
): Pick<TeamDbState, 'advTeams' | 'baseTeams' | 'members' | 'attendance'> {
  const teamRows = queryAll<TeamRow>(
    db,
    `SELECT t.*, u.name AS leader_name
       FROM teams t LEFT JOIN member u ON u.id = t.leader_id
      ORDER BY t.rowid`,
  );
  const toInfo = (row: TeamRow): StudyTeamInfo => ({
    id: row.id,
    ...(row.leader_id ? { leaderId: row.leader_id } : {}),
    teamName: row.team_name,
    studyName: row.study_name,
    leaderName: row.leader_name ?? '',
    category: row.track,
    schedule: row.schedule,
    studyType: row.period === '학기' ? '학기 스터디' : '방학 스터디',
    studyKind: row.kind,
    track: row.track,
    description: row.description,
    createdAt: row.created_at,
    cohort: row.cohort,
  });

  // 이름은 동아리원 명단(member)의 지금 값을 쓴다. 기수·부문은 팀에 넣을 때의 값(member_history)을 남긴다(기수별 이력).
  const memberRows = queryAll<{
    id: string;
    team_id: string;
    user_id: number;
    name: string;
    term: number;
    track: string;
  }>(
    db,
    `SELECT m.id, m.team_id, m.user_id, u.name AS name,
              COALESCE(mem.term, u.term) AS term, COALESCE(mem.track, u.track) AS track
         FROM team_members m
         JOIN teams t ON t.id = m.team_id
         JOIN member u ON u.id = m.user_id
         LEFT JOIN member_history mem ON mem.id = m.member_id
      ORDER BY t.rowid, m.sort_order`,
  );
  const members: Record<string, Member[]> = {};
  teamRows.forEach((row) => {
    members[row.id] = [];
  });
  memberRows.forEach((row) => {
    members[row.team_id].push({
      id: row.id,
      userId: row.user_id,
      name: row.name,
      year: String(row.term),
      track: row.track,
    });
  });

  return {
    advTeams: teamRows.filter((row) => row.group_type === 'ADV').map(toInfo),
    baseTeams: teamRows.filter((row) => row.group_type === 'BASE').map(toInfo),
    members,
    attendance: loadAttendance(db),
  };
}

function loadAttendance(db: Database): AttendanceState {
  const attendance: AttendanceState = {};

  queryAll<{
    team_id: string;
    week_id: string;
    submitted: number;
    submitted_at: string | null;
    path: string | null;
    url: string | null;
    original_name: string | null;
    size_label: string | null;
    pdf_url: string | null;
    pdf_name: string | null;
    pdf_size: string | null;
  }>(
    db,
    `SELECT s.team_id, s.week_id, s.submitted, s.submitted_at,
            s.pdf_url, s.pdf_name, s.pdf_size,
            i.path, i.url, i.original_name, i.size_label
       FROM attendance_sessions s
       LEFT JOIN images i ON i.id = s.image_id`,
  ).forEach((row) => {
    const record: SessionRecord = {
      statuses: {},
      memos: {},
      photo: row.path ? (row.original_name ?? row.path) : null,
      photoUrl: row.path ? resolveImageUrl({ path: row.path, url: row.url }) : null,
      photoName: row.original_name,
      photoSize: row.size_label,
      pdfUrl: row.pdf_url ? resolveFileUrl(row.pdf_url) : null,
      pdfName: row.pdf_name,
      pdfSize: row.pdf_size,
      submitted: row.submitted === 1,
      submittedAt: row.submitted_at,
    };
    attendance[sessionKey(row.week_id, 'study', row.team_id)] = record;
  });

  queryAll<{
    team_id: string;
    week_id: string;
    member_id: string;
    sub_type: string;
    status: SessionRecord['statuses'][string];
    memo: string | null;
  }>(
    db,
    `SELECT r.team_id, r.week_id, r.member_id, r.sub_type, r.status, r.memo
       FROM attendance_records r`,
  ).forEach((row) => {
    const record = attendance[sessionKey(row.week_id, 'study', row.team_id)];
    if (!record) return;
    const memberKey = row.sub_type ? `${row.member_id}:${row.sub_type}` : row.member_id;
    record.statuses[memberKey] = row.status;
    if (row.memo) record.memos = { ...(record.memos ?? {}), [memberKey]: row.memo };
  });

  return attendance;
}

// ───────────────────────────── 저장 ─────────────────────────────
// 화면 상태의 변경(이전 값 → 다음 값)을 받아 달라진 부분만 DB에 반영한다.

export function persistTeams(
  db: Database,
  prev: readonly StudyTeamInfo[],
  next: readonly StudyTeamInfo[],
  group: GroupType,
): void {
  const prevById = new Map(prev.map((team) => [team.id, team]));
  const nextIds = new Set(next.map((team) => team.id));

  inTransaction(db, () => {
    prev
      .filter((team) => !nextIds.has(team.id))
      .forEach((team) => execute(db, 'DELETE FROM teams WHERE id = ?', [team.id]));

    next
      .filter((team) => prevById.get(team.id) !== team)
      .forEach((team) => {
        const leaderId = team.leaderId ?? findUserId(db, team.leaderName);
        execute(
          db,
          `INSERT INTO teams (id, group_type, cohort, track, team_name, study_name, leader_id, schedule,
                              period, kind, description, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             track = excluded.track, team_name = excluded.team_name,
             study_name = excluded.study_name, leader_id = excluded.leader_id,
             schedule = excluded.schedule, period = excluded.period, kind = excluded.kind,
             description = excluded.description`,
          [
            team.id,
            group,
            cohortOf(team),
            team.track ?? team.category,
            team.teamName,
            team.studyName,
            leaderId,
            team.schedule,
            team.studyType === '학기 스터디' ? '학기' : '방학',
            team.studyKind ?? 'GENERAL',
            team.description ?? '',
            team.createdAt,
          ],
        );
      });
  });
}

export function persistMembers(
  db: Database,
  prev: Readonly<Record<string, readonly Member[]>>,
  next: Readonly<Record<string, readonly Member[]>>,
): void {
  inTransaction(db, () => {
    Object.entries(next).forEach(([teamId, list]) => {
      if (prev[teamId] === list) return;
      if (!teamExists(db, teamId)) return; // 팀이 아직 저장되지 않았다면 건너뛴다(팀이 먼저 저장돼야 한다).

      const keepIds = new Set(list.map((member) => member.id));
      queryAll<{ id: string }>(db, 'SELECT id FROM team_members WHERE team_id = ?', [teamId])
        .filter((row) => !keepIds.has(row.id))
        .forEach((row) => execute(db, 'DELETE FROM team_members WHERE id = ?', [row.id]));

      list.forEach((member, index) => {
        const { memberId, userId } = ensureMember(db, member);
        execute(
          db,
          `INSERT INTO team_members (id, team_id, member_id, user_id, sort_order) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET member_id = excluded.member_id, user_id = excluded.user_id, sort_order = excluded.sort_order`,
          [member.id, teamId, memberId, userId, index],
        );
      });
    });
  });
}

export function persistAttendance(
  db: Database,
  prev: AttendanceState,
  next: AttendanceState,
): void {
  const teamIds = new Set(
    queryAll<{ id: string }>(db, 'SELECT id FROM teams').map((row) => row.id),
  );

  inTransaction(db, () => {
    new Set([...Object.keys(prev), ...Object.keys(next)]).forEach((key) => {
      if (prev[key] === next[key]) return;
      const [weekId, , ...idParts] = key.split('|');
      const teamId = idParts.join('|');
      if (!teamIds.has(teamId)) return;

      const record = next[key];
      if (!record) {
        execute(db, 'DELETE FROM attendance_sessions WHERE team_id = ? AND week_id = ?', [
          teamId,
          weekId,
        ]);
        return;
      }
      writeSession(db, teamId, weekId, prev[key], record);
    });
  });
}

function writeSession(
  db: Database,
  teamId: string,
  weekId: string,
  prevRecord: SessionRecord | undefined,
  record: SessionRecord,
): void {
  const imageId = resolveImageId(db, teamId, weekId, prevRecord, record);
  // attendance_sessions, attendance_records는 뷰라 ON CONFLICT를 쓸 수 없다.
  execute(db, 'INSERT OR IGNORE INTO attendance_sessions (team_id, week_id) VALUES (?, ?)', [
    teamId,
    weekId,
  ]);
  execute(
    db,
    `UPDATE attendance_sessions
        SET submitted = ?, submitted_at = ?, image_id = ?, pdf_url = ?, pdf_name = ?, pdf_size = ?
      WHERE team_id = ? AND week_id = ?`,
    [
      record.submitted ? 1 : 0,
      record.submittedAt,
      imageId,
      record.pdfUrl ? toFilePath(record.pdfUrl) : null,
      record.pdfUrl ? (record.pdfName ?? null) : null,
      record.pdfUrl ? (record.pdfSize ?? null) : null,
      teamId,
      weekId,
    ],
  );

  const validMemberIds = new Set(
    queryAll<{ id: string }>(db, 'SELECT id FROM team_members WHERE team_id = ?', [teamId]).map(
      (row) => row.id,
    ),
  );
  Object.keys(prevRecord?.statuses ?? {})
    .filter((memberKey) => !(memberKey in record.statuses))
    .forEach((memberKey) => {
      const [memberId, subType = ''] = memberKey.split(':');
      execute(
        db,
        `DELETE FROM attendance_records
          WHERE team_id = ? AND week_id = ? AND member_id = ? AND sub_type = ?`,
        [teamId, weekId, memberId, subType],
      );
    });
  Object.entries(record.statuses).forEach(([memberKey, status]) => {
    const [memberId, subType = ''] = memberKey.split(':');
    if (!validMemberIds.has(memberId)) return; // 명단에서 빠진 멤버의 기록은 저장하지 않는다.
    const memo = record.memos?.[memberKey] ?? null;
    // 새로 넣은 트랙원의 미정 칸이 출석부에 이미 있는 기록을 지우지 않게 한다.
    if (status === 'unmarked' && memo === null && !(memberKey in (prevRecord?.statuses ?? {}))) {
      execute(
        db,
        `INSERT OR IGNORE INTO attendance_records (team_id, week_id, member_id, sub_type, status)
         VALUES (?, ?, ?, ?, 'unmarked')`,
        [teamId, weekId, memberId, subType],
      );
      return;
    }
    saveAttendanceRecord(db, { teamId, weekId, memberId, subType, status, memo });
  });
}

interface AttendanceRecordWrite {
  teamId: string;
  weekId: string;
  memberId: string;
  subType: string;
  status: SessionRecord['statuses'][string];
  /** undefined면 기존 비고를 유지한다. */
  memo: string | null | undefined;
}

/** 출결 한 칸을 저장한다. 있으면 고치고 없으면 만든다. */
export function saveAttendanceRecord(db: Database, write: AttendanceRecordWrite): void {
  const key = [write.teamId, write.weekId, write.memberId, write.subType];
  const where = 'WHERE team_id = ? AND week_id = ? AND member_id = ? AND sub_type = ?';
  if (queryAll(db, `SELECT 1 FROM attendance_records ${where}`, key).length === 0) {
    execute(
      db,
      `INSERT INTO attendance_records (team_id, week_id, member_id, sub_type, status, memo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [...key, write.status, write.memo ?? null],
    );
    return;
  }
  execute(
    db,
    `UPDATE attendance_records SET status = ?, memo = CASE WHEN ? THEN ? ELSE memo END ${where}`,
    [write.status, write.memo === undefined ? 0 : 1, write.memo ?? null, ...key],
  );
}

/** 사진이 그대로면 기존 images 행을 유지하고, 새 사진이면 새 행을 만든다. 사진이 없으면 NULL. */
function resolveImageId(
  db: Database,
  teamId: string,
  weekId: string,
  prevRecord: SessionRecord | undefined,
  record: SessionRecord,
): number | null {
  if (!record.photoUrl) return null;
  if (prevRecord?.photoUrl === record.photoUrl) {
    const existing = queryAll<{ image_id: number | null }>(
      db,
      'SELECT image_id FROM attendance_sessions WHERE team_id = ? AND week_id = ?',
      [teamId, weekId],
    )[0]?.image_id;
    if (existing) return existing;
  }
  execute(db, 'INSERT INTO images (path, url, original_name, size_label) VALUES (?, NULL, ?, ?)', [
    toImagePath(record.photoUrl),
    record.photoName ?? record.photo ?? null,
    record.photoSize ?? null,
  ]);
  return queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
}

// ───────────────────────────── 보조 ─────────────────────────────

/** 팀의 활동 기수. 기수가 없는 팀은 저장하지 않는다(기본 기수로 채우지 않는다). */
function cohortOf(team: StudyTeamInfo): number {
  if (team.cohort === undefined) throw new Error(`팀의 활동 기수가 없습니다: ${team.id}`);
  return team.cohort;
}

function teamExists(db: Database, teamId: string): boolean {
  return queryAll(db, 'SELECT 1 FROM teams WHERE id = ?', [teamId]).length > 0;
}

/** 팀장 이름으로 가장 최근 기수의 회원을 찾는다(지운 회원 제외). 그 기수에 동명이인이 있으면 누구인지 가릴 수 없어 null이다. */
function findUserId(db: Database, name: string): number | null {
  if (!name) return null;
  const [first, second] = queryAll<{ id: number; term: number }>(
    db,
    'SELECT id, term FROM member WHERE name = ? AND deleted_at IS NULL ORDER BY term DESC LIMIT 2',
    [name],
  );
  if (!first || second?.term === first.term) return null;
  return first.id;
}

/** 이름·기수로 회원 한 명을 찾는다(지운 회원 제외). 부문이 다른 동명이인이 있으면 누구인지 가릴 수 없어 409다. */
function uniqueByNameTerm(
  db: Database,
  name: string,
  term: number,
): { id: number; track: string } | undefined {
  const rows = queryAll<{ id: number; track: string }>(
    db,
    'SELECT id, track FROM member WHERE name = ? AND term = ? AND deleted_at IS NULL',
    [name, term],
  );
  if (rows.length > 1) {
    throw new ApiError(
      409,
      'MEMBER_NAME_CONFLICT',
      `${term}기에 이름이 같은 회원(${name})이 여러 명이라 누구인지 알 수 없습니다. 회원을 목록에서 골라 주세요.`,
    );
  }
  return rows[0];
}

/**
 * 동아리원(member)과 그 기수·부문 이력(member_history)을 함께 보장한다.
 * 회원은 id로 찾는다(member.userId, 없으면 이미 저장된 팀원 행의 회원). 이름으로 찾으면 개명한 회원 대신
 * 예전 이름의 새 회원이 생기므로, 이름·기수로 찾는 것은 회원 id를 모를 때(예전 데이터)만 한다.
 */
function ensureMember(db: Database, member: Member): { memberId: string; userId: number } {
  const term = Number(member.year) || 0;
  const knownUserId =
    member.userId ??
    queryAll<{ user_id: number }>(db, 'SELECT user_id FROM team_members WHERE id = ?', [
      member.id,
    ])[0]?.user_id;
  const existing = knownUserId
    ? queryAll<{ id: number; track: string }>(db, 'SELECT id, track FROM member WHERE id = ?', [
        knownUserId,
      ])[0]
    : uniqueByNameTerm(db, member.name, term);

  // 부문은 백엔드 코드만 받는다. 모르는 값을 아무 부문으로 채우지 않는다.
  // 이미 있는 회원은 팀원 행이 아니라 회원 명단(member)이 부문의 기준이라, 요청 값이 코드가 아니어도 회원의 부문으로 이어 간다.
  const track = toTrackCode(member.track) ?? existing?.track;
  if (!track) {
    throw new ApiError(
      400,
      'INVALID_TRACK',
      `${member.name}님의 부문을 알 수 없습니다. 동아리원 명단에서 부문을 고친 뒤 다시 시도해 주세요.`,
    );
  }
  if (!existing)
    execute(db, 'INSERT INTO member (name, term, track) VALUES (?, ?, ?)', [
      member.name,
      term,
      track,
    ]);
  const userId =
    existing?.id ?? queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
  return { memberId: ensureMemberProfile(db, userId, term, track, member.name), userId };
}

/**
 * 회원의 기수·부문별 이력(member_history) 행 id. 이미 있으면 그 행을 쓰고, 없으면 만든다.
 * member_history는 (member_id, term, track)이 유일하므로 id를 새로 지어 넣으면 시드 행과 충돌한다.
 */
export function ensureMemberProfile(
  db: Database,
  userId: number,
  term: number,
  track: string,
  name: string,
): string {
  const existing = queryAll<{ id: string }>(
    db,
    'SELECT id FROM member_history WHERE member_id = ? AND term = ? AND track = ?',
    [userId, term, track],
  )[0];
  if (existing) return existing.id;
  const id = `member_${userId}_${term}_${track}`;
  execute(
    db,
    'INSERT INTO member_history (id, member_id, term, track, name) VALUES (?, ?, ?, ?, ?)',
    [id, userId, term, track, name],
  );
  return id;
}
