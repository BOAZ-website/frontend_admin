/** 스터디와 ADV의 제출 승인(ATT-46) 판정. */
import type { AdvSubmissionDetail } from '@/entities/attendance/api/advAttendanceApi';
import type { StudySubmissionDetail } from '@/entities/attendance/api/studySubmissionReviewApi';

/** 제출 상세(ATT-44). ADV 제출은 회차가 없어 round_no가 null이다. */
export type SubmissionDetail = StudySubmissionDetail | AdvSubmissionDetail;

/** 승인하면 상태가 바뀌는 기존 기록 수. 하나라도 있으면 승인에 정정 사유가 필요하다. */
export const changedRecordCountOf = (submission: SubmissionDetail): number =>
  submission.items.filter(
    (item) => item.existing_record && item.existing_record.status !== item.status,
  ).length;

/** 승인하면 제출 값으로 바뀌는 직접 입력 기록 수. */
export const directRecordCountOf = (submission: SubmissionDetail): number =>
  submission.items.filter(
    (item) =>
      item.existing_record?.source === 'DIRECT' && item.existing_record.status !== item.status,
  ).length;

/** 지각 제출이라 사유가 필요한지. ADV는 지각이어도 받지 않는다. */
export const needsLateReason = (submission: SubmissionDetail): boolean =>
  submission.round_no !== null && submission.is_late;

/** 승인할 때 사유를 받아야 하는지. */
export const needsApprovalReason = (submission: SubmissionDetail): boolean =>
  needsLateReason(submission) || changedRecordCountOf(submission) > 0;

/** 사유 창에 보인 제출과 최신 제출의 승인 결과가 같은지(ATT-46). 증빙 주소만 새로 받은 것은 같다고 본다. */
export function isSameApproval(shown: SubmissionDetail, latest: SubmissionDetail): boolean {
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
