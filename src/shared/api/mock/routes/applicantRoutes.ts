/**
 * 지원자와 서류 평가(REC-ADMIN-13~20), 합격자 부원 등록(USER-ADMIN-01) API.
 * 경로, 응답 키, 오류 코드, 검사 순서는 backend-docs 명세를 따르고 응답은 { status, data }로 감싼다.
 * 전체 부문 권한(EVALUATION_ALL_TRACK_WRITE)이 없으면 목록은 본인 부문만 주고, 다른 부문 지원서는 403이다.
 */
import { positiveIntOf } from '@/shared/lib/inputFormat';
import type { Database } from 'sql.js';

import {
  findAdminRow,
  listAdminRows,
  type AdminRow,
} from '@/entities/admin-account/api/adminAccountRepository';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import {
  findApplicant,
  findApplicationOfMember,
  findEvaluation,
  findMemberIdOfAccount,
  findMemberType,
  findSubmittedApplication,
  insertMemberFromApplication,
  listAnswers,
  listApplicantEvaluations,
  listApplicants,
  listEvaluationRows,
  saveEvaluation,
  updateFinalDecision,
  type ApplicantKey,
  type EvaluationRow,
} from '@/entities/recruitment/api/applicantRepository';
import { findRecruitmentValues } from '@/entities/recruitment/api/recruitmentRepository';
import type {
  ApplicantAnswersResponse,
  ApplicantEvaluationSummaryDto,
  ApplicantEvaluatorsResponse,
  ApplicantSummaryDto,
  EvaluationDecision,
  FinalDecisionResponse,
  InterviewQuestionsResponse,
  MyEvaluationDto,
  PromoteUsersResponse,
} from '@/entities/recruitment/model/applicantDto';
import { ensureMemberProfile } from '@/entities/study-team/api/teamRepository';
import type { Track } from '@/entities/track/model/track';

import { ApiError, type MockRequest, type MockRoute } from '../router';
import { inTransaction } from '@/shared/db/createDatabase';
import {
  oneOf,
  optionalNumber,
  parsePositiveInt,
  positiveIntArray,
  readBody,
  requiredString,
  type Body,
} from '../validate';
import { hasPermission, requireAny } from './adminAccountRoutes';
import { applyNameSuffix } from './memberRoutes';

const BASE = '/api/v1/admin/recruitment';
const OWN_TRACK = 'EVALUATION_OWN_TRACK_WRITE';
const ALL_TRACKS = 'EVALUATION_ALL_TRACK_WRITE';
const DECISIONS: readonly EvaluationDecision[] = ['PASS', 'HOLD', 'FAIL', 'PENDING'];
const MAX_SCORE = 10;

const invalidInput = (message = '입력값이 올바르지 않습니다.') =>
  new ApiError(400, 'INVALID_INPUT_VALUE', message);

const ok = <T>(data: T) => ({ status: 200, data });

/** 경로의 id. 숫자가 아니면 400이다. */
const idOf = (value: string | undefined, key: string): number => parsePositiveInt(value, key) ?? 0;

/** 목록에서 볼 부문. 전체 부문 권한이 있으면 null(모두)이다. */
const visibleTrackOf = (db: Database, actor: AdminRow): string | null =>
  hasPermission(db, actor, ALL_TRACKS) ? null : actor.track;

function requireRecruitment(db: Database, value: string | undefined): number {
  const id = idOf(value, 'recruitmentId');
  if (!findRecruitmentValues(db, id)) {
    throw new ApiError(404, 'RECRUITMENT_NOT_FOUND', '해당 모집 공고를 찾을 수 없습니다.');
  }
  return id;
}

function requireApplicant(db: Database, value: string | undefined): ApplicantKey {
  const applicant = findApplicant(db, idOf(value, 'applicantId'));
  if (!applicant) throw new ApiError(404, 'APPLICATION_NOT_FOUND', '지원서를 찾을 수 없습니다.');
  return applicant;
}

function requireTrack(db: Database, actor: AdminRow, applicant: ApplicantKey): void {
  const track = visibleTrackOf(db, actor);
  if (track !== null && track !== applicant.track) {
    throw new ApiError(403, 'ACCESS_DENIED', '해당 리소스에 접근할 권한이 없습니다.');
  }
}

/** 지원서 조회의 공통 확인: 평가 권한(403) → 지원서 있음(404) → 부문(403). */
function readableApplicant({ db, params }: MockRequest): {
  actor: AdminRow;
  applicant: ApplicantKey;
} {
  const actor = requireAny(db, OWN_TRACK, ALL_TRACKS);
  const applicant = requireApplicant(db, params.applicantId);
  requireTrack(db, actor, applicant);
  return { actor, applicant };
}

/** 글을 보낸 그대로 읽는다. 보내지 않았거나 null이면 null이다. */
function textOf(body: Body, key: string): string | null {
  const value = body[key] ?? null;
  if (value !== null && typeof value !== 'string') {
    throw invalidInput(`${key} 값은 문자열이어야 합니다.`);
  }
  return value;
}

const decisionOf = (body: Body, key: string): EvaluationDecision =>
  oneOf(requiredString(body, key), DECISIONS, key) as EvaluationDecision;

/**
 * 지원서의 평가자와 그 평가. 이 지원서를 평가할 수 있는 운영진 전원에, 지금은 권한이 없어도 이미 평가한 계정을 더한다.
 * 이름순이고, 이름이 같으면 계정 id 순이다.
 */
function evaluatorsOf(
  db: Database,
  applicant: ApplicantKey,
): { admin_id: number; name: string; track: Track; evaluation: EvaluationRow | undefined }[] {
  const evaluations = new Map(
    listEvaluationRows(db, applicant.id).map((row) => [row.admin_id, row]),
  );
  const allowed = listAdminRows(db).filter(
    (row) =>
      hasPermission(db, row, ALL_TRACKS) ||
      (row.track === applicant.track && hasPermission(db, row, OWN_TRACK)),
  );
  const allowedIds = new Set(allowed.map((row) => row.id));
  const others = [...evaluations.keys()]
    .filter((id) => !allowedIds.has(id))
    .flatMap((id) => findAdminRow(db, id) ?? []);
  return [...allowed, ...others]
    .map((row) => ({
      admin_id: row.id,
      name: displayNameOf(row.name, row.name_suffix),
      track: row.track as Track,
      evaluation: evaluations.get(row.id),
    }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.admin_id - b.admin_id));
}

/** 한 사람을 부원으로 등록한다. 등록하지 못하면 사유 코드를 돌려준다. */
function promote(db: Database, userId: number): string | null {
  const memberType = findMemberType(db, userId);
  if (memberType === undefined) return 'USER_NOT_FOUND';
  if (memberType === 'MEMBER') return 'ALREADY_MEMBER';
  const application = findSubmittedApplication(db, userId);
  if (!application) return 'APPLICATION_NOT_FOUND';
  if (application.final_decision !== 'PASS') return 'APPLICANT_NOT_PASSED';
  const { name, term, track, birth_date } = application;
  const id = insertMemberFromApplication(db, application.id);
  applyNameSuffix(db, { id, name, term, track, birthDate: birth_date }, null, false);
  ensureMemberProfile(db, id, term, track, name);
  return null;
}

/** 사람마다 따로 처리한다(USER-ADMIN-01). 한 사람이 도중에 실패해도 그 사람만 되돌리고 실패 목록에 넣는다. */
function promoteAlone(db: Database, userId: number): string | null {
  try {
    return inTransaction(db, () => promote(db, userId));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return error.code;
  }
}

/** 요청한 계정 중 실제로 등록된 사람의 회원 id(감사 기록의 USER 대상은 member.id다). 처리 전에는 결과가 없어 빈 목록이다. */
function promotedIds({ db, body }: MockRequest, result: unknown): string[] {
  const failed = (result as { data?: PromoteUsersResponse } | undefined)?.data?.failed_user_ids;
  if (!failed) return [];
  const failedIds = new Set(failed.map((item) => item.user_id));
  return positiveIntArray(readBody(body), 'user_ids')
    .filter((id) => !failedIds.has(id))
    .flatMap((id) => findMemberIdOfAccount(db, id) ?? [])
    .map(String);
}

export const applicantRoutes: MockRoute[] = [
  {
    method: 'GET',
    pattern: `${BASE}/:recruitmentId/applicants`,
    summary:
      'REC-ADMIN-13 한 공고의 지원자 전체(임시저장 포함). 제출일 최신순이고 제출하지 않은 지원서는 맨 뒤. 없는 공고 404',
    handler: ({ db, params }): { status: number; data: ApplicantSummaryDto[] } => {
      const actor = requireAny(db, OWN_TRACK, ALL_TRACKS);
      const recruitmentId = requireRecruitment(db, params.recruitmentId);
      return ok(listApplicants(db, recruitmentId, visibleTrackOf(db, actor)));
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/:recruitmentId/applicants/evaluations`,
    summary:
      'REC-ADMIN-14 한 공고의 제출 완료 지원자별 평가 집계, 최종 판정, 내 판정. 최종 합불 조회 권한도 필요하다. 이미 부원인지(is_promoted_to_member)는 명세에 없는 임시 값이다',
    handler: ({ db, params }): { status: number; data: ApplicantEvaluationSummaryDto[] } => {
      const actor = requireAny(db, OWN_TRACK, ALL_TRACKS);
      requireAny(db, 'FINAL_DECISION_READ');
      const recruitmentId = requireRecruitment(db, params.recruitmentId);
      return ok(listApplicantEvaluations(db, recruitmentId, visibleTrackOf(db, actor), actor.id));
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/applicants/:applicantId/evaluations`,
    summary: 'REC-ADMIN-15 평가자별 평가. 평가하지 않은 평가자는 판정, 점수, 의견이 null이다',
    handler: (request): { status: number; data: ApplicantEvaluatorsResponse } => {
      const { applicant } = readableApplicant(request);
      return ok({
        applicant_id: applicant.id,
        evaluations: evaluatorsOf(request.db, applicant).map(({ evaluation, ...evaluator }) => ({
          ...evaluator,
          decision: evaluation?.decision ?? null,
          score: evaluation?.score ?? null,
          memo: evaluation?.memo ?? null,
        })),
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/applicants/:applicantId/evaluations/me`,
    summary: 'REC-ADMIN-16 내 평가. 아직 평가하지 않았으면 data가 null이다',
    handler: (request): { status: number; data: MyEvaluationDto | null } => {
      const { actor, applicant } = readableApplicant(request);
      return ok(findEvaluation(request.db, applicant.id, actor.id));
    },
  },
  {
    method: 'PUT',
    pattern: `${BASE}/applicants/:applicantId/evaluations/me`,
    summary:
      'REC-ADMIN-17 내 평가 저장 { decision, score?, memo?, interview_question? }. 보내지 않은 값은 null로 덮어쓴다. 점수는 1~10, 임시저장 지원서는 400',
    // 다시 고칠 수 있는 개인 입력이라 남기지 않는다(기록 대상은 docs/spec/04-evaluation.md 4.5절).
    audit: null,
    handler: ({ db, params, body }): { status: number; data: MyEvaluationDto | null } => {
      const actor = requireAny(db, OWN_TRACK, ALL_TRACKS);
      const input = readBody(body);
      const score = optionalNumber(input, 'score') ?? null;
      if (score !== null && score > MAX_SCORE) throw invalidInput();
      const values = {
        decision: decisionOf(input, 'decision'),
        score,
        memo: textOf(input, 'memo'),
        interview_question: textOf(input, 'interview_question'),
      };
      const applicant = requireApplicant(db, params.applicantId);
      if (applicant.status !== 'SUBMITTED') throw invalidInput();
      requireTrack(db, actor, applicant);
      saveEvaluation(db, applicant.id, actor.id, values);
      return ok(findEvaluation(db, applicant.id, actor.id));
    },
  },
  {
    method: 'PATCH',
    pattern: `${BASE}/applicants/:applicantId/final-decision`,
    summary:
      'REC-ADMIN-18 최종 판정 변경 { final_decision }. 부문과 상관없이 최종 합불 권한만 본다. 임시저장 지원서는 400',
    audit: {
      action: 'DECISION_CONFIRM',
      targetType: 'APPLICATION',
      targets: ({ params }) => {
        return positiveIntOf(params.applicantId) === null ? [] : [params.applicantId];
      },
      compareTable: 'applicants',
    },
    handler: ({ db, params, body }): { status: number; data: FinalDecisionResponse } => {
      requireAny(db, 'FINAL_DECISION_WRITE');
      const decision = decisionOf(readBody(body), 'final_decision');
      const applicant = requireApplicant(db, params.applicantId);
      if (applicant.status !== 'SUBMITTED') throw invalidInput();
      updateFinalDecision(db, applicant.id, decision);
      return ok({ applicant_id: applicant.id, final_decision: decision });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/applicants/:applicantId/interview-questions`,
    summary: 'REC-ADMIN-19 평가자별 면접 질문. 평가자 목록은 REC-ADMIN-15와 같다',
    handler: (request): { status: number; data: InterviewQuestionsResponse } => {
      const { applicant } = readableApplicant(request);
      return ok({
        applicant_id: applicant.id,
        interview_questions: evaluatorsOf(request.db, applicant).map(
          ({ evaluation, ...evaluator }) => ({
            ...evaluator,
            interview_question: evaluation?.interview_question ?? null,
          }),
        ),
      });
    },
  },
  {
    method: 'GET',
    pattern: `${BASE}/applicants/:applicantId/answers`,
    summary:
      'REC-ADMIN-20 지원서 답변. 답한 문항만 순서 번호 순. 질문의 {Track}은 부문 이름으로 바꿔 준다',
    handler: (request): { status: number; data: ApplicantAnswersResponse } => {
      const { applicant } = readableApplicant(request);
      return ok({
        applicant_id: applicant.id,
        answers: listAnswers(request.db, applicant.id, applicant.track),
      });
    },
  },
  {
    method: 'PATCH',
    pattern: '/api/v1/admin/users/promote',
    summary:
      'USER-ADMIN-01 합격자 부원 등록 { user_ids }. 사람마다 따로 처리하고 실패한 사람만 failed_user_ids로 준다. 빈 목록은 400',
    audit: {
      action: 'PROMOTION',
      targetType: 'USER',
      targets: promotedIds,
      detail: ({ db }, { targetIds }) => {
        const applications = targetIds.flatMap(
          (id) => findApplicationOfMember(db, Number(id)) ?? [],
        );
        return {
          applicationIds: applications.map((item) => item.id),
          term: applications[0]?.term ?? null,
        };
      },
    },
    handler: ({ db, body }): { status: number; data: PromoteUsersResponse } => {
      requireAny(db, 'MEMBER_PROMOTION_WRITE');
      const userIds = positiveIntArray(readBody(body), 'user_ids');
      if (userIds.length === 0) throw invalidInput('승격할 유저 ID 목록을 입력해주세요.');
      return ok({
        failed_user_ids: userIds.flatMap((user_id) => {
          const error_code = promoteAlone(db, user_id);
          return error_code ? [{ user_id, error_code }] : [];
        }),
      });
    },
  },
];
