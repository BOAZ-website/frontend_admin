/**
 * 임시 DB의 지원서(applicants), 답변(applicant_answer), 서류 평가(applicant_eval) 테이블을 읽고 쓰는 함수.
 * 임시 API(shared/api/mock/routes/applicantRoutes.ts)만 부른다.
 */
import type { Database } from 'sql.js';

import { getTrackLabel, type Track } from '@/entities/track/model/track';
import { execute, queryAll } from '@/shared/db/createDatabase';

import type {
  ApplicantAnswerDto,
  ApplicantEvaluationSummaryDto,
  ApplicantSummaryDto,
  EvaluationDecision,
  MyEvaluationDto,
} from '../model/applicantDto';

/** 저장된 지원서 행. JSON과 0·1로 저장한 열은 아직 바꾸지 않은 값이다. */
interface ApplicantRow
  extends
    Record<string, unknown>,
    Omit<
      ApplicantSummaryDto,
      | 'track'
      | 'name'
      | 'email'
      | 'phone'
      | 'university'
      | 'minor_double_major'
      | 'grad_school_plan'
    >,
    // 임시 DB에서 NOT NULL인 열.
    Pick<ApplicantEvaluationSummaryDto, 'track' | 'name' | 'email' | 'phone' | 'university'> {
  minor_double_major: string;
  grad_school_plan: number;
}

interface ApplicantEvaluationRow
  extends ApplicantRow, Omit<ApplicantEvaluationSummaryDto, keyof ApplicantSummaryDto> {
  is_member: number;
}

/** 평가 한 줄. 평가자의 이름과 부문은 계정에서 읽는다. */
export interface EvaluationRow extends Record<string, unknown>, EvaluationValues {
  admin_id: number;
}

export type EvaluationValues = Omit<MyEvaluationDto, 'evaluation_id' | 'applicant_id'>;

// 화면이 보는 순서: 제출일 최신순, 제출하지 않은 지원서는 맨 뒤.
const APPLICANT_ORDER = 'ORDER BY a.submitted_at IS NULL, a.submitted_at DESC, a.id';

const toSummaryFields = (row: ApplicantRow) => ({
  id: row.id,
  user_id: row.user_id,
  track: row.track,
  name: row.name,
  email: row.email,
  phone: row.phone,
  university: row.university,
  major: row.major,
  minor_double_major: JSON.parse(row.minor_double_major) as string[],
  last_semester: row.last_semester,
  military_status: row.military_status,
  birth_date: row.birth_date,
  graduation_date: row.graduation_date,
  grad_school_plan: row.grad_school_plan === 1,
  submitted_at: row.submitted_at,
});

/** 한 공고의 지원자 전체(임시저장 포함). track을 주면 그 부문만 읽는다. */
export function listApplicants(
  db: Database,
  recruitmentId: number,
  track: string | null,
): ApplicantSummaryDto[] {
  return queryAll<ApplicantRow>(
    db,
    `SELECT a.* FROM applicants a
      WHERE a.recruitment_id = ? AND (? IS NULL OR a.track = ?) ${APPLICANT_ORDER}`,
    [recruitmentId, track, track],
  ).map((row) => ({ ...toSummaryFields(row), status: row.status }));
}

/** 한 공고의 제출 완료 지원자와 평가 집계. adminId는 내 판정을 찾을 계정이다. */
export function listApplicantEvaluations(
  db: Database,
  recruitmentId: number,
  track: string | null,
  adminId: number,
): ApplicantEvaluationSummaryDto[] {
  return queryAll<ApplicantEvaluationRow>(
    db,
    `SELECT a.*,
            COUNT(CASE WHEN e.decision = 'PASS' THEN 1 END) AS pass_count,
            COUNT(CASE WHEN e.decision = 'HOLD' THEN 1 END) AS hold_count,
            COUNT(CASE WHEN e.decision = 'FAIL' THEN 1 END) AS fail_count,
            COALESCE(SUM(e.score), 0) AS total_score,
            MAX(CASE WHEN e.admin_id = ? THEN e.decision END) AS my_decision,
            u.member_type = 'MEMBER' AS is_member
       FROM applicants a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN applicant_eval e ON e.applicant_id = a.id
      WHERE a.recruitment_id = ? AND a.status = 'SUBMITTED' AND (? IS NULL OR a.track = ?)
      GROUP BY a.id ${APPLICANT_ORDER}`,
    [adminId, recruitmentId, track, track],
  ).map((row) => ({
    ...toSummaryFields(row),
    pass_count: row.pass_count,
    hold_count: row.hold_count,
    fail_count: row.fail_count,
    total_score: row.total_score,
    final_decision: row.final_decision,
    my_decision: row.my_decision,
    is_promoted_to_member: row.is_member === 1,
  }));
}

/** 임시 DB의 track은 NOT NULL이다. */
export type ApplicantKey = Pick<ApplicantSummaryDto, 'id' | 'status'> & { track: Track };

/** 권한과 제출 여부를 볼 때 쓰는 지원서의 기본 값. 없으면 undefined. */
export function findApplicant(db: Database, id: number): ApplicantKey | undefined {
  return queryAll<ApplicantKey & Record<string, unknown>>(
    db,
    'SELECT id, status, track FROM applicants WHERE id = ?',
    [id],
  )[0];
}

/** 지원서에 남은 평가 전체. */
export function listEvaluationRows(db: Database, applicantId: number): EvaluationRow[] {
  return queryAll<EvaluationRow>(
    db,
    `SELECT admin_id, decision, score, memo, interview_question
       FROM applicant_eval WHERE applicant_id = ?`,
    [applicantId],
  );
}

export function findEvaluation(
  db: Database,
  applicantId: number,
  adminId: number,
): MyEvaluationDto | null {
  return (
    queryAll<MyEvaluationDto & Record<string, unknown>>(
      db,
      `SELECT id AS evaluation_id, applicant_id, decision, score, memo, interview_question
         FROM applicant_eval WHERE applicant_id = ? AND admin_id = ?`,
      [applicantId, adminId],
    )[0] ?? null
  );
}

/** 처음이면 새로 넣고, 이미 평가했으면 네 값을 모두 덮어쓴다. */
export function saveEvaluation(
  db: Database,
  applicantId: number,
  adminId: number,
  values: EvaluationValues,
): void {
  execute(
    db,
    `INSERT INTO applicant_eval (applicant_id, admin_id, decision, score, memo, interview_question)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (applicant_id, admin_id) DO UPDATE
        SET decision = excluded.decision, score = excluded.score, memo = excluded.memo,
            interview_question = excluded.interview_question, updated_at = datetime('now')`,
    [applicantId, adminId, values.decision, values.score, values.memo, values.interview_question],
  );
}

export function updateFinalDecision(
  db: Database,
  applicantId: number,
  decision: EvaluationDecision,
): void {
  execute(
    db,
    "UPDATE applicants SET final_decision = ?, updated_at = datetime('now') WHERE id = ?",
    [decision, applicantId],
  );
}

interface AnswerRow extends Record<string, unknown>, Omit<ApplicantAnswerDto, 'answer'> {
  answer_text: string | null;
  answer_json: string | null;
  term: number;
}

/** 답한 문항만 순서 번호 순으로 읽는다. 질문의 {Track}은 지원서 부문의 이름으로 바꾼다. */
export function listAnswers(db: Database, applicantId: number, track: Track): ApplicantAnswerDto[] {
  return queryAll<AnswerRow>(
    db,
    `SELECT q.id AS question_id, q.label, q.category, q.type, q.content, q.order_num,
            w.answer_text, w.answer_json, r.term
       FROM applicant_answer w
       JOIN application_question q ON q.id = w.question_id
       JOIN recruitment r ON r.id = q.recruitment_id
      WHERE w.applicant_id = ? ORDER BY q.order_num, q.id`,
    [applicantId],
  ).map(({ answer_text, answer_json, term, content, ...question }) => ({
    ...question,
    content: content.replaceAll('{Track}', getTrackLabel(track, term)),
    answer:
      question.type === 'TEXT'
        ? answer_text
        : (JSON.parse(answer_json ?? 'null') as ApplicantAnswerDto['answer']),
  }));
}

/** 소셜 로그인 계정이 외부인(OUTSIDER)인지 동아리원(MEMBER)인지. 계정이 없으면 undefined. */
export const findMemberType = (db: Database, userId: number): string | undefined =>
  queryAll<{ member_type: string }>(db, 'SELECT member_type FROM users WHERE id = ?', [userId])[0]
    ?.member_type;

export interface SubmittedApplication extends Record<string, unknown> {
  id: number;
  term: number;
  track: Track;
  name: string;
  birth_date: string | null;
  final_decision: EvaluationDecision;
}

/** 그 사람이 제출한 지원서 중 가장 최근 기수의 것. */
export function findSubmittedApplication(
  db: Database,
  userId: number,
): SubmittedApplication | undefined {
  return queryAll<SubmittedApplication>(
    db,
    `SELECT a.id, r.term, a.track, a.name, a.birth_date, a.final_decision
       FROM applicants a JOIN recruitment r ON r.id = a.recruitment_id
      WHERE a.user_id = ? AND a.status = 'SUBMITTED' ORDER BY r.term DESC LIMIT 1`,
    [userId],
  )[0];
}

/**
 * 지원서의 값을 계정(users)에 복사해 동아리원으로 바꾸고, 그 계정에서 동아리원(member)을 만든다. 새 회원 id를 돌려준다.
 * 기수는 공고의 기수다.
 */
export function insertMemberFromApplication(db: Database, applicationId: number): number {
  execute(
    db,
    `UPDATE users
        SET member_type = 'MEMBER', name = a.name, email = a.email, phone = a.phone,
            university = a.university, major = a.major, minor_double_major = a.minor_double_major,
            last_semester = a.last_semester,
            military_status = CASE a.military_status WHEN 'COMPLETED' THEN 'COMPLETED_OR_EXEMPT'
                                                     WHEN 'EXEMPTED' THEN 'COMPLETED_OR_EXEMPT'
                                                     WHEN 'UNFULFILLED' THEN 'NOT_COMPLETED' END,
            birth_date = a.birth_date, graduation_date = a.graduation_date,
            grad_school_plan = a.grad_school_plan, track = a.track, term = r.term,
            updated_at = datetime('now')
       FROM applicants a JOIN recruitment r ON r.id = a.recruitment_id
      WHERE a.id = ? AND users.id = a.user_id`,
    [applicationId],
  );
  execute(
    db,
    `INSERT INTO member (name, term, track, affiliation, phone, email, birth_date, university, major,
                         source_user_id, status)
     SELECT u.name, u.term, u.track, u.university, u.phone, u.email, u.birth_date, u.university,
            COALESCE(u.major, ''), u.id, 'ACTIVE'
       FROM users u JOIN applicants a ON a.user_id = u.id WHERE a.id = ?`,
    [applicationId],
  );
  return queryAll<{ id: number }>(db, 'SELECT last_insert_rowid() AS id')[0].id;
}

/** 그 계정에서 승격한 동아리원의 id(member.id). */
export const findMemberIdOfAccount = (db: Database, userId: number): number | undefined =>
  queryAll<{ id: number }>(db, 'SELECT id FROM member WHERE source_user_id = ?', [userId])[0]?.id;

/** 동아리원으로 승격할 때 쓴 지원서. */
export function findApplicationOfMember(
  db: Database,
  memberId: number,
): SubmittedApplication | undefined {
  const userId = queryAll<{ source_user_id: number | null }>(
    db,
    'SELECT source_user_id FROM member WHERE id = ?',
    [memberId],
  )[0]?.source_user_id;
  return userId ? findSubmittedApplication(db, userId) : undefined;
}
