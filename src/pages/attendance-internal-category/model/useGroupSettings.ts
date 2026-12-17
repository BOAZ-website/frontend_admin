import { useCallback, useEffect, useState } from 'react';

import {
  addGroupMember,
  assignGroupLeader,
  correctPlannedSessions,
  fetchGroupDetail,
  removeGroupMember,
  renameGroup,
} from '@/entities/study-team/api/groupApi';
import type { GroupDetailDto } from '@/entities/study-team/model/groupDto';
import { ApiError } from '@/shared/api/apiError';

/** 스터디 설정 창 상태. 그룹 상세(ATT-25)를 읽어 version을 들고, 바꾸는 요청마다 다시 읽는다. */
export interface GroupSettingsState {
  detail: GroupDetailDto | null;
  /** 창 안 빨간 줄에 보일 오류 문구. 없으면 빈 문자열. */
  message: string;
  clearMessage: () => void;
  /** 회원(users.id)의 반기 등록 id. 명단에 없으면 null. */
  enrollmentOf: (memberId: string | undefined) => number | null;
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
  const [message, setMessage] = useState('');

  const reload = useCallback(async () => {
    if (!groupId) return;
    try {
      setDetail(await fetchGroupDetail(groupId));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '팀 정보를 불러오지 못했습니다.');
    }
  }, [groupId]);

  useEffect(() => {
    let isStale = false;
    setDetail(null);
    setMessage('');
    if (groupId) {
      fetchGroupDetail(groupId)
        .then((next) => {
          if (!isStale) setDetail(next);
        })
        .catch((error: unknown) => {
          if (!isStale)
            setMessage(error instanceof Error ? error.message : '팀 정보를 불러오지 못했습니다.');
        });
    }
    return () => {
      isStale = true;
    };
  }, [groupId]);

  /** 요청 하나를 보내고 결과에 따라 다시 읽는다. 동시 수정(409)이면 다시 읽고 안내한다. */
  const run = async (request: (id: string, version: number) => Promise<unknown>) => {
    if (!groupId || !detail) return false;
    try {
      await request(groupId, detail.version);
      setMessage('');
      await reload();
      onChanged();
      return true;
    } catch (error) {
      await reload();
      onChanged();
      if (error instanceof ApiError && error.code === 'OPTIMISTIC_LOCK_CONFLICT') {
        setMessage(CONFLICT_MESSAGE);
      } else {
        setMessage(error instanceof Error ? error.message : '요청을 처리하지 못했습니다.');
      }
      return false;
    }
  };

  return {
    detail,
    message,
    clearMessage: () => setMessage(''),
    enrollmentOf: (memberId) =>
      detail?.members.find((member) => String(member.member_id) === memberId)?.enrollment_id ??
      null,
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
