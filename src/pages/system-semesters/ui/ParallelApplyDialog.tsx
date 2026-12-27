import { useState } from 'react';

import { getTrackLabel, type Track, TRACKS } from '@/entities/track/model/track';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EditDialogFooter } from '@/shared/ui/dialog/EditDialogFooter';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { EDIT_FIELD_LABEL } from '@/shared/ui/systemStyles';

interface ParallelApplyDialogProps {
  /** 누구의 병행인지. 예: '김민수 (분석)'. */
  description: string;
  /** 회원 자신의 부문. 병행 부문으로 고를 수 없다. */
  ownTrack: Track;
  term: number;
  /** 이미 고른 병행 부문. 있으면 바꾸거나 지울 수 있다. */
  current: Track | null;
  onCancel: () => void;
  /** null이면 병행을 지운다. 명단을 저장할 때 함께 보낸다(ATT-21). */
  onSave: (track: Track | null) => void;
}

/** 병행할 부문을 고르는 창. 출결이 시작되기 전의 병행은 여기서 바꾸거나 지운다. */
export function ParallelApplyDialog({
  description,
  ownTrack,
  term,
  current,
  onCancel,
  onSave,
}: ParallelApplyDialogProps) {
  const [track, setTrack] = useState<Track | ''>(current ?? '');
  return (
    <Dialog
      title={current ? '병행 변경' : '병행 신청'}
      description={description}
      onClose={onCancel}
      footer={
        <EditDialogFooter
          isSaving={false}
          isChanged={track !== '' && track !== current}
          saveLabel="확인"
          onCancel={onCancel}
          onSave={() => track && onSave(track)}
          onDelete={current ? () => onSave(null) : undefined}
        />
      }
    >
      <p className={`mb-1.5 ${EDIT_FIELD_LABEL}`}>
        병행 부문 <span className="text-slate-400">*</span>
      </p>
      <SelectDropdown<Track | ''>
        ariaLabel="병행 부문"
        value={track}
        placeholder="부문 선택"
        options={TRACKS.filter((option) => option !== ownTrack).map((option) => ({
          value: option,
          label: getTrackLabel(option, term),
        }))}
        buttonClassName="h-10 w-full text-left"
        onChange={setTrack}
      />
    </Dialog>
  );
}
