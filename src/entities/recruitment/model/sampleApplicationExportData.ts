import type { Question } from './types';
import type { ExportTrack } from './applicationExport';
import type {
  ApplicationExportData,
  ExportAnswerValue,
  ExportApplicant,
} from './applicationExportData';

function sampleAnswer(question: Question, index: number): ExportAnswerValue {
  if (question.type === 'TEXT') return `${question.label} 예시 답변 ${index}`;
  const columns = question.metadata.columns ?? [];
  const values = question.metadata.multiple ? columns.slice(0, 2) : columns.slice(0, 1);
  return Object.fromEntries(
    (question.metadata.rows ?? []).map((row) => [
      row,
      question.metadata.multiple ? [...values] : (values[0] ?? ''),
    ]),
  );
}

/** 실제 API와 같은 데이터 계약. CSV 생성기와 화면에는 예시 전용 분기를 두지 않는다. */
export function createSampleApplicationExportData(
  track: ExportTrack,
  questions: Question[],
): ApplicationExportData {
  const applicants: ExportApplicant[] = [1, 2].map((index) => ({
    id: 100 + index,
    user_id: 100 + index,
    track,
    name: `예시 지원자 ${index}`,
    email: `applicant${index}@example.com`,
    phone: '',
    university: '예시대학교',
    major: '예시학과',
    minor_double_major: [],
    last_semester: 5 + index,
    military_status: index === 1 ? 'COMPLETED_OR_EXEMPT' : 'NOT_COMPLETED',
    birth_date: `2002-01-0${index}`,
    graduation_date: '2027-02',
    grad_school_plan: index === 2,
    submitted_at: `2026-08-15T19:20:0${index}`,
    final_decision: 'PASS',
  }));
  const selectedQuestions = questions.filter(
    (question) => question.category === 'COMMON' || question.category === track,
  );
  const answers = new Map(
    applicants.map((applicant, index) => [
      applicant.id,
      selectedQuestions.map((question) => ({
        question_id: question.question_id,
        answer: sampleAnswer(question, index + 1),
      })),
    ]),
  );
  return { applicants, questions: selectedQuestions, answers };
}
