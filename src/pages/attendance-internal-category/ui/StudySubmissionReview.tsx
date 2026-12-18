import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useState } from 'react';

import {
  approveStudySubmission,
  fetchStudySubmissionDetail,
  fetchStudySubmissionEvidenceUrl,
  type PendingStudySubmission,
  type StudySubmissionEvidence,
} from '@/entities/attendance/api/studySubmissionReviewApi';
import { ApiError } from '@/shared/api/apiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { Dialog } from '@/shared/ui/dialog/Dialog';

/** 승인 버튼: 회색 단색(그림자·그라데이션 없음). 패딩·글자 크기·라운딩은 호출부에서 지정한다. */
const MODAL_PRIMARY_BTN = 'text-white bg-slate-700 hover:bg-slate-800 active:bg-slate-900';

const statusLabel = { PRESENT: '출석', ABSENT_STUDY: '결석' };
const rowLabel = { MENMEN: '멘멘', CHINBA: '친바', GENERAL: '일반' };

function EvidenceLink({
  evidence,
  submissionId,
  label,
}: {
  evidence: StudySubmissionEvidence;
  submissionId: number;
  label: string;
}) {
  const [url, setUrl] = useState(evidence.url);
  const [expiresAt, setExpiresAt] = useState(evidence.url_expires_at);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const isDataFile = !!url && /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,/i.test(url);
  const isWebUrl = !!url && /^https?:\/\//i.test(url);
  const canOpen =
    !evidence.is_expired &&
    (isDataFile || isWebUrl) &&
    (!expiresAt || Date.parse(expiresAt) > Date.now());

  async function refresh(): Promise<void> {
    if (loading) return;
    setLoading(true);
    setFeedback('');
    try {
      const result = await fetchStudySubmissionEvidenceUrl(submissionId, evidence.evidence_id);
      setUrl(result.url);
      setExpiresAt(result.url_expires_at);
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : '증빙 링크를 받지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canOpen && url && (
        <a
          className="text-sm font-medium text-slate-900 underline"
          href={url}
          target="_blank"
          rel="noreferrer"
          download={isDataFile ? label : undefined}
        >
          {label} 열기
        </a>
      )}
      <button
        type="button"
        className="rounded-sm px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
        onClick={() => void refresh()}
        disabled={loading}
      >
        {loading ? '링크 받는 중' : `${label} 링크 새로 받기`}
      </button>
      {feedback && (
        <span role="alert" className="text-sm text-rose-700">
          {feedback}
        </span>
      )}
    </div>
  );
}

function ReviewDialog({
  id,
  canWrite,
  onClose,
  onChanged,
}: {
  id: number;
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { data, isLoading, error, reload } = useLoaded(String(id), fetchStudySubmissionDetail);
  const [overwrite, setOverwrite] = useState(false);
  const [approvalError, setApprovalError] = useState('');
  const [isApproving, setIsApproving] = useState(false);
  const hasConflict = (data?.direct_conflict_count ?? 0) > 0;
  const canApprove =
    !!data &&
    !isLoading &&
    !error &&
    canWrite &&
    data.is_reviewable &&
    data.status === 'PENDING' &&
    (!hasConflict || overwrite) &&
    !isApproving;

  async function approve(): Promise<void> {
    if (!data || !canApprove) return;
    setIsApproving(true);
    setApprovalError('');
    try {
      await approveStudySubmission(id, data.version, hasConflict && overwrite);
      onChanged();
      onClose();
    } catch (cause) {
      setApprovalError(cause instanceof Error ? cause.message : '출결을 승인하지 못했습니다.');
      if (cause instanceof ApiError && cause.status === 409) {
        setOverwrite(false);
        reload();
      }
    } finally {
      setIsApproving(false);
    }
  }

  return (
    <Dialog
      title={data ? `${data.group.name} ${data.round_no}회차 제출` : '스터디 출결 제출'}
      description={data?.submitted_by?.name}
      width="2xl"
      onClose={isApproving ? undefined : onClose}
      footer={
        <>
          <button
            type="button"
            disabled={isApproving}
            onClick={onClose}
            className={`rounded-sm px-3 py-2 text-sm border border-slate-200 text-slate-700 hover:bg-slate-50`}
          >
            닫기
          </button>
          {canWrite && data?.is_reviewable && data.status === 'PENDING' && (
            <button
              type="button"
              disabled={!canApprove}
              onClick={() => void approve()}
              className={`rounded-sm px-3 py-2 text-sm font-semibold disabled:opacity-50 ${MODAL_PRIMARY_BTN}`}
            >
              {isApproving ? '승인 중' : '출결 승인'}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {isLoading && (
          <p role="status" className="text-sm text-slate-600">
            제출 상세를 불러오는 중입니다.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error.message}
          </p>
        )}
        {approvalError && (
          <p role="alert" className="text-sm text-rose-700">
            {approvalError}
          </p>
        )}
        {data && (
          <>
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
              <div>
                <dt className="inline font-medium">상태 </dt>
                <dd className="inline">
                  {data.status === 'CONFIRMED' ? '승인' : '검토 대기'}
                  {data.is_late && ' · 지각 제출'}
                </dd>
              </div>
              {data.held_on && (
                <div>
                  <dt className="inline font-medium">진행일 </dt>
                  <dd className="inline">{data.held_on}</dd>
                </div>
              )}
            </dl>
            <ScrollTableBox>
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-slate-100 text-slate-800">
                  <tr>
                    <th scope="col" className="px-3 py-2">
                      이름
                    </th>
                    <th scope="col" className="px-3 py-2">
                      유형
                    </th>
                    <th scope="col" className="px-3 py-2">
                      제출 출결
                    </th>
                    <th scope="col" className="px-3 py-2">
                      기존 출결
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.items.map((item) => (
                    <tr
                      key={item.item_id}
                      className={item.has_direct_conflict ? 'bg-amber-50' : undefined}
                    >
                      <th scope="row" className="px-3 py-2 font-medium">
                        {item.name}
                        {item.name_suffix && ` (${item.name_suffix})`}
                      </th>
                      <td className="px-3 py-2">{rowLabel[item.study_row]}</td>
                      <td className="px-3 py-2">{statusLabel[item.status]}</td>
                      <td className="px-3 py-2">
                        {item.existing_record ? statusLabel[item.existing_record.status] : '미입력'}
                        {item.has_direct_conflict && ' (직접 입력)'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTableBox>
            {hasConflict && canWrite && data.is_reviewable && (
              <label className="flex items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={overwrite}
                  disabled={isApproving}
                  onChange={(event) => setOverwrite(event.target.checked)}
                />
                직접 입력 기록 {data.direct_conflict_count}건을 제출한 출결로 덮어씁니다.
              </label>
            )}
            <div className="flex flex-wrap gap-4">
              {data.evidences.photo && (
                <EvidenceLink
                  key={data.evidences.photo.evidence_id}
                  evidence={data.evidences.photo}
                  submissionId={id}
                  label="사진"
                />
              )}
              {data.evidences.pdf && (
                <EvidenceLink
                  key={data.evidences.pdf.evidence_id}
                  evidence={data.evidences.pdf}
                  submissionId={id}
                  label="PDF"
                />
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

export function StudySubmissionReview({
  pendingSubmissions,
  canWrite,
  onChanged,
}: {
  pendingSubmissions: readonly PendingStudySubmission[];
  canWrite: boolean;
  onChanged: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  if (pendingSubmissions.length === 0 && selectedId === null) return null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {pendingSubmissions.map((submission) => (
          <button
            key={submission.submission_id}
            type="button"
            className={`rounded-sm px-3 py-1.5 text-sm border border-slate-200 text-slate-700 hover:bg-slate-50`}
            onClick={() => setSelectedId(submission.submission_id)}
          >
            {submission.round_no}회차 제출 검토
          </button>
        ))}
      </div>
      {selectedId !== null && (
        <ReviewDialog
          key={selectedId}
          id={selectedId}
          canWrite={canWrite}
          onClose={() => setSelectedId(null)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}
