import type { components } from '@/shared/api/schema';

import type { ApplicantAnswerDto, ApplicantEvaluationSummaryDto } from './applicantDto';
import type { Question } from './types';

/** REC-ADMIN-14의 제출 완료 지원서. CSV에 필요한 실제 응답 필드만 고른다. */
export type ExportApplicant = Pick<
  ApplicantEvaluationSummaryDto,
  | 'id'
  | 'user_id'
  | 'track'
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
  | 'final_decision'
> & {
  // CSV에는 백엔드 병역 값을 그대로 쓴다(화면·임시 DB의 MilitaryStatus와 값이 다르다).
  military_status: components['schemas']['ApplicantEvaluationResponse']['military_status'] | null;
};

export type ExportAnswerValue = ApplicantAnswerDto['answer'];
export type ExportAnswer = Pick<ApplicantAnswerDto, 'question_id' | 'answer'>;
export interface ExportAnswersResponse {
  applicant_id: number;
  answers: ExportAnswer[];
}
export interface ApplicationExportData {
  applicants: ExportApplicant[];
  questions: Question[];
  answers: ReadonlyMap<number, readonly ExportAnswer[]>;
}
