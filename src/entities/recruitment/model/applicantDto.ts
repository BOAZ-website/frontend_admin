/**
 * 지원자와 서류 평가 API의 요청과 응답 타입. 필드 이름은 백엔드 응답(REC-ADMIN-13~20, USER-ADMIN-01)의 snake_case를 따른다.
 */
import type { Track } from '@/entities/track/model/track';

import type { QuestionCategory } from './types';

export type ApplicationStatus = 'DRAFT' | 'SUBMITTED';
export type EvaluationDecision = 'PASS' | 'HOLD' | 'FAIL' | 'PENDING';
/** 임시 DB 값. 백엔드 응답은 `COMPLETED_OR_EXEMPT`, `NOT_COMPLETED` 두 값이라 실제 API 연동 때 맞춘다. */
export type MilitaryStatus = 'COMPLETED' | 'EXEMPTED' | 'UNFULFILLED' | 'NOT_APPLICABLE';

/** 지원자 요약(REC-ADMIN-13 ApplicantSummaryResponse). */
export interface ApplicantSummaryDto {
  id: number;
  user_id: number;
  status: ApplicationStatus;
  track: Track;
  name: string;
  email: string;
  phone: string;
  university: string;
  major: string | null;
  minor_double_major: string[];
  last_semester: number | null;
  military_status: MilitaryStatus;
  birth_date: string;
  graduation_date: string | null;
  grad_school_plan: boolean;
  submitted_at: string | null;
}

/** 지원자별 평가 집계(REC-ADMIN-14 ApplicantEvaluationResponse). 제출 완료 지원자만 오고 status가 없다. */
export interface ApplicantEvaluationSummaryDto extends Omit<ApplicantSummaryDto, 'status'> {
  pass_count: number;
  hold_count: number;
  fail_count: number;
  total_score: number;
  final_decision: EvaluationDecision;
  my_decision: EvaluationDecision | null;
  /** 이미 부원인지. 임시 API만 주고 명세에는 없다. 합격자 부원 등록 상단 지표만 쓴다. 표의 행 상태는 이 값이 아니라 화면에서 보낸 요청 결과로 정한다. */
  is_promoted_to_member?: boolean;
}

/** 화면이 쓰는 지원자 한 줄. 지원자 목록(REC-ADMIN-13)에 평가 집계(REC-ADMIN-14)를 합쳤다. */
export type ApplicantEvaluationDto = ApplicantSummaryDto & ApplicantEvaluationSummaryDto;

/** 평가자별 평가 한 줄(REC-ADMIN-15 evaluations[]). */
export interface EvaluatorDetailItem {
  admin_id: number;
  name: string;
  track: Track;
  decision: EvaluationDecision | null;
  score: number | null;
  memo: string | null;
}

/** REC-ADMIN-15 응답의 data. */
export interface ApplicantEvaluatorsResponse {
  applicant_id: number;
  evaluations: EvaluatorDetailItem[];
}

/** 평가자별 면접 질문 한 줄(REC-ADMIN-19 interview_questions[]). */
export interface InterviewQuestionItem {
  admin_id: number;
  name: string;
  track: Track;
  interview_question: string | null;
}

/** REC-ADMIN-19 응답의 data. */
export interface InterviewQuestionsResponse {
  applicant_id: number;
  interview_questions: InterviewQuestionItem[];
}

/**
 * 지원서 답변 한 줄(REC-ADMIN-20 answers[]). TEXT는 문자열, TABLE은 항목별 문자열 객체다.
 * 저장된 TABLE 답을 서버가 읽지 못하면 answer가 null이다.
 */
export interface ApplicantAnswerDto {
  question_id: number;
  /** 파일 내보내기용 열 이름. 없을 수 있다. */
  label: string | null;
  category: QuestionCategory;
  type: 'TEXT' | 'TABLE';
  /** 질문 내용. 서버가 {Track}을 지원서 부문 이름으로 바꿔 준다. */
  content: string;
  order_num: number;
  answer: string | Record<string, string> | null;
}

/** REC-ADMIN-20 응답의 data. 답변은 order_num 오름차순이고, 답하지 않은 문항은 없다. */
export interface ApplicantAnswersResponse {
  applicant_id: number;
  answers: ApplicantAnswerDto[];
}

/** 개인 평가 저장 요청(REC-ADMIN-17 body). */
export interface MyEvaluationInput {
  decision: EvaluationDecision;
  /** 1~10 정수. 비워 두면 null. */
  score: number | null;
  memo: string;
  interview_question: string;
}

/** 내 평가(REC-ADMIN-16 data). 아직 평가하지 않았으면 응답 data가 null이다(오류 아님). */
export interface MyEvaluationDto {
  evaluation_id: number;
  applicant_id: number;
  decision: EvaluationDecision;
  score: number | null;
  memo: string | null;
  interview_question: string | null;
}

/** REC-ADMIN-18 응답의 data. */
export interface FinalDecisionResponse {
  applicant_id: number;
  final_decision: EvaluationDecision;
}

/** 부원 등록(PATCH /api/v1/admin/users/promote) 요청 body. 키는 로컬 백엔드(SNAKE_CASE)와 같다. */
export interface PromoteUsersRequest {
  user_ids: number[];
}

/**
 * 부원 등록(PATCH /api/v1/admin/users/promote) 200 응답의 data. 성공 목록은 없고 실패한 사람만 온다.
 * 요청한 사람 중 이 목록에 없는 사람이 등록에 성공한 사람이다.
 */
export interface PromoteUsersResponse {
  failed_user_ids: { user_id: number; error_code: string }[];
}
