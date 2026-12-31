import { useEffect, useState } from 'react';

import { getTrackLabel, type Track } from '@/entities/track/model/track';
import { fetchUsers } from '@/entities/user/api/usersApi';
import { EMPTY_MEMBER_SELECTION } from '@/entities/user/model/lib';
import type { UserProfile } from '@/entities/user/model/types';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import {
  EDIT_FIELD_LABEL,
  EDIT_SELECT_BUTTON,
  FIELD_INPUT,
  PILL_BTN,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';

import { SelectedStudyMembers } from './SelectedStudyMembers';
import { StudyMemberPicker } from './StudyMemberPicker';

interface BaseAttendanceCreateModalProps {
  onClose: () => void;
  /** 창 제목에서 기수 뒤에 붙는 이름. 예: '출결 생성', 'ADV 팀 개설'. */
  titleLabel: string;
  /** 아래쪽 확인 버튼 이름. */
  submitLabel: string;
  /** 출결을 만들 기수(반기 API의 다음 반기 기수, ADV는 다음 반기의 ADV 기수). */
  cohort: number;
  /** 화면에 보일 반기 표기(예: '27-1'). */
  cohortLabel: string;
  /** 고를 수 있는 부문(반기 API 응답). */
  tracks: readonly Track[];
  /** ADV는 팀 이름과 팀장을 입력한다. */
  withTeamName?: boolean;
  /**
   * 고른 기수·트랙과 그 트랙에서 선택한 회원들로 출결을 만든다. leaderId와
   * teamName은 ADV에서만 사용한다.
   */
  onCreate: (
    cohort: number,
    track: Track,
    users: UserProfile[],
    leaderId: number | null,
    teamName: string | null,
  ) => void;
}

export function BaseAttendanceCreateModal({
  onClose,
  titleLabel,
  submitLabel,
  cohort,
  cohortLabel,
  tracks,
  withTeamName = false,
  onCreate,
}: BaseAttendanceCreateModalProps) {
  const [track, setTrack] = useState<Track | undefined>(tracks[0]);
  const [teamName, setTeamName] = useState('');
  const [users, setUsers] = useState<UserProfile[] | null>(null);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [selection, setSelection] = useState(EMPTY_MEMBER_SELECTION);

  useEffect(() => {
    let cancelled = false;
    fetchUsers()
      .then((list) => {
        if (cancelled) return;
        setUsers(list);
      })
      .catch(() => {
        if (!cancelled) setHasLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Dialog는 첫 input에 포커스를 두는데 부문은 버튼이라, 팀 이름 칸이 없으면 직접 옮긴다.
  useEffect(() => {
    if (!withTeamName) document.getElementById('adv-team-track')?.focus();
  }, [withTeamName]);

  return (
    <Dialog
      title={`${cohortLabel} 반기 ${titleLabel}`}
      width="xl"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className={`${PILL_BTN} text-slate-600`}>
            취소
          </button>
          <button
            type="button"
            disabled={
              !track ||
              selection.members.length === 0 ||
              (withTeamName && (!teamName.trim() || selection.leaderId === null))
            }
            onClick={() =>
              track &&
              onCreate(
                cohort,
                track,
                [...selection.members],
                withTeamName ? selection.leaderId : null,
                withTeamName ? teamName.trim() : null,
              )
            }
            className={PILL_OUTLINE}
          >
            {submitLabel}
          </button>
        </>
      }
    >
      <div className="grid gap-5 text-xs lg:grid-cols-2 lg:gap-6">
        <div className="space-y-4">
          {withTeamName && (
            <div>
              <label htmlFor="adv-team-name" className={`block ${EDIT_FIELD_LABEL}`}>
                팀 이름 <span className="text-slate-400">*</span>
              </label>
              <input
                id="adv-team-name"
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                maxLength={50}
                aria-required="true"
                placeholder="팀 이름 입력"
                className={FIELD_INPUT}
              />
            </div>
          )}
          <div>
            <label htmlFor="adv-team-track" className={`block ${EDIT_FIELD_LABEL}`}>
              부문 <span className="text-slate-400">*</span>
            </label>
            <SelectDropdown
              id="adv-team-track"
              ariaLabel="부문"
              value={track ?? ''}
              options={tracks.map((item) => ({ value: item, label: getTrackLabel(item, cohort) }))}
              onChange={(next) => setTrack(tracks.find((item) => item === next))}
              buttonClassName={EDIT_SELECT_BUTTON}
            />
          </div>
          {selection.members.length > 0 && (
            <div className="flex h-36 flex-col">
              <SelectedStudyMembers
                value={selection}
                onChange={setSelection}
                leaderLabel="팀장"
                showLeader={withTeamName}
              />
            </div>
          )}
        </div>
        <div className="min-w-0 lg:border-l lg:border-slate-200 lg:pl-6">
          <StudyMemberPicker
            label={withTeamName ? '팀원' : '출결 대상'}
            value={selection}
            onChange={setSelection}
            trackOptions={tracks}
            candidates={users}
            selectTermMembers={!withTeamName}
            showSelectAll={!withTeamName}
            hasLoadError={hasLoadError}
          />
        </div>
      </div>
    </Dialog>
  );
}
