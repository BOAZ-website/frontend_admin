import type { StudyRow, StudyStatus } from '@/entities/attendance/api/studyAttendanceApi';
import { api } from '@/shared/api/client';

const basePath = '/api/v1/admin/attendance/submissions';

export interface StudySubmissionEvidence {
  evidence_id: number;
  content_type: string;
  file_size: number;
  /** 올린 시각(+09:00). 보관 기간 6개월은 이 시각부터 센다. */
  uploaded_at: string;
  /** 5분 동안 쓸 수 있는 주소. 보관 기간이 지났으면 null. */
  url: string | null;
  url_expires_at: string | null;
  is_expired: boolean;
}

export interface StudySubmissionDetail {
  submission_id: number;
  status: 'PENDING' | 'CONFIRMED';
  is_reviewable: boolean;
  version: number;
  group: { name: string };
  round_no: number;
  held_on: string | null;
  submitted_by: { name: string } | null;
  submitted_at: string;
  is_late: boolean;
  direct_conflict_count: number;
  items: {
    item_id: number;
    enrollment_id: number;
    study_row: StudyRow;
    name: string;
    name_suffix: string | null;
    status: StudyStatus;
    existing_record: { status: StudyStatus; source: 'DIRECT' | 'SUBMISSION' } | null;
    has_direct_conflict: boolean;
  }[];
  evidences: { photo: StudySubmissionEvidence | null; pdf: StudySubmissionEvidence | null };
}

export async function fetchStudySubmissionDetail(key: string): Promise<StudySubmissionDetail> {
  const { data } = await api.get<{ data: StudySubmissionDetail }>(`${basePath}/${key}`);
  return data;
}

export async function fetchStudySubmissionEvidenceUrl(
  submissionId: number,
  evidenceId: number,
): Promise<{ url: string; url_expires_at: string }> {
  // 보관 기간이 지났으면 410 EVIDENCE_EXPIRED로 실패한다(ATT-45).
  const { data } = await api.get<{ data: { url: string; url_expires_at: string } }>(
    `${basePath}/${submissionId}/evidences/${evidenceId}/url`,
  );
  return data;
}

export async function approveStudySubmission(
  submissionId: number,
  version: number,
  overwrite: boolean,
  /** 승인으로 기존 기록의 상태가 바뀔 때만 보내는 정정 사유(ATT-46). */
  reason?: string,
): Promise<void> {
  await api.patch(`${basePath}/${submissionId}/approve`, { version, overwrite, reason });
}
