import { createPortal } from 'react-dom';

import { EditToggleButton } from '@/entities/attendance/ui/EditToggleButton';

import type { FileDraft, SubmissionStatus } from '../model/submissionDraft';
import { PhotoSlot } from './EvidenceSlots';
import { CancelEditButton, SubmissionLabel, SubmitIconButton } from './InputPageParts';

/** 팀장 제출(ADV 주차, 스터디 회차) 패널이 같이 쓰는 조각: 머리의 제출 상태, 활동 사진, 표 머리의 수정 버튼. */

interface SubmissionHeaderProps {
  /** 패널 머리의 제출 상태·버튼 자리(createPortal). */
  slot: HTMLElement | null;
  status: SubmissionStatus;
  /** 제출 시각. 없으면 상태만 보인다. */
  time?: string | null;
  /** 마감 뒤에 낸 제출인지. */
  isLate?: boolean;
  isEditing: boolean;
  canWrite: boolean;
  /** 제출할 수 없는 이유. null이면 제출할 수 있다. */
  submitBlock: string | null;
  onCancelEdit: () => void;
  onSubmit: () => void;
}

/** 패널 머리의 제출 상태와 제출·취소 버튼. */
export function SubmissionHeader({
  slot,
  status,
  time,
  isLate = false,
  isEditing,
  canWrite,
  submitBlock,
  onCancelEdit,
  onSubmit,
}: SubmissionHeaderProps) {
  if (!slot) return null;
  return createPortal(
    isEditing ? (
      <CancelEditButton onClick={onCancelEdit} />
    ) : (
      <>
        {isLate && <span className="text-xs text-amber-700">지각 제출</span>}
        <SubmissionLabel
          label={
            status === 'CONFIRMED' ? '승인 완료' : status === 'PENDING' ? '승인 대기' : '미제출'
          }
          time={time}
        />
        {status === null && canWrite && (
          <SubmitIconButton blockedReason={submitBlock} onClick={onSubmit} />
        )}
      </>
    ),
    slot,
  );
}

interface SubmissionPhotoProps {
  draft: FileDraft | null;
  /** 이미 제출한 사진의 주소. */
  savedUrl: string | null;
  alt: string;
  canChange: boolean;
  /** 입력할 수 있는 상태인지(제출 중에도 true). 사진이 없을 때의 안내를 정한다. */
  canEdit: boolean;
  status: SubmissionStatus;
  blockedText: string | null;
  /** 고른 사진. null이면 고른 사진을 뺀다. */
  onChange: (file: File | null) => void;
  onZoom: () => void;
}

/** 활동 사진 칸. 이미 제출한 사진은 지울 수 없고 바꾸기만 한다(재제출 때 사진을 빼면 그대로 둔다). */
export function SubmissionPhoto({
  draft,
  savedUrl,
  alt,
  canChange,
  canEdit,
  status,
  blockedText,
  onChange,
  onZoom,
}: SubmissionPhotoProps) {
  return (
    <PhotoSlot
      url={draft?.url ?? savedUrl}
      alt={alt}
      isEditMode={canChange}
      canChange={canChange}
      emptyMessage={
        canEdit
          ? '사진을 등록해 주세요'
          : status === null && blockedText
            ? blockedText
            : '등록된 사진이 없습니다'
      }
      onSelect={onChange}
      onRemove={draft ? () => onChange(null) : undefined}
      onZoom={onZoom}
    />
  );
}

interface SubmissionEditToggleProps {
  status: SubmissionStatus;
  isEditing: boolean;
  canWrite: boolean;
  /** 지금 제출(재제출)할 수 있는지. */
  isWritable: boolean;
  submitBlock: string | null;
  /** 고칠 수 없는 이유. */
  lockedReason: string;
  onEdit: () => void;
  onSubmit: () => void;
}

/** 표 머리의 수정 버튼. 연필로 수정을 시작하고, 수정 중에는 같은 자리의 체크로 저장한다. */
export function SubmissionEditToggle({
  status,
  isEditing,
  canWrite,
  isWritable,
  submitBlock,
  lockedReason,
  onEdit,
  onSubmit,
}: SubmissionEditToggleProps) {
  if (isEditing || (status !== null && isWritable))
    return (
      <EditToggleButton
        isInHeadCell
        isEditing={isEditing}
        doneLabel="저장"
        blockedReason={isEditing ? submitBlock : null}
        onClick={isEditing ? onSubmit : onEdit}
      />
    );
  // 승인됐거나 기간이 지나 고칠 수 없으면 연필을 흐리게 두고 이유를 보인다.
  if (status !== null && canWrite)
    return (
      <EditToggleButton
        isInHeadCell
        isEditing={false}
        doneLabel="저장"
        blockedReason={lockedReason}
      />
    );
  return null;
}
