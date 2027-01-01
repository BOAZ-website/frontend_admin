/**
 * 지원자와 서류 평가 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 임시 API도 백엔드처럼 { status, data }로 감싸 주므로 응답은 모두 responseData로 푼다.
 */
import { api } from '@/shared/api/client';
import { invalidApiResponse, responseData } from '@/shared/api/responseData';

import type {
  ApplicantAnswerDto,
  ApplicantAnswersResponse,
  ApplicantEvaluationSummaryDto,
  ApplicantEvaluatorsResponse,
  ApplicantSummaryDto,
  EvaluationDecision,
  EvaluatorDetailItem,
  FinalDecisionResponse,
  InterviewQuestionItem,
  InterviewQuestionsResponse,
  MyEvaluationDto,
  MyEvaluationInput,
  PromoteUsersRequest,
  PromoteUsersResponse,
} from '../model/applicantDto';

const BASE = '/api/v1/admin/recruitment';
const applicantPath = (applicantId: number) => `${BASE}/applicants/${applicantId}`;

/** 목록 응답의 구조를 확인한다. 배열이 아니거나 숫자 id가 없는 항목이 있으면 일부만 보이지 않고 읽기 실패로 처리한다. */
function checkedList<T>(list: unknown, idKey: keyof T & string): T[] {
  const isValid =
    Array.isArray(list) &&
    list.every((item: unknown) => typeof (item as Partial<T> | null)?.[idKey] === 'number');
  if (!isValid) throw invalidApiResponse();
  return list as T[];
}

/** [REC-ADMIN-13] 한 공고의 지원자 전체(임시저장 포함). 전체 부문 권한이 없으면 본인 부문만 온다. */
export async function fetchApplicants(recruitmentId: number): Promise<ApplicantSummaryDto[]> {
  return checkedList<ApplicantSummaryDto>(
    responseData(await api.get(`${BASE}/${recruitmentId}/applicants`)),
    'id',
  );
}

/** [REC-ADMIN-14] 한 공고의 제출 완료 지원자별 평가 집계와 최종 판정. */
export async function fetchApplicantEvaluations(
  recruitmentId: number,
): Promise<ApplicantEvaluationSummaryDto[]> {
  return checkedList<ApplicantEvaluationSummaryDto>(
    responseData(await api.get(`${BASE}/${recruitmentId}/applicants/evaluations`)),
    'id',
  );
}

/** [REC-ADMIN-15] 평가자별 평가. 평가하지 않은 평가자도 온다. */
export async function fetchEvaluators(applicantId: number): Promise<EvaluatorDetailItem[]> {
  const data = responseData<ApplicantEvaluatorsResponse | null>(
    await api.get(`${applicantPath(applicantId)}/evaluations`),
  );
  return checkedList<EvaluatorDetailItem>(data?.evaluations, 'admin_id');
}

/** [REC-ADMIN-16] 내 평가. 아직 평가하지 않았으면 null. */
export async function fetchMyEvaluation(applicantId: number): Promise<MyEvaluationDto | null> {
  return responseData(await api.get(`${applicantPath(applicantId)}/evaluations/me`));
}

/** [REC-ADMIN-17] 내 평가 저장. 보낸 값으로 모두 덮어쓰고, 빈 글은 null로 보낸다. */
export async function saveMyEvaluation(
  applicantId: number,
  input: MyEvaluationInput,
): Promise<MyEvaluationDto> {
  const body = {
    ...input,
    memo: input.memo || null,
    interview_question: input.interview_question || null,
  };
  return responseData(await api.put(`${applicantPath(applicantId)}/evaluations/me`, body), 'write');
}

/** [REC-ADMIN-18] 최종 판정 변경. */
export async function updateFinalDecision(
  applicantId: number,
  decision: EvaluationDecision,
): Promise<FinalDecisionResponse> {
  return responseData(
    await api.patch(`${applicantPath(applicantId)}/final-decision`, { final_decision: decision }),
    'write',
  );
}

/** [REC-ADMIN-19] 평가자별 면접 질문. */
export async function fetchInterviewQuestions(
  applicantId: number,
): Promise<InterviewQuestionItem[]> {
  const data = responseData<InterviewQuestionsResponse | null>(
    await api.get(`${applicantPath(applicantId)}/interview-questions`),
  );
  return checkedList<InterviewQuestionItem>(data?.interview_questions, 'admin_id');
}

/** [REC-ADMIN-20] 지원서 답변. 답한 문항만 순서 번호 순으로 온다. */
export async function fetchAnswers(applicantId: number): Promise<ApplicantAnswerDto[]> {
  const data = responseData<ApplicantAnswersResponse | null>(
    await api.get(`${applicantPath(applicantId)}/answers`),
  );
  return checkedList<ApplicantAnswerDto>(data?.answers, 'question_id');
}

/** [USER-ADMIN-01] 부원 등록. 처리하지 못한 사람만 failed_user_ids로 온다. */
export async function promoteUsers(request: PromoteUsersRequest): Promise<PromoteUsersResponse> {
  return responseData(await api.patch('/api/v1/admin/users/promote', request), 'write');
}
