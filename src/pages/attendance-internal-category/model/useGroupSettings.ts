import { useCallback, useEffect, useRef, useState } from 'react';

import {
  addGroupMember,
  assignGroupLeader,
  correctPlannedSessions,
  fetchGroupDetail,
  removeGroupMember,
  renameGroup,
} from '@/entities/study-team/api/groupApi';
import type { GroupDetailDto } from '@/entities/study-team/model/groupDto';
import { isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { errorCodeLine } from '@/shared/lib/formatApiError';

/** 스터디 설정 창 상태. 그룹 상세(ATT-25)를 읽어 version을 들고, 바꾸는 요청마다 다시 읽는다. */
interface GroupSettingsState {
  detail: GroupDetailDto | null;
  /** 그룹 상세를 읽지 못한 오류. 창 안에 안내와 다시 불러오기 버튼을 보인다. */
  loadError: unknown;
  /** 그룹 상세를 다시 읽는다. 읽었으면 true. */
  reload: () => Promise<boolean>;
  /** 회원(member.id)의 반기 등록 id. 명단에 없으면 null. */
  enrollmentOf: (memberId: number | undefined) => number | null;
  addMember: (enrollmentId: number) => Promise<boolean>;
  removeMember: (enrollmentId: number) => Promise<void>;
  /** 변경사항을 차례로 보낸다. 앞 응답의 version으로 다음 요청을 보낸다. */
  saveSettings: (changes: {
    name: string | null;
    plannedSessions: number | null;
    add: readonly number[];
    remove: readonly number[];
    leader: number | null;
  }) => Promise<boolean>;
  assignLeader: (enrollmentId: number) => Promise<void>;
}

const CONFLICT_MESSAGE =
  '다른 사람이 먼저 고쳤습니다. 최신 내용을 다시 불러왔으니 확인 후 다시 시도해 주세요.';

/** groupId가 null이면 아무것도 읽지 않는다. 바꾸기에 성공하면 onChanged로 출결 표도 다시 읽게 한다. */
export function useGroupSettings(
  groupId: string | null,
  onChanged: () => void,
): GroupSettingsState {
  const [detail, setDetail] = useState<GroupDetailDto | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);

  /** 마지막 조회 번호. 창을 닫거나 다른 팀을 열거나 다시 읽으면 앞선 조회의 결과를 버린다. */
  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    if (!groupId) return false;
    const requestId = ++requestRef.current;
    const isStale = () => requestRef.current !== requestId;
    try {
      const next = await fetchGroupDetail(groupId);
      if (isStale()) return true;
      setDetail(next);
      setLoadError(null);
      return true;
    } catch (error) {
      // 버린 조회는 실패로 알리지 않는다. 결과는 뒤에 시작한 조회가 정한다.
      if (isStale()) return true;
      setLoadError(error);
      return false;
    }
  }, [groupId]);

  useEffect(() => {
    setDetail(null);
    setLoadError(null);
    void reload();
    return () => {
      requestRef.current += 1;
    };
  }, [reload]);

  /** 요청 하나를 보내고 결과에 따라 다시 읽는다. 실패는 알림창으로 알리며, 동시 수정(409)은 다시 읽은 뒤 알린다. */
  const run = async (request: (id: string, version: number) => Promise<unknown>) => {
    if (!groupId || !detail) return false;
    try {
      await request(groupId, detail.version);
      const isReloaded = await reload();
      onChanged();
      if (!isReloaded)
        window.alert('저장했습니다. 팀 정보를 새로 불러오지 못했으니 다시 불러와 주세요.');
      return true;
    } catch (error) {
      const isConflict = isApiError(error, { code: 'OPTIMISTIC_LOCK_CONFLICT' });
      if (!isConflict) alertApiError(error);
      const isReloaded = await reload();
      onChanged();
      // 동시 수정 안내는 최신 내용을 불러왔다고 말하므로, 다시 읽기에 실패했으면 서버 오류를 그대로 알린다.
      if (isConflict && isReloaded)
        window.alert(`${CONFLICT_MESSAGE}\n\n오류: ${errorCodeLine(error)}`);
      else if (isConflict) alertApiError(error);
      return false;
    }
  };

  return {
    detail,
    loadError,
    reload,
    enrollmentOf: (memberId) =>
      detail?.members.find((member) => member.member_id === memberId)?.enrollment_id ?? null,
    addMember: (enrollmentId) => run((id, version) => addGroupMember(id, enrollmentId, version)),
    saveSettings: ({ name, plannedSessions, add, remove, leader }) =>
      run(async (id, version) => {
        let next = version;
        if (name !== null) next = (await renameGroup(id, name, next)).version;
        if (plannedSessions !== null)
          next = (await correctPlannedSessions(id, plannedSessions, next)).version;
        for (const enrollmentId of add)
          next = (await addGroupMember(id, enrollmentId, next)).version;
        if (leader !== null) next = (await assignGroupLeader(id, leader, next)).version;
        for (const enrollmentId of remove)
          next = (await removeGroupMember(id, enrollmentId, next)).version;
      }),
    removeMember: async (enrollmentId) => {
      await run((id, version) => removeGroupMember(id, enrollmentId, version));
    },
    assignLeader: async (enrollmentId) => {
      await run((id, version) => assignGroupLeader(id, enrollmentId, version));
    },
  };
}
