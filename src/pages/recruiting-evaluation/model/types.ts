/**
 * 서류 평가 화면의 타입과 표시 이름. API 타입은 entities/recruitment/model/applicantDto.ts에 있고, 화면은 이 파일에서 가져다 쓴다.
 */
import type {
  ApplicationStatus,
  EvaluationDecision,
  MilitaryStatus,
} from '@/entities/recruitment/model/applicantDto';
import { getCurrentTrackLabel, type Track } from '@/entities/track/model/track';

export type {
  ApplicantAnswerDto,
  ApplicantEvaluationDto,
  ApplicantEvaluationSummaryDto,
  ApplicantSummaryDto,
  ApplicationStatus,
  EvaluationDecision,
  EvaluatorDetailItem,
  InterviewQuestionItem,
  MilitaryStatus,
  MyEvaluationDto,
  MyEvaluationInput,
  PromoteUsersRequest,
  PromoteUsersResponse,
  SubmittedApplicantDto,
} from '@/entities/recruitment/model/applicantDto';

/** 화면 상단 탭. 사이드바 메뉴 3개와 1:1로 대응한다. */
export type EvaluationTab = 'applicants' | 'my' | 'promotions';

export type TrackType = Track;

/**
 * 고를 수 있는 판정(개인 평가 버튼, 최종 평가 드롭다운). 개인 평가의 PENDING(미정)은 처음 값이거나 저장된 기록을 보여 줄 때만 쓴다.
 * 최종 평가 드롭다운은 이 목록 앞에 미정을 더해, 골라 두었던 판정을 처음 상태로 되돌려 저장할 수 있다
 * (백엔드 최종 판정 변경 API가 PENDING을 받는다. 서류 평가 앱과 같음).
 */
export const SELECTABLE_DECISIONS: readonly EvaluationDecision[] = ['PASS', 'HOLD', 'FAIL'];

export const DECISION_LABELS: Record<EvaluationDecision, string> = {
  PASS: '합격',
  HOLD: '보류',
  FAIL: '불합격',
  PENDING: '미정',
};

/** 서류 평가는 지금 모집(28기 이후)만 다루므로 지금 부문 이름을 쓴다(분석은 AI). */
export const TRACK_LABELS: Record<TrackType, string> = {
  ENGINEERING: getCurrentTrackLabel('ENGINEERING'),
  ANALYSIS: getCurrentTrackLabel('ANALYSIS'),
  VISUALIZATION: getCurrentTrackLabel('VISUALIZATION'),
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  SUBMITTED: '제출 완료',
  DRAFT: '임시저장',
};

export const MILITARY_STATUS_LABELS: Record<MilitaryStatus, string> = {
  COMPLETED: '군필',
  EXEMPTED: '면제',
  UNFULFILLED: '미필',
  NOT_APPLICABLE: '해당 없음',
};
