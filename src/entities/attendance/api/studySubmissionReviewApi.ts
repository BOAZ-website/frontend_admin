import type { StudyRow, StudyStatus } from '@/entities/attendance/api/studyAttendanceApi';
import { api } from '@/shared/api/client';

const basePath = '/api/v1/admin/attendance/submissions';

export interface PendingStudySubmission {
  submission_id: number;
  round_no: number;
  version: number;
  submitted_at: string;
}

export interface StudySubmissionEvidence {
  evidence_id: number;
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
    study_row: StudyRow;
    name: string;
    name_suffix: string | null;
    status: StudyStatus;
    existing_record: { status: StudyStatus } | null;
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
  const { data } = await api.get<{ data: { url: string; url_expires_at: string } }>(
    `${basePath}/${submissionId}/evidences/${evidenceId}/url`,
  );
  return data;
}

export async function approveStudySubmission(
  submissionId: number,
  version: number,
  overwrite: boolean,
): Promise<void> {
  await api.patch(`${basePath}/${submissionId}/approve`, { version, overwrite });
}
