/** 팀장 제출 화면(ADV 주차, 스터디 회차)이 같이 쓰는 초안과 제출 처리. */
import { useEffect, useRef, useState } from 'react';

import { isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { confirmLeave, registerLeaveGuard } from '@/shared/lib/leaveGuard';

export type SubmissionStatus = 'PENDING' | 'CONFIRMED' | null;

const BLOCKED_LABEL: Record<string, string> = {
  LEADER_ENTRY_NOT_OPEN: '팀장 입력이 시작되기 전 주차입니다.',
  WEEK_NOT_STARTED: '아직 시작하지 않은 주차입니다.',
  SEASON_WEEK_VOIDED: '휴강 주차입니다.',
  SUBMISSION_ALREADY_CONFIRMED: '이미 승인된 출결입니다.',
  SEASON_NOT_ACTIVE: '진행 중인 반기가 아닙니다.',
  PERIOD_ENDED: '스터디 진행 기간이 끝났습니다.',
};

/** 서버가 준 제출 불가 사유(blocked_reason)의 안내. 모르는 사유는 코드를 그대로 보인다. */
export const blockedTextOf = (reason: string | null): string | null =>
  reason === null ? null : (BLOCKED_LABEL[reason] ?? reason);

export interface FileDraft {
  file: File;
  /** 미리 보기용 주소(URL.createObjectURL). 바꾸거나 지우거나 화면을 떠날 때 풀어 준다. */
  url: string;
}

/** 아직 내지 않은 첨부 파일. 둘째 값으로 바꾸고, null을 넘기면 비운다. */
export function useFileDraft() {
  const [draft, setDraft] = useState<FileDraft | null>(null);
  useEffect(() => {
    if (draft) return () => URL.revokeObjectURL(draft.url);
  }, [draft]);
  const replace = (file: File | null) => setDraft(file && { file, url: URL.createObjectURL(file) });
  return [draft, replace] as const;
}

/** 제출하지 않은 입력이 있으면 새로고침·탭 닫기와 다른 메뉴·회차·팀으로 옮기기 전에 묻는다(R12-14). */
export function useDraftLeaveGuard(isDirty: boolean, message: string): void {
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const unregister = registerLeaveGuard(() => window.confirm(message));
    return () => {
      window.removeEventListener('beforeunload', warn);
      unregister();
    };
  }, [isDirty, message]);
}

/** 회차·팀·기간을 바꾸면 입력 초안이 사라지므로, 제출하지 않은 입력이 있으면 먼저 묻는다. */
export const moveAfterConfirm = (move: () => void) => {
  if (confirmLeave(move)) move();
};

/** key(팀·주차나 스터디·회차)를 다시 읽는다. 제출하는 사이 다른 곳으로 옮겼으면 그곳의 초안이 사라지지 않게 읽지 않는다. */
export function useReloadOf(key: string | null, reload: () => void): () => void {
  const currentKeyRef = useRef(key);
  useEffect(() => {
    currentKeyRef.current = key;
  }, [key]);
  return () => {
    if (currentKeyRef.current === key) reload();
  };
}

/** 제출 요청 하나를 보낸다. 실패를 알리고, 제출 상태가 바뀐 충돌(conflictCodes)일 때만 다시 읽는다. 그 밖의 실패는 입력을 그대로 둔다(R10-4). */
export function useSubmitRequest(conflictCodes: readonly string[], onConflict: () => void) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  async function send(request: () => Promise<void>): Promise<void> {
    setIsSubmitting(true);
    try {
      await request();
    } catch (cause) {
      alertApiError(cause);
      if (conflictCodes.some((code) => isApiError(cause, { code }))) onConflict();
    } finally {
      setIsSubmitting(false);
    }
  }
  return { isSubmitting, send };
}
