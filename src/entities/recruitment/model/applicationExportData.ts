import type { Question } from './types';
import type { Track } from '@/entities/track/model/track';

/** REC-ADMIN-14의 제출 완료 지원서. CSV에 필요한 실제 응답 필드만 선언한다. */
export interface ExportApplicant {
  id: number;
  user_id: number;
  track: Track;
  name: string;
  email: string;
  phone: string | null;
  university: string | null;
  major: string | null;
  minor_double_major: string[];
  last_semester: number | null;
  military_status: 'COMPLETED_OR_EXEMPT' | 'NOT_COMPLETED' | null;
  birth_date: string | null;
  graduation_date: string | null;
  grad_school_plan: boolean | null;
  submitted_at: string | null;
  final_decision: 'PASS' | 'FAIL' | 'HOLD' | 'PENDING';
}

export type ExportAnswerValue = string | Record<string, string | string[] | null> | null;
export interface ExportAnswer {
  question_id: number;
  answer: ExportAnswerValue;
}
export interface ExportAnswersResponse {
  applicant_id: number;
  answers: ExportAnswer[];
}
export interface ApplicationExportData {
  applicants: ExportApplicant[];
  questions: Question[];
  answers: ReadonlyMap<number, readonly ExportAnswer[]>;
}
