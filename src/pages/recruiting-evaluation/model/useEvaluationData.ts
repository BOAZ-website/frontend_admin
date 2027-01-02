import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchMyAccount } from '@/entities/admin-account/api/adminAccountApi';
import * as applicantApi from '@/entities/recruitment/api/applicantApi';
import { fetchRecruitmentByTerm } from '@/entities/recruitment/api/recruitmentApi';
import { useLoaded } from '@/shared/lib/useLoaded';

import { mergeApplicants } from './evaluationStatus';
import { promotePartially, readMockScenario, throwScenarioError } from './mockScenario';
import type {
  ApplicantAnswerDto,
  ApplicantEvaluationDto,
  EvaluationDecision,
  EvaluatorDetailItem,
  InterviewQuestionItem,
  MyEvaluationDto,
  MyEvaluationInput,
  PromoteUsersRequest,
  PromoteUsersResponse,
  SubmittedApplicantDto,
} from './types';
import { isSubmitted } from './applicantList';

/** 서류 평가 화면의 서버 데이터와 저장 함수. 화면의 선택·필터·입력 상태는 화면이 따로 가진다. */
export interface EvaluationDataState {
  /** 마지막으로 읽은 지원자 목록. 목록 화면이 연 지원자를 id로 찾을 때 쓴다. */
  applicants: ApplicantEvaluationDto[];
  /** 로그인한 계정 id. 다른 평가자 결과와 구분할 때 쓴다. 읽기 전에는 0이라 어느 평가자와도 맞지 않는다. */
  currentEvaluatorId: number;
  /** [REC-ADMIN-13·14] 지원자 목록을 읽는다. useLoaded에 넘길 수 있게 참조가 바뀌지 않는다. */
  fetchApplicants: () => Promise<ApplicantEvaluationDto[]>;
  /** [REC-ADMIN-20] 지원서 답변을 읽는다. useLoaded 키(지원서 id 문자열)를 받는다. */
  fetchAnswers: (applicantIdKey: string) => Promise<ApplicantAnswerDto[]>;
  /** [REC-ADMIN-15] 평가자별 평가를 읽는다. useLoaded 키(지원서 id 문자열)를 받는다. */
  fetchEvaluations: (applicantIdKey: string) => Promise<EvaluatorDetailItem[]>;
  /** [REC-ADMIN-19] 평가자별 면접 질문을 읽는다. useLoaded 키(지원서 id 문자열)를 받는다. */
  fetchInterviewQuestions: (applicantIdKey: string) => Promise<InterviewQuestionItem[]>;
  /** [REC-ADMIN-16] 내 평가를 읽는다. 아직 평가하지 않았으면 null. */
  fetchMyEvaluation: (applicantId: number) => Promise<MyEvaluationDto | null>;
  /** [REC-ADMIN-17] 개인 평가를 저장하고 갱신된 지원자를 돌려준다. 거절되면 ApiError를 던진다. */
  saveMyEvaluation: (
    applicant: SubmittedApplicantDto,
    input: MyEvaluationInput,
  ) => Promise<SubmittedApplicantDto>;
  /** [REC-ADMIN-18] 지원자별 최종 판정을 바꾼다. 거절되면 ApiError를 던지고 데이터는 그대로 둔다. */
  updateFinalDecision: (applicantId: number, decision: EvaluationDecision) => Promise<void>;
  /** [USER-ADMIN-01] 부원 등록. 200이면 실패 목록을 돌려주고, 4xx·5xx·연결 오류는 ApiError를 던진다. */
  promoteUsers: (request: PromoteUsersRequest) => Promise<PromoteUsersResponse>;
}

// shortcut: 서류 평가 화면에 공고를 고르는 자리가 없어 28기 공고만 본다, 공고 선택을 정하면 그 값으로 바꾼다.
// 공고 목록(REC-ADMIN-02)은 평가 권한만 있는 계정이 읽지 못해, 기수로 찾는 공개 API(REC-02)로 공고 id를 얻는다.
const EVALUATION_TERM = 28;

// 개발 서버에서만 주소의 ?mockScenario= 값으로 실패와 빈 목록을 재현한다(mockScenario.ts).
const mockScenario = () => (import.meta.env?.DEV ? readMockScenario(window.location.search) : null);

// useLoaded는 참조가 바뀌지 않는 함수를 받아야 해서 읽기 함수를 모듈 최상위에 둔다.
const loadMyAccount = () => fetchMyAccount();

async function loadApplicants(): Promise<ApplicantEvaluationDto[]> {
  const scenario = mockScenario();
  throwScenarioError(scenario, 'applicants');
  if (scenario === 'applicants-empty') return [];
  const { recruitment_id } = await fetchRecruitmentByTerm(EVALUATION_TERM);
  const [applicants, evaluations] = await Promise.all([
    applicantApi.fetchApplicants(recruitment_id),
    applicantApi.fetchApplicantEvaluations(recruitment_id),
  ]);
  return mergeApplicants(applicants, evaluations);
}

async function fetchAnswers(applicantIdKey: string): Promise<ApplicantAnswerDto[]> {
  throwScenarioError(mockScenario(), 'answers');
  return applicantApi.fetchAnswers(Number(applicantIdKey));
}

async function fetchEvaluations(applicantIdKey: string): Promise<EvaluatorDetailItem[]> {
  throwScenarioError(mockScenario(), 'evaluations');
  return applicantApi.fetchEvaluators(Number(applicantIdKey));
}

async function fetchInterviewQuestions(applicantIdKey: string): Promise<InterviewQuestionItem[]> {
  throwScenarioError(mockScenario(), 'questions');
  return applicantApi.fetchInterviewQuestions(Number(applicantIdKey));
}

async function fetchMyEvaluation(applicantId: number): Promise<MyEvaluationDto | null> {
  throwScenarioError(mockScenario(), 'my-evaluation');
  return applicantApi.fetchMyEvaluation(applicantId);
}

async function updateFinalDecision(
  applicantId: number,
  decision: EvaluationDecision,
): Promise<void> {
  throwScenarioError(mockScenario(), 'final-decision');
  await applicantApi.updateFinalDecision(applicantId, decision);
}

async function promoteUsers(request: PromoteUsersRequest): Promise<PromoteUsersResponse> {
  const scenario = mockScenario();
  throwScenarioError(scenario, 'promote');
  return scenario === 'promote-partial'
    ? promotePartially(request, applicantApi.promoteUsers)
    : applicantApi.promoteUsers(request);
}

/** 서류 평가 화면의 데이터를 API로 읽고 쓴다. 저장한 값은 서버(개발 모드는 임시 DB)에 남는다. */
export function useEvaluationData(): EvaluationDataState {
  const [applicants, setApplicants] = useState<ApplicantEvaluationDto[]>([]);
  const me = useLoaded('me', loadMyAccount);
  // 내 계정을 모르면 평가 목록에서 내 평가를 구분하지 못할 뿐이라 화면은 그대로 둔다.
  useEffect(() => {
    if (me.error) console.error('내 계정을 읽지 못해 내 평가를 구분하지 못합니다:', me.error);
  }, [me.error]);
  const loadSeq = useRef(0);

  const fetchApplicants = useCallback(async (): Promise<ApplicantEvaluationDto[]> => {
    const seq = ++loadSeq.current;
    const loaded = await loadApplicants();
    // 늦게 도착한 옛 응답이 새 목록을 덮지 않게 한다.
    if (seq === loadSeq.current) setApplicants(loaded);
    return loaded;
  }, []);

  const saveMyEvaluation = async (
    applicant: SubmittedApplicantDto,
    input: MyEvaluationInput,
  ): Promise<SubmittedApplicantDto> => {
    throwScenarioError(mockScenario(), 'save');
    await applicantApi.saveMyEvaluation(applicant.id, input);
    // 저장은 끝났으므로 집계를 다시 읽지 못해도 저장 실패로 알리지 않는다. 목록을 다시 열면 새로 읽는다.
    const reloaded = await fetchApplicants().catch((error: unknown): ApplicantEvaluationDto[] => {
      console.error('평가는 저장했지만 지원자 목록을 다시 읽지 못했습니다:', error);
      return [];
    });
    return (
      reloaded.filter(isSubmitted).find((item) => item.id === applicant.id) ?? {
        ...applicant,
        my_decision: input.decision,
      }
    );
  };

  return {
    applicants,
    currentEvaluatorId: me.data?.admin_id ?? 0,
    fetchApplicants,
    fetchAnswers,
    fetchEvaluations,
    fetchInterviewQuestions,
    fetchMyEvaluation,
    saveMyEvaluation,
    updateFinalDecision,
    promoteUsers,
  };
}
