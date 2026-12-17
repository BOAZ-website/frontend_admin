import { useEffect, useState } from 'react';

import { getTrackLabel, type Track } from '@/entities/track/model/track';
import { fetchUsers } from '@/entities/user/api/usersApi';
import { EMPTY_MEMBER_SELECTION } from '@/entities/user/model/lib';
import type { UserProfile } from '@/entities/user/model/types';
import { DateTextInput } from '@/shared/ui/DateTextInput';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EDIT_FIELD_LABEL, FIELD_INPUT, PILL_BTN, PILL_OUTLINE } from '@/shared/ui/systemStyles';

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
  /**
   * 지금 탭(방학/학기)에 보이는 주차 번호. 서버가 내려준 주차 목록 그대로라서 건너뛴 주차는 들어 있지 않고,
   * 주차별 날짜 입력도 이 주차들만 나온다.
   */
  weekNums: readonly number[];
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
    weekDates: Record<number, string>,
    leaderId: string | null,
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
  weekNums,
  withTeamName = false,
  onCreate,
}: BaseAttendanceCreateModalProps) {
  const [track, setTrack] = useState<Track | undefined>(tracks[0]);
  const [teamName, setTeamName] = useState('');
  const [users, setUsers] = useState<UserProfile[] | null>(null);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [selection, setSelection] = useState(EMPTY_MEMBER_SELECTION);
  const [weekDates, setWeekDates] = useState<Record<number, string>>({});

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
                Object.fromEntries(Object.entries(weekDates).filter(([, date]) => date)),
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
      <div className="grid gap-5 text-xs lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:gap-6">
        <div className="space-y-4">
          {withTeamName && (
            <label className={`block ${EDIT_FIELD_LABEL}`}>
              팀 이름 <span className="text-slate-400">*</span>
              <input
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                maxLength={50}
                aria-required="true"
                placeholder="팀 이름 입력"
                className={`${FIELD_INPUT} mt-1.5`}
              />
            </label>
          )}
          <div>
            <label htmlFor="adv-team-track" className={`mb-1.5 block ${EDIT_FIELD_LABEL}`}>
              부문 <span className="text-slate-400">*</span>
            </label>
            <select
              id="adv-team-track"
              value={track ?? ''}
              onChange={(event) => {
                const next = tracks.find((item) => item === event.target.value);
                if (next) setTrack(next);
              }}
              className={FIELD_INPUT}
            >
              {tracks.map((item) => (
                <option key={item} value={item}>
                  {getTrackLabel(item, cohort)}
                </option>
              ))}
            </select>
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
          <details>
            <summary className={`cursor-pointer ${EDIT_FIELD_LABEL}`}>주차별 날짜</summary>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {weekNums.map((weekNum) => (
                <div key={weekNum}>
                  <span className="text-xs text-slate-600">{weekNum}주차</span>
                  <DateTextInput
                    value={weekDates[weekNum] ?? ''}
                    onChange={(value) =>
                      setWeekDates((previous) => ({ ...previous, [weekNum]: value }))
                    }
                    ariaLabel={`${weekNum}주차 날짜`}
                    reserveErrorLine
                  />
                </div>
              ))}
            </div>
          </details>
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
