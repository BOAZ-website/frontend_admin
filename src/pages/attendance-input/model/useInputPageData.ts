/**
 * ADV 출결 입력 화면 데이터. 담당 팀 목록(ATT-67)과 반기 주차(ATT-08), 고른 주차의 제출 내용(ATT-68)을 읽고,
 * 제출(ATT-69)을 보낸다. 방학/학기 전환과 팀·주차 선택도 여기서 정한다.
 */
import { useState } from 'react';

import { fetchMyAccount } from '@/entities/admin-account/api/adminAccountApi';
import { can } from '@/entities/admin-account/model/can';
import {
  type AdvLeaderWeek,
  fetchLeaderAdvWeek,
  type SubmitAdvWeekRequest,
  submitLeaderAdvWeek,
} from '@/entities/attendance/api/advLeaderApi';
import { fetchLeaderAdvGroups } from '@/entities/attendance/api/studyLeaderApi';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { fetchSeasonWeeks } from '@/entities/cohort/api/seasonApi';
import { fetchGroups } from '@/entities/study-team/api/groupApi';
import { groupByTrack, type Track } from '@/entities/track/model/track';
import { type LoadedState, useLoaded } from '@/shared/lib/useLoaded';

import { type AdvEntryWeek, advEntryWeeksOf, defaultAdvEntryWeek } from './advEntry';
import { useReloadOf } from './submissionDraft';

type Period = '방학' | '학기';

export interface AdvEntryTeam {
  id: number;
  name: string;
  track: Track;
  leaderName: string;
  weeks: AdvEntryWeek[];
}

interface AdvEntry {
  /** 부문 순서로 늘어놓은 팀. */
  teams: AdvEntryTeam[];
  /** 담당 팀 출결을 제출할 권한이 있는지. */
  canWrite: boolean;
}

async function loadEntry(): Promise<AdvEntry> {
  const [me, groups] = await Promise.all([fetchMyAccount(), fetchLeaderAdvGroups()]);
  const canWrite = can(me, 'ATTENDANCE_ADV_ENTRY_OWN_GROUP_WRITE');
  if (groups.length === 0) return { canWrite, teams: [] };

  // 담당 그룹 목록에는 팀장 이름이 없다. 그룹 목록(ATT-24)을 읽을 수 있는 계정만 거기서 찾고, 나머지는 본인이 팀장이다.
  const allGroups = can(me, 'ATTENDANCE_ADV_READ')
    ? await fetchGroups(groups[0].season.season_id, 'ADV_TEAM')
    : null;
  const leaderNameOf = (groupId: number) => {
    if (!allGroups) return me.display_name;
    const leader = allGroups.find((item) => item.group_id === groupId)?.leader;
    return leader ? displayNameOf(leader.name, leader.name_suffix) : '';
  };
  // 팀장은 주차를 담당 그룹 id로만 읽을 수 있어 팀마다 읽는다.
  const teams = await Promise.all(
    groups.map(async (group) => ({
      id: group.group_id,
      name: group.name,
      track: group.track,
      leaderName: leaderNameOf(group.group_id),
      weeks: advEntryWeeksOf(await fetchSeasonWeeks(group.season.season_id, group.group_id)),
    })),
  );
  return { canWrite, teams: groupByTrack(teams).flatMap((trackGroup) => trackGroup.items) };
}

async function loadWeek(key: string): Promise<AdvLeaderWeek> {
  const [groupId, weekId] = key.split(':').map(Number);
  return fetchLeaderAdvWeek(groupId, weekId);
}

export interface AdvInputState {
  entryState: LoadedState<AdvEntry>;
  period: Period;
  selectPeriod: (period: Period) => void;
  /** 고른 기간의 주차. */
  visibleWeeks: AdvEntryWeek[];
  team: AdvEntryTeam | null;
  selectTeam: (teamId: number) => void;
  week: AdvEntryWeek | null;
  selectWeek: (weekId: number) => void;
  weekState: LoadedState<AdvLeaderWeek>;
  /** 마지막 다시 읽기가 제출에 성공한 뒤의 것인지. 읽기 실패 안내 문구를 정한다. */
  isReloadAfterSubmit: boolean;
  /** 고른 주차를 제출한다. 실패하면 오류를 던지고, 성공하면 주차를 다시 읽는다. */
  submit: (request: SubmitAdvWeekRequest, photo: File | null) => Promise<void>;
  /** 다른 사람이 먼저 바꿔 제출이 거절됐을 때 최신 내용을 다시 읽는다. */
  reloadAfterConflict: () => void;
}

/** hostTeamId는 처음 고를 팀(HOST가 맡은 팀). 목록에 없으면 첫 팀을 고른다. */
export function useInputPageData(
  currentPeriod: Period | null,
  hostTeamId: number | null,
): AdvInputState {
  const entryState = useLoaded('adv-leader', loadEntry);
  const [period, setPeriod] = useState<Period>(currentPeriod ?? '방학');
  const [chosenTeamId, setChosenTeamId] = useState<number | null>(null);
  const [chosenWeekId, setChosenWeekId] = useState<number | null>(null);
  const [isReloadAfterSubmit, setIsReloadAfterSubmit] = useState(false);

  const teams = entryState.data?.teams ?? [];
  const team = teams.find((item) => item.id === (chosenTeamId ?? hostTeamId)) ?? teams[0] ?? null;
  const visibleWeeks = (team?.weeks ?? []).filter((item) => item.period === period);
  const week =
    visibleWeeks.find((item) => item.weekId === chosenWeekId) ?? defaultAdvEntryWeek(visibleWeeks);
  const weekKey = team && week ? `${team.id}:${week.weekId}` : null;
  const loadedWeek = useLoaded(weekKey, loadWeek);
  const weekState = { ...loadedWeek, reload: useReloadOf(weekKey, loadedWeek.reload) };

  async function submit(request: SubmitAdvWeekRequest, photo: File | null) {
    if (!team || !week) return;
    await submitLeaderAdvWeek(team.id, week.weekId, request, photo);
    setIsReloadAfterSubmit(true);
    weekState.reload();
  }

  return {
    entryState,
    period,
    selectPeriod: (next) => {
      setPeriod(next);
      setChosenWeekId(null);
    },
    visibleWeeks,
    team,
    selectTeam: setChosenTeamId,
    week,
    selectWeek: setChosenWeekId,
    weekState,
    isReloadAfterSubmit,
    submit,
    reloadAfterConflict: () => {
      setIsReloadAfterSubmit(false);
      weekState.reload();
    },
  };
}
