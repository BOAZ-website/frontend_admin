import type { Question } from './types';
import type { ExportTrack } from './applicationExport';

/** REC-ADMIN-14의 제출 완료 지원서. CSV에 필요한 실제 응답 필드만 선언한다. */
export interface ExportApplicant {
  id: number;
  user_id: number;
  track: ExportTrack;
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
export interface ExportAccount {
  effective_permissions: string[];
}

export interface ApplicationExportReader {
  account: () => Promise<ExportAccount>;
  applicants: (recruitmentId: number) => Promise<ExportApplicant[]>;
  questions: (recruitmentId: number) => Promise<Question[]>;
  answers: (applicantId: number) => Promise<ExportAnswersResponse>;
}

/** 실패한 답변을 빈칸으로 대체하지 않는다. 모든 합격자 조회가 성공해야만 파일을 만든다. */
export async function loadApplicationExportData(
  reader: ApplicationExportReader,
  recruitmentId: number,
  track: ExportTrack,
): Promise<ApplicationExportData> {
  const account = await reader.account();
  const permissions = account.effective_permissions;
  if (!Array.isArray(permissions)) throw new Error('계정 권한 정보를 확인하지 못했습니다.');
  if (!permissions.includes('APPLICANT_CSV_READ'))
    throw new Error('지원서 내보내기 권한이 없습니다.');
  const allTracks = permissions.includes('EVALUATION_ALL_TRACK_WRITE');
  if (
    (!allTracks && !permissions.includes('EVALUATION_OWN_TRACK_WRITE')) ||
    !permissions.includes('FINAL_DECISION_READ')
  ) {
    throw new Error(
      '직접 다운로드에는 지원자·답변 및 최종 평가 조회 권한이 필요합니다. 서버 파일 다운로드를 이용해 주세요.',
    );
  }
  const [visibleApplicants, questions] = await Promise.all([
    reader.applicants(recruitmentId),
    reader.questions(recruitmentId),
  ]);
  if (!Array.isArray(visibleApplicants) || !Array.isArray(questions))
    throw new Error('지원서 조회 응답이 올바르지 않습니다.');
  // 조회 API는 타 부문을 목록에서 제외한다. 접근할 수 없는 부문을 0명인 파일로 내려주지 않는다.
  if (!allTracks && !visibleApplicants.some((applicant) => applicant.track === track)) {
    throw new Error(
      '이 부문의 조회 범위를 확인할 수 없습니다. 본인 부문인지 확인하거나 서버 파일 다운로드를 이용해 주세요.',
    );
  }
  const applicants = visibleApplicants.filter(
    (applicant) => applicant.track === track && applicant.final_decision === 'PASS',
  );
  const answers = new Map<number, readonly ExportAnswer[]>();
  // 지원자 수만큼의 요청이 한꺼번에 나가지 않도록 최대 4개씩 조회한다.
  for (let start = 0; start < applicants.length; start += 4) {
    const responses = await Promise.all(
      applicants.slice(start, start + 4).map(async (applicant) => {
        const response = await reader.answers(applicant.id);
        if (response.applicant_id !== applicant.id || !Array.isArray(response.answers)) {
          throw new Error('지원서 답변 응답이 올바르지 않습니다. 파일을 생성하지 않았습니다.');
        }
        return [applicant.id, response.answers] as const;
      }),
    );
    for (const [id, items] of responses) answers.set(id, items);
  }
  return { applicants, questions, answers };
}
