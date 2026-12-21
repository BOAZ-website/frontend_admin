import type {
  ExportApplicant,
  ApplicationExportData,
  ApplicationExportReader,
} from '../src/entities/recruitment/model/applicationExportData';
import type { Question } from '../src/entities/recruitment/model/types';

export const applicant: ExportApplicant = {
  id: 10,
  user_id: 100,
  track: 'ANALYSIS',
  name: '테스트 지원자',
  email: 'test@example.com',
  phone: '01000000000',
  university: '테스트대학교',
  major: '테스트학과',
  minor_double_major: ['전공 A', '전공 B'],
  last_semester: 6,
  military_status: 'COMPLETED_OR_EXEMPT',
  birth_date: '2002-01-01',
  graduation_date: '2027-02',
  grad_school_plan: false,
  submitted_at: '2026-08-15T19:20:01',
  final_decision: 'PASS',
};
export const common: Question = {
  question_id: 1,
  category: 'COMMON',
  label: '공통 질문',
  content: '질문 내용',
  order_num: 2,
  is_required: true,
  type: 'TEXT',
  limit_length: 500,
};
export const table: Question = {
  question_id: 2,
  category: 'ANALYSIS',
  label: '경험',
  content: '경험 선택',
  order_num: 1,
  is_required: true,
  type: 'TABLE',
  metadata: { rows: ['경험'], columns: ['통계', '분석'], multiple: true },
};
export function data(): ApplicationExportData {
  return {
    applicants: [{ ...applicant }],
    questions: [common, table],
    answers: new Map([
      [
        10,
        [
          { question_id: 1, answer: '실제 조회된 답변 형식' },
          { question_id: 2, answer: { 경험: ['통계', '분석'], 프로젝트: '데이터 분석' } },
        ],
      ],
    ]),
  };
}
export function reader(): ApplicationExportReader {
  return {
    account: async () => ({
      effective_permissions: [
        'APPLICANT_CSV_READ',
        'EVALUATION_ALL_TRACK_WRITE',
        'FINAL_DECISION_READ',
      ],
    }),
    applicants: async () => [{ ...applicant }],
    questions: async () => [common, table],
    answers: async (id) => ({ applicant_id: id, answers: [] }),
  };
}
