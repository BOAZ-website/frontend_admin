/**
 * 스터디 출결 입력 화면 데이터. 담당 스터디 목록(ATT-67)과 고른 회차의 제출 내용(ATT-70)을 읽고,
 * 제출(ATT-71)을 보낸다. 방학/학기 전환과 스터디·회차 선택도 여기서 정한다.
 */
import { useState } from 'react';

import {
  fetchLeaderStudyGroups,
  fetchLeaderStudyRound,
  type LeaderStudyGroup,
  type LeaderStudyRound,
  submitLeaderStudyRound,
} from '@/entities/attendance/api/studyLeaderApi';
import { groupByTrack } from '@/entities/track/model/track';
import { useLoaded, type LoadedState } from '@/shared/lib/useLoaded';

import { useReloadOf } from './submissionDraft';

type Period = '방학' | '학기';
type SubmitInput = Parameters<typeof submitLeaderStudyRound>[2];

const PERIOD_TYPE = { 방학: 'VACATION', 학기: 'SEMESTER' } as const;

async function loadRound(key: string): Promise<LeaderStudyRound> {
  const [groupId, roundNo] = key.split(':').map(Number);
  return fetchLeaderStudyRound(groupId, roundNo);
}

export interface StudyInputState {
  groupsState: LoadedState<LeaderStudyGroup[]>;
  period: Period;
  selectPeriod: (period: Period) => void;
  /** 고른 기간의 담당 스터디. 방학이면 멘멘 스터디를 부문 순서로 앞에 둔다(목록 순서). */
  visibleGroups: LeaderStudyGroup[];
  group: LeaderStudyGroup | null;
  selectGroup: (group: LeaderStudyGroup) => void;
  roundNo: number | null;
  selectRound: (roundNo: number) => void;
  roundState: LoadedState<LeaderStudyRound>;
  /** 고른 회차를 제출한다. 실패하면 오류를 던지고, 성공하면 회차를 다시 읽는다. */
  submit: (input: SubmitInput, photo: File | null, pdf: File | null) => Promise<void>;
}

export function useStudyInputData(currentPeriod: Period | null): StudyInputState {
  const groupsState = useLoaded('study-leader', fetchLeaderStudyGroups);
  const [chosenPeriod, setChosenPeriod] = useState<Period | null>(null);
  const [selection, setSelection] = useState<{ groupId: number; roundNo: number } | null>(null);

  const groups = groupsState.data ?? [];
  const groupsOf = (period: Period) =>
    groups.filter((item) => item.period_type === PERIOD_TYPE[period]);
  // 처음에는 지금 기간을 연다. 그 기간에 맡은 스터디가 없고 다른 기간에 있으면 그쪽을 연다.
  const defaultPeriod: Period = currentPeriod ?? '방학';
  const otherPeriod: Period = defaultPeriod === '방학' ? '학기' : '방학';
  const period =
    chosenPeriod ??
    (groupsOf(defaultPeriod).length === 0 && groupsOf(otherPeriod).length > 0
      ? otherPeriod
      : defaultPeriod);

  const periodGroups = groupsOf(period);
  const visibleGroups =
    period === '방학'
      ? [
          ...groupByTrack(periodGroups.filter((item) => item.study_kind === 'MENMEN')).flatMap(
            (trackGroup) => trackGroup.items,
          ),
          ...periodGroups.filter((item) => item.study_kind !== 'MENMEN'),
        ]
      : periodGroups;
  const group =
    visibleGroups.find((item) => item.group_id === selection?.groupId) ?? visibleGroups[0] ?? null;
  const roundNo = group
    ? selection?.groupId === group.group_id
      ? selection.roundNo
      : (group.suggested_round_no ?? 1)
    : null;
  const roundKey = group && roundNo !== null ? `${group.group_id}:${roundNo}` : null;
  const loadedRound = useLoaded(roundKey, loadRound);
  const roundState = { ...loadedRound, reload: useReloadOf(roundKey, loadedRound.reload) };

  async function submit(input: SubmitInput, photo: File | null, pdf: File | null) {
    if (!group || roundNo === null) return;
    await submitLeaderStudyRound(group.group_id, roundNo, input, photo, pdf);
    roundState.reload();
  }

  return {
    groupsState,
    period,
    selectPeriod: setChosenPeriod,
    visibleGroups,
    group,
    selectGroup: (item) =>
      setSelection({ groupId: item.group_id, roundNo: item.suggested_round_no ?? 1 }),
    roundNo,
    selectRound: (next) => {
      if (group) setSelection({ groupId: group.group_id, roundNo: next });
    },
    roundState,
    submit,
  };
}
