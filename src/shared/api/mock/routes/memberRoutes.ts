/**
 * 회원 임시 API. 경로·필드·응답 포장·오류 코드는 백엔드 명세 그대로다(MEM-01~08, 백엔드 dev 2026-12-20 기준).
 * 성공 응답은 { status, data }로 감싼다. member_id는 임시 DB의 member.id다.
 *
 * shortcut: 회원 조회 권한(MEMBER_ACTIVE_READ·MEMBER_ALL_READ, 403)은 아직 검사하지 않는다.
 * 임시 API의 조회 권한 검사를 맞출 때 함께 넣는다.
 */
import { positiveIntOf, stripHyphens, validatePhone } from '@/shared/lib/inputFormat';
import type { Database } from 'sql.js';

import {
  findClubMember,
  isOperator,
  nameSuffixOf,
  sameNameMembers,
  saveNameSuffix,
  updateClubMember,
  type StoredClubMember,
} from '@/entities/club-member/api/clubMemberRepository';
import type {
  MemberListItem,
  MemberOptionItem,
  WithdrawnMemberItem,
  WithdrawnMemberPage,
} from '@/entities/club-member/model/memberDto';
import { NameSuffixConflict, resolveNameSuffix } from '@/entities/club-member/model/nameSuffix';
import type { ClubMember } from '@/entities/club-member/model/types';
import type { MemberStatusValue } from '@/entities/cohort/model/seasonDto';
import { ensureMemberProfile } from '@/entities/study-team/api/teamRepository';
import { execute, queryAll } from '@/shared/db/createDatabase';
import { isValidIsoDate } from '@/shared/lib/date';
import { isTrack, TRACKS, type Track } from '@/entities/track/model/track';

import { ApiError, type MockRequest, type MockRoute } from '../router';
import { actorOf, requireAny } from './adminAccountRoutes';
import { readBody, type Body } from '../validate';

const STATUSES: readonly MemberStatusValue[] = [
  'ACTIVE',
  'COMPLETED',
  'NOT_COMPLETED',
  'WITHDRAWN',
  'EXPELLED',
];
// 명세 정렬: 부문 enum 선언 순서(ANALYSIS, VISUALIZATION, ENGINEERING) → 이름.
const TRACK_RANK: Record<Track, number> = { ANALYSIS: 0, VISUALIZATION: 1, ENGINEERING: 2 };

const badType = (message: string) => new ApiError(400, 'INVALID_PARAMETER_TYPE', message);

/** 경로의 회원 id. 백엔드의 Long 경로 변수처럼 양의 정수가 아니면 400이다. */
function memberIdParam(params: MockRequest['params']): number {
  const id = positiveIntOf(params.memberId);
  if (id === null) throw badType('member_id 값은 양의 정수여야 합니다.');
  return id;
}

/** status는 반복(status=A&status=B)과 쉼표(status=A,B)를 모두 받는다. */
function statusesOf(query: URLSearchParams): MemberStatusValue[] {
  const values = query
    .getAll('status')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);
  if (values.length === 0) throw new ApiError(400, 'MISSING_PARAMETER', 'status 값이 필요합니다.');
  const unknown = values.find((value) => !STATUSES.includes(value as MemberStatusValue));
  if (unknown) throw badType(`status 값이 올바르지 않습니다: ${unknown}`);
  return [...new Set(values as MemberStatusValue[])];
}

function termOf(query: URLSearchParams): number | null {
  const raw = query.get('term');
  if (raw === null) return null;
  const term = positiveIntOf(raw);
  if (term === null) throw badType('term 값은 양의 정수여야 합니다.');
  return term;
}

function trackOf(query: URLSearchParams): Track | null {
  const raw = query.get('track');
  if (raw === null) return null;
  if (!isTrack(raw)) throw badType(`track 값이 올바르지 않습니다: ${raw}`);
  return raw;
}

type MemberRow = {
  id: number;
  version: number;
  name: string;
  name_suffix: string | null;
  term: number;
  track: Track;
  status: MemberStatusValue;
  parallel_track: Track | null;
  phone: string;
  email: string;
  birth_date: string | null;
  university: string;
  major: string;
  team_name: string | null;
  is_team_lead: number | null;
};

/**
 * 회원 조회(MEM-01·06·07)의 한 행. parallel_track은 현재 반기 등록의 병행 부문이고,
 * team_name·is_team_lead는 HOST가 아닌 운영진 계정의 값이다(계정이 없거나 HOST면 null).
 */
const MEMBER_SELECT = `SELECT u.id, u.version, u.name, u.name_suffix, u.term, u.track, u.status,
         (SELECT e.parallel_track FROM member_enrollment e
            JOIN cohorts c ON c.cohort = e.activity_season_id
           WHERE e.member_id = u.id AND e.deleted_at IS NULL
             AND c.is_current = 1 AND c.deleted_at IS NULL) AS parallel_track,
         u.phone, u.email, u.birth_date, u.university, u.major,
         a.team_name, a.is_team_lead
    FROM member u
    LEFT JOIN admin a ON a.member_id = u.id AND a.role <> 'HOST'
   WHERE u.deleted_at IS NULL`;

const emptyToNull = (value: string) => (value === '' ? null : value);

const displayNameOfRow = (row: { name: string; name_suffix: string | null }) =>
  row.name + (row.name_suffix ?? '');

/** MEM-06 응답 한 줄(운영진 필드 없음). */
const withdrawnItemOf = (row: MemberRow): WithdrawnMemberItem => ({
  member_id: row.id,
  version: row.version,
  name: row.name,
  name_suffix: row.name_suffix,
  display_name: displayNameOfRow(row),
  term: row.term,
  track: row.track,
  status: row.status,
  parallel_track: row.parallel_track,
  phone: emptyToNull(row.phone),
  email: emptyToNull(row.email),
  birth_date: row.birth_date,
  university: emptyToNull(row.university),
  major: emptyToNull(row.major),
});

/** MEM-01·07 응답 한 줄. */
const listItemOf = (row: MemberRow): MemberListItem => ({
  ...withdrawnItemOf(row),
  team_name: row.team_name,
  is_leader: row.team_name === null ? null : row.is_team_lead === 1,
});

/** MEM-05·06 정렬: 기수 → 부문(enum 선언 순서) → 이름. */
const byTermTrackName = (
  a: { term: number; track: Track; name: string },
  b: { term: number; track: Track; name: string },
) =>
  a.term - b.term ||
  TRACK_RANK[a.track] - TRACK_RANK[b.track] ||
  a.name.localeCompare(b.name, 'ko');

/** MEM-06 한 쪽의 사람 수(명세 고정값). */
const WITHDRAWN_PAGE_SIZE = 7;
const WITHDRAWN_STATUSES: readonly MemberStatusValue[] = ['WITHDRAWN', 'NOT_COMPLETED', 'EXPELLED'];

/** MEM-06 page. 생략하면 1, 정수가 아니면 400 INVALID_PARAMETER_TYPE, 1보다 작으면 400 INVALID_PAGINATION. */
function withdrawnPageOf(query: URLSearchParams): number {
  const raw = query.get('page');
  if (raw === null) return 1;
  const page = Number(raw);
  if (!Number.isInteger(page)) throw badType('page 값은 정수여야 합니다.');
  if (page < 1) throw new ApiError(400, 'INVALID_PAGINATION', '페이지 값이 올바르지 않습니다.');
  return page;
}

/** 회원 쓰기 권한. 걸리는 상태에 활동이 있는지에 따라 필요한 권한이 다르다. */
function requireMemberWrite(db: Database, ...statuses: MemberStatusValue[]): void {
  requireAny(db, statuses.includes('ACTIVE') ? 'MEMBER_ACTIVE_WRITE' : 'MEMBER_ALL_WRITE');
}

export const memberRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/admin/members',
    summary:
      'MEM-01 동아리원 목록(status 필수·여러 값, term·track 선택). 부문 → 이름 순 전체 배열. 반기 명단에 더할 회원을 고를 때도 쓴다',
    handler: ({ db, query }) => {
      const statuses = statusesOf(query);
      const term = termOf(query);
      const track = trackOf(query);
      const rows = queryAll<MemberRow>(
        db,
        `${MEMBER_SELECT}
            AND u.status IN (${statuses.map(() => '?').join(', ')})
            AND (? IS NULL OR u.term = ?)
            AND (? IS NULL OR u.track = ?)`,
        [...statuses, term, term, track, track],
      );
      const data = rows
        .map(listItemOf)
        .sort(
          (a, b) => TRACK_RANK[a.track] - TRACK_RANK[b.track] || a.name.localeCompare(b.name, 'ko'),
        );
      return { status: 200, data };
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/members/options',
    summary:
      'MEM-05 운영진 계정 생성용 회원 선택지. 운영진 계정이 없는 활동기수 회원 전체를 기수 → 부문 → 이름 순으로. HOST 계정이 있으면 admin_id. 운영진 계정 생성·삭제 권한이 필요하다(없으면 403)',
    handler: ({ db }) => {
      requireAny(db, 'ADMIN_ACCOUNT_CREATE_DELETE');
      const rows = queryAll<{
        id: number;
        name: string;
        name_suffix: string | null;
        term: number;
        track: Track;
        admin_id: number | null;
      }>(
        db,
        `SELECT u.id, u.name, u.name_suffix, u.term, u.track,
                (SELECT a.id FROM admin a WHERE a.member_id = u.id AND a.role = 'HOST') AS admin_id
           FROM member u
          WHERE u.deleted_at IS NULL AND u.status = 'ACTIVE'
            AND NOT EXISTS (SELECT 1 FROM admin a WHERE a.member_id = u.id AND a.role <> 'HOST')`,
      );
      const data: MemberOptionItem[] = rows.sort(byTermTrackName).map((row) => ({
        member_id: row.id,
        name: row.name,
        display_name: displayNameOfRow(row),
        term: row.term,
        track: row.track,
        admin_id: row.admin_id,
      }));
      return { status: 200, data };
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/members/withdrawn',
    summary:
      'MEM-06 탈동·미수료·제명 회원 목록. 기수 → 부문 → 이름 순으로 7명씩(page는 1부터). 범위를 넘은 쪽은 빈 members',
    handler: ({ db, query }) => {
      const page = withdrawnPageOf(query);
      const rows = queryAll<MemberRow>(
        db,
        `${MEMBER_SELECT} AND u.status IN (${WITHDRAWN_STATUSES.map(() => '?').join(', ')})`,
        [...WITHDRAWN_STATUSES],
      ).sort(byTermTrackName);
      const members: WithdrawnMemberItem[] = rows
        .slice((page - 1) * WITHDRAWN_PAGE_SIZE, page * WITHDRAWN_PAGE_SIZE)
        // 탈동·제명은 운영진 계정이 없어야 하므로(MEM-03) 운영진 필드를 주지 않는다.
        .map(withdrawnItemOf);
      const totalPages = Math.ceil(rows.length / WITHDRAWN_PAGE_SIZE);
      const data: WithdrawnMemberPage = {
        current_page: page,
        total_pages: totalPages,
        size: WITHDRAWN_PAGE_SIZE,
        current_size: members.length,
        total_size: rows.length,
        has_previous: page > 1,
        has_next: page < totalPages,
        members,
      };
      return { status: 200, data };
    },
  },
  {
    method: 'GET',
    pattern: '/api/v1/admin/members/:memberId',
    summary: 'MEM-07 동아리원 한 명(상태와 관계없이). 없거나 지운 회원은 404 MEMBER_NOT_FOUND',
    handler: ({ db, params }) => {
      const row = queryAll<MemberRow>(db, `${MEMBER_SELECT} AND u.id = ?`, [
        memberIdParam(params),
      ])[0];
      if (!row) throw new ApiError(404, 'MEMBER_NOT_FOUND', '해당 회원을 찾을 수 없습니다.');
      return { status: 200, data: listItemOf(row) };
    },
  },
  {
    method: 'POST',
    pattern: '/api/v1/admin/members',
    summary:
      'MEM-02 회원 등록. 201 { member_id }. 같은 기수·부문·이름의 회원이 있으면 출생연도로 구분값을 붙이고(정할 수 없으면 409 MEMBER_NAME_CONFLICT), 반기 명단에는 넣지 않는다',
    audit: {
      action: 'MEMBER_CREATE',
      targetType: 'USER',
      targets: (_request, result) => {
        const id = (result as { data?: { member_id?: unknown } } | undefined)?.data?.member_id;
        return typeof id === 'number' ? [String(id)] : [];
      },
    },
    handler: ({ db, body }) => {
      actorOf(db);
      const input = readMemberBody(body, CREATE_KEYS);
      const name = requiredText(input, 'name');
      const term = requiredTerm(input);
      const track = requiredTrack(input);
      const status = requiredStatus(input);
      const profile = profileOf(input, EMPTY_PROFILE);
      requireMemberWrite(db, status);
      execute(
        db,
        `INSERT INTO member (name, term, track, status, phone, email, birth_date, university, major)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, term, track, status, ...storedProfile(profile)],
      );
      const id = queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
      applyNameSuffix(db, { id, name, term, track, birthDate: profile.birthDate }, null, false);
      ensureMemberProfile(db, id, term, track, name);
      return { status: 201, data: { member_id: id } };
    },
  },
  {
    method: 'PATCH',
    pattern: '/api/v1/admin/members/:memberId',
    summary:
      'MEM-03 회원 수정(보낸 칸만, version 필수). 200 { member_id, version }. 바뀐 값이 없으면 version을 올리지 않는다. 활동 회원의 이름·기수·부문 409 MEMBER_IDENTITY_LOCKED, 상태 변경 409(MEMBER_HAS_OPERATOR_ADMIN·MEMBER_IS_GROUP_LEADER·MEMBER_HAS_ACTIVE_ADMIN), version 다름 409 OPTIMISTIC_LOCK_CONFLICT',
    audit: {
      action: 'MEMBER_UPDATE',
      targetType: 'USER',
      targets: ({ params }) => [params.memberId],
      detail: ({ body }) => ({
        fields: Object.keys(readBody(body)).filter((key) => key !== 'version'),
      }),
      compareTable: 'member',
    },
    handler: ({ db, params, body }) => {
      actorOf(db);
      const input = readMemberBody(body, UPDATE_KEYS);
      const version = requiredVersion(input);
      if (Object.keys(input).length === 1) throw invalid('바꿀 값이 없습니다.');
      // 백엔드처럼 형식 검사(400)를 회원 조회(404)·version 검사(409)보다 먼저 한다.
      if ('name' in input) requiredText(input, 'name');
      if ('term' in input) requiredTerm(input);
      if ('track' in input) requiredTrack(input);
      if ('status' in input) requiredStatus(input);
      profileOf(input, EMPTY_PROFILE);
      const member = findClubMember(db, memberIdParam(params));
      if (!member) throw new ApiError(404, 'MEMBER_NOT_FOUND', '해당 회원을 찾을 수 없습니다.');
      requireMemberWrite(
        db,
        member.status,
        'status' in input ? requiredStatus(input) : member.status,
      );
      const currentVersion = versionOf(db, member.id);
      if (currentVersion !== version) {
        throw new ApiError(
          409,
          'OPTIMISTIC_LOCK_CONFLICT',
          '다른 사용자가 먼저 수정했습니다. 최신 정보를 다시 불러와 주세요.',
        );
      }
      const next = {
        ...member,
        name: 'name' in input ? requiredText(input, 'name') : member.name,
        term: 'term' in input ? requiredTerm(input) : member.term,
        track: 'track' in input ? requiredTrack(input) : member.track,
        status: 'status' in input ? requiredStatus(input) : member.status,
        ...profileOf(input, member),
      };
      const identityChanged =
        next.name !== member.name || next.term !== member.term || next.track !== member.track;
      const birthDateChanged = next.birthDate !== member.birthDate;
      const changed =
        identityChanged ||
        next.status !== member.status ||
        PROFILE_KEYS.some((key) => next[key] !== member[key]);
      if (!changed) return { status: 200, data: { member_id: member.id, version } };
      if (identityChanged && member.status === 'ACTIVE') {
        throw new ApiError(
          409,
          'MEMBER_IDENTITY_LOCKED',
          '활동 중인 회원의 이름·기수·부문은 수정할 수 없습니다. 서비스운영팀에 정정을 요청해 주세요.',
        );
      }
      if (next.status !== member.status) checkStatusChange(member, next.status);
      if (identityChanged || birthDateChanged) {
        applyNameSuffix(db, next, nameSuffixOf(db, member.id), birthDateChanged);
      }
      updateClubMember(db, next);
      if (identityChanged) ensureMemberProfile(db, next.id, next.term, next.track, next.name);
      return { status: 200, data: { member_id: member.id, version: versionOf(db, member.id) } };
    },
  },
  {
    method: 'POST',
    pattern: '/api/v1/admin/members/completion',
    summary:
      'MEM-08 기수 일괄 수료. 그 기수의 활동(ACTIVE) 회원을 모두 수료로 바꾼다. 200 { term, completed_count }. 대상이 없으면 409 MEMBER_NO_ACTIVE_IN_TERM, 대상 중 운영진 계정(HOST 제외)이 있으면 409 MEMBER_HAS_OPERATOR_ADMIN으로 전체를 거부한다',
    audit: {
      action: 'MEMBER_COMPLETE',
      targetType: 'USER',
      targets: ({ db, body }) => {
        // 처리 함수보다 먼저 불리므로 여기서는 형식 오류를 내지 않는다(로그인 확인 401이 먼저다).
        const term = (body as { term?: unknown } | null | undefined)?.term;
        return typeof term === 'number' ? activeMemberIdsOf(db, term).map(String) : [];
      },
      detail: ({ body }) => ({ term: readBody(body).term }),
    },
    handler: ({ db, body }) => {
      actorOf(db);
      const term = requiredTerm(readMemberBody(body, ['term']));
      requireMemberWrite(db, 'ACTIVE');
      const targets = activeMemberIdsOf(db, term);
      if (targets.length === 0) {
        throw conflict('MEMBER_NO_ACTIVE_IN_TERM', '해당 기수에 활동 중인 회원이 없습니다.');
      }
      if (targets.some((id) => isOperator(db, id))) {
        throw conflict(
          'MEMBER_HAS_OPERATOR_ADMIN',
          '운영진 계정이 있는 회원은 수료/미수료로 변경할 수 없습니다. 운영진 계정을 먼저 삭제해 주세요.',
        );
      }
      execute(
        db,
        `UPDATE member SET status = 'COMPLETED', version = version + 1, updated_at = datetime('now')
          WHERE deleted_at IS NULL AND status = 'ACTIVE' AND term = ?`,
        [term],
      );
      return { status: 200, data: { term, completed_count: targets.length } };
    },
  },
  {
    method: 'DELETE',
    pattern: '/api/v1/admin/members/:memberId',
    summary:
      'MEM-04 잘못 등록한 회원 삭제(soft delete). 200 data null. 없거나 지운 회원 404 MEMBER_NOT_FOUND, 반기 등록이 있으면 409 MEMBER_HAS_ENROLLMENTS, 관리자 계정(HOST 포함)이 있으면 409 MEMBER_HAS_ADMIN_REFERENCES',
    audit: {
      action: 'MEMBER_DELETE',
      targetType: 'USER',
      targets: ({ params }) => [params.memberId],
    },
    handler: ({ db, params }) => {
      actorOf(db);
      const member = findClubMember(db, memberIdParam(params));
      if (!member) throw new ApiError(404, 'MEMBER_NOT_FOUND', '해당 회원을 찾을 수 없습니다.');
      requireMemberWrite(db, member.status);
      const hasEnrollment =
        queryAll(
          db,
          'SELECT 1 FROM member_enrollment WHERE member_id = ? AND deleted_at IS NULL LIMIT 1',
          [member.id],
        ).length > 0;
      if (hasEnrollment) {
        throw conflict(
          'MEMBER_HAS_ENROLLMENTS',
          '반기 등록이 있는 회원은 삭제할 수 없습니다. 출결 화면에서 반기 등록을 먼저 취소해 주세요.',
        );
      }
      // shortcut: 임시 DB는 계정을 지우면 행도 지워(ADMIN-05) 지운 계정의 참조는 막지 못한다. 계정을 soft delete로 바꿀 때 함께 막는다.
      if (queryAll(db, 'SELECT 1 FROM admin WHERE member_id = ?', [member.id]).length > 0) {
        throw conflict(
          'MEMBER_HAS_ADMIN_REFERENCES',
          '관리자 계정을 가진 적이 있는 회원은 삭제할 수 없습니다.',
        );
      }
      execute(db, "UPDATE member SET deleted_at = datetime('now') WHERE id = ?", [member.id]);
      return { status: 200, data: null };
    },
  },
];

/** 그 기수의 지우지 않은 활동(ACTIVE) 회원 id. 일괄 수료(MEM-08)의 대상이다. */
function activeMemberIdsOf(db: Database, term: number): number[] {
  return queryAll<{ id: number }>(
    db,
    "SELECT id FROM member WHERE deleted_at IS NULL AND status = 'ACTIVE' AND term = ? ORDER BY id",
    [term],
  ).map((row) => row.id);
}

// ---- MEM-02·03 요청 검사 (백엔드 MemberCreateRequest·MemberUpdateRequest·MemberService와 같은 기준) ----
// validate.ts의 optionalString(R8-3)은 null을 "보내지 않음"으로 보고 앞뒤 공백을 지워 받아, 명세의 "null은 지움,
// 공백만 있으면 400"과 다르다. 그래서 이 두 API는 여기서 검사한다. 다른 명세 API도 같은 기준이 필요해지면 validate.ts로 옮긴다.

const invalid = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);
const conflict = (code: string, message: string) => new ApiError(409, code, message);

type Profile = Pick<ClubMember, 'phone' | 'email' | 'birthDate' | 'university' | 'major'>;
const PROFILE_KEYS = ['phone', 'email', 'birthDate', 'university', 'major'] as const;
const EMPTY_PROFILE: Profile = { phone: '', email: '', birthDate: null, university: '', major: '' };
/** 요청 키(snake_case) → 길이 상한 */
const TEXT_LIMITS = { phone: 20, email: 255, university: 100, major: 100 } as const;
const CREATE_KEYS = ['name', 'term', 'track', 'status', 'birth_date', ...Object.keys(TEXT_LIMITS)];
const UPDATE_KEYS = ['version', ...CREATE_KEYS];
// R10-15 예외: inputFormat.ts의 validateEmail은 화면 기준이라 백엔드 @Email보다 엄격하다. 명세 API는 백엔드처럼
// "@ 앞뒤에 글자가 있는지"만 본다(화면은 계속 validateEmail로 먼저 막는다).
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+$/;

/** 모르는 키(parallel_track 등)는 400이다(백엔드 BaseRequest). */
function readMemberBody(body: unknown, allowed: readonly string[]): Body {
  const input = readBody(body);
  const unknown = Object.keys(input).find((key) => !allowed.includes(key));
  if (unknown) throw invalid(`알 수 없는 필드입니다: ${unknown}`);
  return input;
}

function requiredText(input: Body, key: 'name'): string {
  const value = input[key];
  if (typeof value !== 'string' || value.trim() === '')
    throw invalid(`${key}은 비어 있을 수 없습니다.`);
  if (value.length > 255) throw invalid(`${key}은 255자 이하여야 합니다.`);
  return value.trim();
}

function requiredTerm(input: Body): number {
  const term = input.term;
  if (typeof term !== 'number' || !Number.isInteger(term) || term < 1) {
    throw invalid('term은 1 이상이어야 합니다.');
  }
  return term;
}

function requiredTrack(input: Body): Track {
  const track = input.track;
  if (typeof track !== 'string' || !(TRACKS as readonly string[]).includes(track)) {
    throw invalid('track 값이 올바르지 않습니다.');
  }
  return track as Track;
}

function requiredStatus(input: Body): MemberStatusValue {
  const status = input.status;
  if (typeof status !== 'string' || !STATUSES.includes(status as MemberStatusValue)) {
    throw invalid('status 값이 올바르지 않습니다.');
  }
  return status as MemberStatusValue;
}

function requiredVersion(input: Body): number {
  const version = input.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    throw invalid('version은 필수입니다.');
  }
  return version;
}

/** 선택 칸. 키가 없으면 fallback, null이면 지운다. 공백만 있는 문자열·길이 초과는 400이다. */
function optionalText(input: Body, key: keyof typeof TEXT_LIMITS, fallback: string): string {
  if (!(key in input)) return fallback;
  const value = input[key];
  if (value === null) return '';
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalid(`${key}은 빈 문자열일 수 없습니다.`);
  }
  if (value.length > TEXT_LIMITS[key])
    throw invalid(`${key}은 ${TEXT_LIMITS[key]}자 이하여야 합니다.`);
  if (key === 'email' && !EMAIL_PATTERN.test(value))
    throw invalid('email 형식이 올바르지 않습니다.');
  return value;
}

/** 전화번호. 화면과 같이 하이픈·공백·점을 지우고 형식을 검사해 숫자만 저장한다(R10-18). */
function optionalPhone(input: Body, fallback: string): string {
  const text = optionalText(input, 'phone', fallback);
  if (!input.phone) return text;
  const phone = stripHyphens(text);
  const phoneError = validatePhone(phone);
  if (phoneError) throw new ApiError(400, 'INVALID_PHONE_FORMAT', phoneError);
  return phone;
}

function optionalBirthDate(input: Body, fallback: string | null): string | null {
  if (!('birth_date' in input)) return fallback;
  const value = input.birth_date;
  if (value === null) return null;
  if (typeof value !== 'string' || !isValidIsoDate(value)) {
    throw invalid('birth_date는 YYYY-MM-DD 형식의 실제 날짜여야 합니다.');
  }
  return value;
}

function profileOf(input: Body, base: Profile): Profile {
  return {
    phone: optionalPhone(input, base.phone),
    email: optionalText(input, 'email', base.email),
    birthDate: optionalBirthDate(input, base.birthDate),
    university: optionalText(input, 'university', base.university),
    major: optionalText(input, 'major', base.major),
  };
}

/** 임시 DB는 문자 칸을 NOT NULL ''로 두므로 지운 값은 ''로 넣는다(목록 API는 ''를 null로 준다). */
const storedProfile = (profile: Profile) => [
  profile.phone,
  profile.email,
  profile.birthDate,
  profile.university,
  profile.major,
];

function versionOf(db: Database, memberId: number): number {
  return queryAll<{ version: number }>(db, 'SELECT version FROM member WHERE id = ?', [memberId])[0]
    .version;
}

/** 상태를 바꿀 때 막는 경우(백엔드 checkStatusChange). 운영진은 admin 행이 있는 HOST가 아닌 계정이다. */
function checkStatusChange(member: StoredClubMember, after: MemberStatusValue): void {
  if ((after === 'COMPLETED' || after === 'NOT_COMPLETED') && member.operatorTeam) {
    throw conflict(
      'MEMBER_HAS_OPERATOR_ADMIN',
      '운영진 계정이 있는 회원은 수료/미수료로 변경할 수 없습니다. 운영진 계정을 먼저 삭제해 주세요.',
    );
  }
  if (after === 'WITHDRAWN' || after === 'EXPELLED') {
    if (member.leaderTeams) {
      throw conflict(
        'MEMBER_IS_GROUP_LEADER',
        '현재 그룹 리더인 회원은 탈퇴/제명으로 변경할 수 없습니다. 출결 화면에서 리더를 먼저 변경해 주세요.',
      );
    }
    if (member.operatorTeam || member.hostUsernames) {
      throw conflict(
        'MEMBER_HAS_ACTIVE_ADMIN',
        '운영진 또는 HOST 계정이 있는 회원은 탈퇴/제명으로 변경할 수 없습니다. 계정을 먼저 삭제해 주세요.',
      );
    }
  }
}

/**
 * 동명이인 구분값을 정해 저장한다. 구분값이 없던 동명이인에게도 붙인다. 정할 수 없으면 409 MEMBER_NAME_CONFLICT다.
 * 회원 행을 쓴 뒤 불러도 된다: 임시 API는 요청 하나를 트랜잭션으로 묶어 오류가 나면 모두 되돌린다.
 */
export function applyNameSuffix(
  db: Database,
  member: Pick<ClubMember, 'id' | 'name' | 'term' | 'track' | 'birthDate'>,
  currentSuffix: string | null,
  birthDateChanged: boolean,
): void {
  try {
    const result = resolveNameSuffix(
      currentSuffix,
      member.birthDate,
      birthDateChanged,
      sameNameMembers(db, member),
    );
    saveNameSuffix(db, member.id, result);
  } catch (error) {
    if (!(error instanceof NameSuffixConflict)) throw error;
    throw conflict(
      'MEMBER_NAME_CONFLICT',
      '같은 기수·부문에 이름이 같은 회원이 있어 구분할 수 없습니다. 생년월일을 확인해 주세요.',
    );
  }
}
