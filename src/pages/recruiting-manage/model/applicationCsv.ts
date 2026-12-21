import type {
  ApplicationExportData,
  ExportApplicant,
  ExportAnswerValue,
} from '@/entities/recruitment/model/applicationExportData';
import { getTrackLabel, type Track } from '@/entities/track/model/track';

/** 백엔드 CsvService의 기본 열 순서. 직접 내보내기에도 같은 이름과 순서를 사용한다. */
export const APPLICATION_CSV_HEADERS = [
  'user_id',
  '지원 부문',
  '성명',
  '이메일 주소',
  '전화번호',
  '최종 평가',
  '대학교',
  '본전공',
  '복수/부전공',
  '마지막 재학 학기',
  '병역 이수 여부',
  '생년월일',
  '졸업 예정 시점',
  '대학원 진학 여부',
  '지원서 제출 일시',
];

/** 원문 공백을 보존하며 백엔드와 같은 수식 방지 및 큰따옴표 이스케이프를 적용한다. */
export function escapeApplicationCsvCell(value: string): string {
  const sanitized = /^[=+\-@]/.test(value.trimStart()) ? `'${value}` : value;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

function formatAnswer(value: ExportAnswerValue | undefined): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return Object.entries(value)
    .map(([key, item]) => `${key}: ${Array.isArray(item) ? item.join(', ') : (item ?? '')}`)
    .join('\n')
    .trim();
}

export class EmptyApplicationExportError extends Error {
  constructor() {
    super('내보낼 합격자가 없습니다.');
    this.name = 'EmptyApplicationExportError';
  }
}

/** 명단 미리보기와 CSV가 같은 필터·정렬을 사용한다. */
export function applicationCsvApplicants(
  track: Track,
  data: ApplicationExportData,
): ExportApplicant[] {
  return data.applicants
    .filter((applicant) => applicant.track === track && applicant.final_decision === 'PASS')
    .slice()
    .sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? '') || a.id - b.id);
}
/** 실제 조회 결과로 제출 완료 합격자만 내보낸다. 답변이 없는 문항은 빈 셀이다. */
export function buildApplicationCsv(track: Track, data: ApplicationExportData): string {
  const questions = data.questions
    .filter((question) => question.category === 'COMMON' || question.category === track)
    .sort(
      (a, b) =>
        Number(a.category !== 'COMMON') - Number(b.category !== 'COMMON') ||
        a.order_num - b.order_num ||
        a.question_id - b.question_id,
    );
  const headers = [...APPLICATION_CSV_HEADERS, ...questions.map((question) => question.label)];
  const applicants = applicationCsvApplicants(track, data);
  if (applicants.length === 0) throw new EmptyApplicationExportError();
  const rows = applicants.map((applicant) => {
    const answers = data.answers.get(applicant.id);
    if (!answers) throw new Error('지원서 답변 조회가 끝나지 않아 파일을 생성할 수 없습니다.');
    const byQuestion = new Map(answers.map((answer) => [answer.question_id, answer.answer]));
    return [
      String(applicant.user_id),
      applicant.track,
      applicant.name,
      applicant.email,
      applicant.phone ?? '',
      '합격',
      applicant.university ?? '',
      applicant.major ?? '',
      applicant.minor_double_major.join(', '),
      String(applicant.last_semester ?? ''),
      applicant.military_status ?? '',
      applicant.birth_date ?? '',
      applicant.graduation_date ?? '',
      applicant.grad_school_plan == null ? '' : applicant.grad_school_plan ? 'Y' : 'N',
      applicant.submitted_at ?? '',
      ...questions.map((question) => formatAnswer(byQuestion.get(question.question_id))),
    ];
  });
  return (
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeApplicationCsvCell).join(',') + '\n').join('')
  );
}
/** 한글 파일명과 기수·예시 표시. 파일 기록 시각은 한국 시각이다. */
export function applicationCsvFilename(track: Track, term: number, now = new Date()): string {
  const koreanTime = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString();
  const timestamp = koreanTime.slice(0, 19).replace(/[-:]/g, '').replace('T', '_');
  return `BOAZ_${term}기_${getTrackLabel(track, term)}_서류합격자명단_SAMPLE_${timestamp}.csv`;
}
