/**
 * 지원자와 서류 평가 API의 요청과 응답 타입. 필드 이름은 백엔드 응답(REC-ADMIN-13~20, USER-ADMIN-01)의 snake_case를 따른다.
 */
import type { Track } from '@/entities/track/model/track';
import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];
type SummarySchema = Schemas['ApplicantSummaryResponse'];

/** 서버가 키를 빼지 않고 null로 보내는 필드. */
type Nullable<T, K extends keyof T> = { [P in K]-?: NonNullable<T[P]> | null };

export type ApplicationStatus = NonNullable<SummarySchema['status']>;
export type EvaluationDecision = NonNullable<Schemas['MyEvaluationResponse']['decision']>;
/** 임시 DB 값. 백엔드 응답은 `COMPLETED_OR_EXEMPT`, `NOT_COMPLETED` 두 값이라 실제 API 연동 때 맞춘다. */
export type MilitaryStatus = 'COMPLETED' | 'EXEMPTED' | 'UNFULFILLED' | 'NOT_APPLICABLE';

/**
 * 지원자 요약(REC-ADMIN-13 ApplicantSummaryResponse). 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 * 임시저장(DRAFT) 지원서는 입력하지 않은 값이 null이다.
 */
export interface ApplicantSummaryDto
  extends
    Required<Pick<SummarySchema, 'id' | 'user_id' | 'status'>>,
    Nullable<
      SummarySchema,
      | 'name'
      | 'email'
      | 'phone'
      | 'university'
      | 'major'
      | 'minor_double_major'
      | 'last_semester'
      | 'birth_date'
      | 'graduation_date'
      | 'grad_school_plan'
      | 'submitted_at'
    > {
  /** 지원 부문은 ALL이 될 수 없다. */
  track: Track | null;
  military_status: MilitaryStatus | null;
}

type EvaluationSummarySchema = Schemas['ApplicantEvaluationResponse'];

/** 지원자별 평가 집계(REC-ADMIN-14 ApplicantEvaluationResponse). 제출 완료 지원자만 오고 status가 없다. */
export interface ApplicantEvaluationSummaryDto
  extends
    Required<
      Pick<
        EvaluationSummarySchema,
        | 'id'
        | 'user_id'
        | 'name'
        | 'email'
        | 'phone'
        | 'university'
        | 'grad_school_plan'
        | 'pass_count'
        | 'hold_count'
        | 'fail_count'
        | 'total_score'
        | 'final_decision'
      >
    >,
    Nullable<
      EvaluationSummarySchema,
      | 'major'
      | 'birth_date'
      | 'minor_double_major'
      | 'last_semester'
      | 'graduation_date'
      | 'submitted_at'
      | 'my_decision'
    > {
  track: Track;
  military_status: MilitaryStatus | null;
  /** 이미 부원인지. 임시 API만 주고 명세에는 없다. 합격자 부원 등록 상단 지표만 쓴다. 표의 행 상태는 이 값이 아니라 화면에서 보낸 요청 결과로 정한다. */
  is_promoted_to_member?: boolean;
}

/** 화면이 쓰는 지원자 한 줄. 지원자 목록(REC-ADMIN-13)에 평가 집계(REC-ADMIN-14)를 합쳤다. */
export type ApplicantEvaluationDto = ApplicantSummaryDto &
  Omit<ApplicantEvaluationSummaryDto, keyof ApplicantSummaryDto>;

/** 제출 완료 지원자. 제출할 때 필수인 부문과 이름은 값이 있다. */
export type SubmittedApplicantDto = ApplicantEvaluationDto & { track: Track; name: string };

type EvaluatorSchema = Schemas['EvaluatorEvaluationResponse'];

/** 평가자별 평가 한 줄(REC-ADMIN-15 evaluations[]). */
export interface EvaluatorDetailItem
  extends
    Required<Pick<EvaluatorSchema, 'admin_id' | 'name' | 'track'>>,
    Nullable<EvaluatorSchema, 'decision' | 'score' | 'memo'> {}

/** REC-ADMIN-15 응답의 data. */
export interface ApplicantEvaluatorsResponse extends Required<
  Pick<Schemas['ApplicantEvaluatorsResponse'], 'applicant_id'>
> {
  evaluations: EvaluatorDetailItem[];
}

type InterviewSchema = Schemas['EvaluatorInterviewQuestionResponse'];

/** 평가자별 면접 질문 한 줄(REC-ADMIN-19 interview_questions[]). */
export interface InterviewQuestionItem
  extends
    Required<Pick<InterviewSchema, 'admin_id' | 'name' | 'track'>>,
    Nullable<InterviewSchema, 'interview_question'> {}

/** REC-ADMIN-19 응답의 data. */
export interface InterviewQuestionsResponse extends Required<
  Pick<Schemas['ApplicantInterviewQuestionsResponse'], 'applicant_id'>
> {
  interview_questions: InterviewQuestionItem[];
}

type AnswerSchema = Schemas['AnswerDetailResponse'];

/**
 * 지원서 답변 한 줄(REC-ADMIN-20 answers[]). TEXT는 문자열, TABLE은 항목별 값(복수 선택은 문자열 배열) 객체다.
 * 저장된 TABLE 답을 서버가 읽지 못하면 answer가 null이다.
 * content는 서버가 {Track}을 지원서 부문 이름으로 바꿔 준다. label은 파일 내보내기용 열 이름이고 없을 수 있다.
 */
export interface ApplicantAnswerDto
  extends
    Required<Pick<AnswerSchema, 'question_id' | 'category' | 'type' | 'content' | 'order_num'>>,
    Nullable<AnswerSchema, 'label'> {
  answer: string | Record<string, string | string[] | null> | null;
}

/** REC-ADMIN-20 응답의 data. 답변은 order_num 오름차순이고, 답하지 않은 문항은 없다. */
export interface ApplicantAnswersResponse extends Required<
  Pick<Schemas['ApplicantAnswersResponse'], 'applicant_id'>
> {
  answers: ApplicantAnswerDto[];
}

type SaveSchema = Schemas['EvaluationSaveRequest'];

/** 개인 평가 저장 요청(REC-ADMIN-17 body). */
export interface MyEvaluationInput extends Pick<SaveSchema, 'decision'> {
  /** 1~10 정수. 비워 두면 null. */
  score: number | null;
  memo: string;
  interview_question: string;
}

type MyEvaluationSchema = Schemas['MyEvaluationResponse'];

/** 내 평가(REC-ADMIN-16 data). 아직 평가하지 않았으면 응답 data가 null이다(오류 아님). */
export interface MyEvaluationDto
  extends
    Required<Pick<MyEvaluationSchema, 'evaluation_id' | 'applicant_id' | 'decision'>>,
    Nullable<MyEvaluationSchema, 'score' | 'memo' | 'interview_question'> {}

/** REC-ADMIN-18 응답의 data. */
export type FinalDecisionResponse = Required<
  Pick<Schemas['FinalDecisionResponse'], 'applicant_id' | 'final_decision'>
>;

/** 부원 등록(PATCH /api/v1/admin/users/promote) 요청 body. */
export type PromoteUsersRequest = Schemas['PromoteUsersRequest'];

/**
 * 부원 등록(PATCH /api/v1/admin/users/promote) 200 응답의 data. 성공 목록은 없고 실패한 사람만 온다.
 * 요청한 사람 중 이 목록에 없는 사람이 등록에 성공한 사람이다.
 */
export interface PromoteUsersResponse {
  failed_user_ids: Required<Schemas['FailedUserInfo']>[];
}
