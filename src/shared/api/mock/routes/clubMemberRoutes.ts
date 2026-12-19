/**
 * 동아리원 관리 API. 동아리원 한 명은 임시 DB users 테이블의 한 행이며,
 * 추가·수정 시 그 기수·부문의 활동 명단(members) 행이 없으면 함께 만든다.
 * 새 기수는 보통 서류 평가의 합격자 부원 등록으로 들어오고, 추가 API는 그 밖의 사람(예: 예전 수료 기수)을 넣을 때 쓴다.
 * 탈동은 정보 수정(PATCH)에서 활동 상태를 WITHDRAWN으로 바꾸는 것이다. 로그인 계정이 있는 사람(운영진·HOST)과
 * 현재 반기 팀장은 먼저 해지해야 탈동할 수 있다(409).
 * 삭제(DELETE)는 잘못 등록한 회원을 지우는 soft delete다. 팀에서 활동한 기록이 있거나 계정이 있으면 409다.
 */
import type { Database } from 'sql.js';

import {
  findClubMember,
  insertClubMember,
  isOperator,
  listClubMembers,
  listClubMembersByTerm,
  listClubMemberTerms,
  nameSuffixOf,
  updateClubMember,
  deleteClubMember,
  hasActivityRecords,
} from '@/entities/club-member/api/clubMemberRepository';
import {
  CLUB_MEMBER_PAGED_STATUSES,
  CLUB_MEMBER_ROLES,
  CLUB_MEMBER_STATUSES,
  type ClubMember,
  type ClubMemberRole,
  type ClubMemberTermPage,
  type ClubMemberTermScope,
  isIdentityLockedStatus,
} from '@/entities/club-member/model/types';
import {
  withdrawBlockMessageOf,
  withdrawBlocksOf,
} from '@/entities/club-member/model/withdrawBlock';
import { addToCurrentSemester } from '@/entities/user/api/usersRepository';
import { ensureMemberProfile } from '@/entities/study-team/api/teamRepository';
import { isoOfLocalDate } from '@/shared/lib/calendar';
import { isValidIsoDate } from '@/shared/lib/date';
import { validateEmail, validatePhone } from '@/shared/lib/inputFormat';
import { TRACKS, type Track } from '@/entities/track/model/track';

import { notFound } from '../queries';
import { ApiError, type MockRoute } from '../router';
import { applyNameSuffix } from './memberRoutes';
import {
  type Body,
  oneOf,
  optionalNumber,
  optionalString,
  parsePositiveInt,
  readBody,
  requiredString,
} from '../validate';

const badRequest = (message: string) => new ApiError(400, 'INVALID_INPUT_VALUE', message);

function findMember(db: Database, memberId: string): ClubMember {
  const member = findClubMember(db, memberId);
  if (!member) throw notFound('동아리원을 찾을 수 없습니다.');
  return member;
}

/**
 * 수정 요청의 역할. 대표(PRESIDENT)는 따로 정하므로 그대로 받는다.
 * 운영진(OPERATOR)인지는 운영진 계정(admin 행)이 정하므로, 그 밖의 값은 admin 행과 맞을 때만 받는다(아니면 400).
 * 운영진으로 정하거나 빼는 것은 운영진 지정 API(PUT /admin/operators/:userId)로 한다.
 */
function roleOf(db: Database, base: ClubMember, body: Body): ClubMemberRole {
  const requested = oneOf(optionalString(body, 'role'), CLUB_MEMBER_ROLES, 'role');
  if (requested === undefined || requested === 'PRESIDENT') return requested ?? base.role;
  const derived: ClubMemberRole = isOperator(db, base.id) ? 'OPERATOR' : 'MEMBER';
  if (requested !== derived) {
    throw new ApiError(
      400,
      'ROLE_FOLLOWS_OPERATOR',
      '운영진 여부는 운영진 지정으로만 바꿀 수 있습니다.',
    );
  }
  return derived;
}

/** 생년월일. 키가 없으면 fallback, null이면 지운다. 실제 있는 날짜(YYYY-MM-DD)가 아니거나 오늘 뒤면 400(빈 문자열도 400). */
function birthDateOf(body: Body, fallback: string | null): string | null {
  if (!('birthDate' in body)) return fallback;
  const value = optionalString(body, 'birthDate');
  if (value === undefined) return null;
  // Date.parse는 2026-02-30 같은 없는 날을 다음 달로 넘겨 받아 주므로 날짜를 되짚어 확인한다.
  if (!isValidIsoDate(value)) {
    throw badRequest('birthDate 값은 YYYY-MM-DD 형식의 실제 날짜여야 합니다.');
  }
  if (value > isoOfLocalDate(new Date())) {
    throw badRequest('birthDate는 오늘 이후일 수 없습니다.');
  }
  return value;
}

/** 병행 부문. 키가 없으면 fallback, null이면 지운다. */
function parallelTrackOf(body: Body, fallback: Track | null): Track | null {
  if (!('parallelTrack' in body)) return fallback;
  return oneOf(optionalString(body, 'parallelTrack'), TRACKS, 'parallelTrack') ?? null;
}

/**
 * 본문에 있는 값만 기존 동아리원 위에 덮어쓴다. 없는 키는 기존 값을 유지한다.
 * 탈동(WITHDRAWN)로 바꾸면 운영진·HOST 계정·현재 반기 팀장인지 확인해, 걸리면 먼저 해지하라는 안내와 함께 409다.
 */
function applyMemberBody(db: Database, base: ClubMember, body: Body): ClubMember {
  const text = (key: string) => optionalString(body, key);
  const status = oneOf(text('status'), CLUB_MEMBER_STATUSES, 'status') ?? base.status;
  if (status === 'WITHDRAWN' && base.status !== 'WITHDRAWN') {
    // 로그인 계정(운영진·HOST)이 있거나 현재 반기 팀장이면 먼저 해지해야 한다. 사유를 모두 모아 알린다.
    const blocks = withdrawBlocksOf(base);
    const message = withdrawBlockMessageOf(base.name, blocks);
    if (message) throw new ApiError(409, blocks[0].code, message);
  }
  // 활동 중인 회원의 이름·기수·부문은 서류 평가 범위와 이어져 있어 화면에서 고치지 않는다(백엔드 협의 2026-11-05).
  // 고쳐야 하면 DB에서 직접 고친다.
  // shortcut: 활동 → 수료로 바꿔 저장한 뒤 고치고 다시 활동으로 되돌리면 막지 못한다(상태 이력이 없다),
  // 백엔드가 변경 이력을 남기면 이력 기준으로 막는다.
  if (isIdentityLockedStatus(base.status) || isIdentityLockedStatus(status)) {
    const changed = [
      text('name') !== undefined && text('name') !== base.name,
      optionalNumber(body, 'term') !== undefined && optionalNumber(body, 'term') !== base.term,
      text('track') !== undefined && text('track') !== base.track,
    ].some(Boolean);
    if (changed) {
      throw new ApiError(
        400,
        'ACTIVE_MEMBER_IDENTITY_LOCKED',
        '활동 중인 회원의 이름·기수·부문은 고칠 수 없습니다.',
      );
    }
  }
  return {
    ...base,
    name: text('name') ?? base.name,
    email: text('email') ?? base.email,
    phone: text('phone') ?? base.phone,
    university: text('university') ?? base.university,
    major: text('major') ?? base.major,
    term: optionalNumber(body, 'term') ?? base.term,
    track: oneOf(text('track'), TRACKS, 'track') ?? base.track,
    parallelTrack: parallelTrackOf(body, base.parallelTrack),
    birthDate: birthDateOf(body, base.birthDate),
    status,
    role: roleOf(db, base, body),
  };
}

/** 추가할 때의 활동 상태. 없으면 활동기수다. 처음부터 탈동으로 만들 수는 없다. */
function newMemberStatusOf(body: Body): ClubMember['status'] {
  const status = oneOf(optionalString(body, 'status'), CLUB_MEMBER_STATUSES, 'status') ?? 'ACTIVE';
  if (status === 'WITHDRAWN') {
    throw new ApiError(
      400,
      'CANNOT_CREATE_WITHDRAWN',
      '탈동한 상태로는 동아리원을 추가할 수 없습니다.',
    );
  }
  return status;
}

/** 추가 요청을 동아리원 한 명으로 만든다. 활동 상태를 보내지 않으면 활동(ACTIVE)이다. */
function newMemberOf(body: Body): ClubMember {
  const term = optionalNumber(body, 'term');
  if (term === undefined || !Number.isInteger(term) || term <= 0) {
    throw badRequest('term 값은 1 이상의 정수여야 합니다.');
  }
  const track = oneOf(requiredString(body, 'track'), TRACKS, 'track');
  if (!track) throw badRequest('track 값이 필요합니다.');
  return {
    id: `u_${term}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: (optionalString(body, 'name') ?? '').trim(),
    email: (optionalString(body, 'email') ?? '').trim(),
    phone: (optionalString(body, 'phone') ?? '').trim(),
    university: (optionalString(body, 'university') ?? '').trim(),
    major: (optionalString(body, 'major') ?? '').trim(),
    term,
    track,
    parallelTrack: parallelTrackOf(body, null),
    birthDate: birthDateOf(body, null),
    status: newMemberStatusOf(body),
    role: 'MEMBER',
    operatorTeam: null,
    leaderTeams: null,
    hostUsernames: null,
    version: 0,
    nameSuffix: null,
  };
}

/** 저장 전에 화면의 필수 항목과 같은 기준으로 확인한다. 동명이인은 막지 않고 저장한 뒤 구분값을 붙인다(applyNameSuffix). */
function validateMember(member: ClubMember): void {
  if (!member.name) throw badRequest('name 값이 필요합니다.');
  // 오류 코드는 백엔드 ErrorCode와 같다. 전화번호는 하이픈 없는 숫자만 저장한다(INVALID_PHONE_FORMAT).
  if (!member.email) throw badRequest('email 값이 필요합니다.');
  const emailError = validateEmail(member.email);
  if (emailError) throw new ApiError(400, 'INVALID_EMAIL_FORMAT', emailError);
  if (!member.phone) throw badRequest('phone 값이 필요합니다.');
  const phoneError = validatePhone(member.phone);
  if (phoneError) throw new ApiError(400, 'INVALID_PHONE_FORMAT', phoneError);
  if (member.parallelTrack === member.track) {
    throw badRequest('병행 부문은 부문과 달라야 합니다.');
  }
}

/**
 * 활동기수·수료기수 목록과 부문 명단의 한 페이지(한 기수). status·track 중 하나는 있어야 한다.
 * status가 없으면 활동·수료인 사람(탈동 제외)이다. term이 없으면 조건에 맞는 가장 최근 기수를 준다.
 * 보낸 기수에 조건에 맞는 사람이 없어도 오류가 아니라 빈 페이지다(탈동 처리 직후 빈 페이지가 될 수 있다).
 */
function termPageOf(db: Database, query: URLSearchParams): ClubMemberTermPage {
  const status = oneOf(query.get('status') ?? undefined, CLUB_MEMBER_PAGED_STATUSES, 'status');
  const track = oneOf(query.get('track') ?? undefined, TRACKS, 'track');
  if (!status && !track) throw badRequest('status 또는 track 값이 필요합니다.');
  const requestedTerm = parsePositiveInt(query.get('term'), 'term');
  const scope: ClubMemberTermScope = { status, track };
  const terms = listClubMemberTerms(db, scope);
  const term = requestedTerm ?? terms[0] ?? null;
  const members = term === null ? [] : listClubMembersByTerm(db, scope, term);
  return { status: status ?? null, track: track ?? null, term, terms, members };
}

export const clubMemberRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: '/api/v1/club-members',
    summary:
      '동아리원 전체 목록(활동 상태 → 부문 → 이름 순, 탈동은 최신 기수부터). 검색·필터는 화면에서 하고, 화면은 정렬하지 않는다',
    handler: ({ db }) => listClubMembers(db),
  },
  {
    method: 'GET',
    pattern: '/api/v1/club-members/by-term',
    summary:
      '활동기수·수료기수 목록과 부문 명단을 기수 하나씩 읽는다(status·track 중 하나 필수, status 없으면 활동·수료, term 없으면 가장 최근 기수). 활동 상태 → 부문 → 이름 순',
    handler: ({ db, query }) => termPageOf(db, query),
  },
  {
    method: 'POST',
    pattern: '/api/v1/club-members',
    summary:
      '동아리원 추가(합격자 부원 등록을 거치지 않은 사람, 예: 예전 수료 기수). 역할은 일반 회원으로 시작한다',
    handler: ({ db, body }) => {
      const member = newMemberOf(readBody(body));
      validateMember(member);
      insertClubMember(db, member);
      applyNameSuffix(db, member, null, false);
      ensureMemberProfile(db, member.id, member.term, member.track, member.name);
      // 활동 회원은 현재 반기 명단에도 넣어 스터디·팀 생성 창에서 고를 수 있게 한다.
      addToCurrentSemester(db, member.id);
      return findMember(db, member.id);
    },
  },
  {
    method: 'PATCH',
    pattern: '/api/v1/club-members/:memberId',
    summary:
      '동아리원 정보 수정(보낸 값만 바뀐다). 탈동으로 바꿀 때 운영진·HOST 계정이 있거나 현재 반기 팀장이면 409, role은 PRESIDENT이거나 운영진 계정 여부와 맞을 때만 받는다(아니면 400 ROLE_FOLLOWS_OPERATOR)',
    handler: ({ db, params, body }) => {
      const current = findMember(db, params.memberId);
      const member = applyMemberBody(db, current, readBody(body));
      validateMember(member);
      const birthDateChanged = member.birthDate !== current.birthDate;
      const identityChanged =
        member.name !== current.name ||
        member.term !== current.term ||
        member.track !== current.track;
      if (identityChanged || birthDateChanged) {
        applyNameSuffix(db, member, nameSuffixOf(db, member.id), birthDateChanged);
      }
      updateClubMember(db, member);
      ensureMemberProfile(db, member.id, member.term, member.track, member.name);
      // 수료에서 활동으로 되돌린 회원도 현재 반기 명단에 넣는다.
      addToCurrentSemester(db, member.id);
      return findMember(db, member.id);
    },
  },
  {
    method: 'DELETE',
    pattern: '/api/v1/club-members/:memberId',
    summary:
      '잘못 등록한 동아리원 삭제(soft delete, 행은 남기고 목록에서 뺀다). 팀원·팀장으로 활동한 기록이 있으면 409 MEMBER_HAS_ENROLLMENTS(반기 명단만 있으면 그 행과 함께 지운다), 운영진·HOST 계정이 있으면 409(MEMBER_IS_OPERATOR·MEMBER_HAS_HOST_ACCOUNT). 활동한 사람은 삭제가 아니라 활동 상태를 탈동으로 바꾼다',
    handler: ({ db, params }) => {
      const member = findMember(db, params.memberId);
      if (member.operatorTeam) {
        throw new ApiError(
          409,
          'MEMBER_IS_OPERATOR',
          `${member.name}님은 운영진(${member.operatorTeam})입니다. 권한 관리에서 운영진 계정을 먼저 지워 주세요.`,
        );
      }
      if (member.hostUsernames) {
        throw new ApiError(
          409,
          'MEMBER_HAS_HOST_ACCOUNT',
          `${member.name}님은 HOST 계정(${member.hostUsernames})이 있습니다. 출결의 그룹 계정 관리에서 계정을 먼저 지워 주세요.`,
        );
      }
      if (hasActivityRecords(db, member.id)) {
        throw new ApiError(
          409,
          'MEMBER_HAS_ENROLLMENTS',
          `${member.name}님은 팀에서 활동한 기록이 있어 지울 수 없습니다. 활동한 사람은 활동 상태를 탈동으로 바꿔 주세요.`,
        );
      }
      deleteClubMember(db, member.id);
      return undefined;
    },
  },
];
