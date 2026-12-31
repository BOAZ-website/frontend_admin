import type { StudySubmissionDetail } from '@/entities/attendance/api/studySubmissionReviewApi';

/** 사유 창에 보인 제출과 최신 제출의 승인 결과가 같은지(ATT-46). 증빙 주소만 새로 받은 것은 같다고 본다. */
export function isSameApproval(
  shown: StudySubmissionDetail,
  latest: StudySubmissionDetail,
): boolean {
  return (
    shown.version === latest.version &&
    shown.items.length === latest.items.length &&
    shown.items.every((item) => {
      const current = latest.items.find(
        (other) => other.enrollment_id === item.enrollment_id && other.study_row === item.study_row,
      );
      return (
        current !== undefined &&
        current.existing_record?.status === item.existing_record?.status &&
        current.existing_record?.source === item.existing_record?.source
      );
    })
  );
}
