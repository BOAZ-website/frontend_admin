import { useEffect, useRef, useState } from 'react';

import { alertApiError } from '@/shared/lib/alertApiError';

import { saveFailureOf } from './sheetRecords';

/** 출석부 칸 저장. BASE(ATT-38)와 ADV(ATT-42·86)가 같이 쓴다. reload는 출석부를 다시 읽는 함수다. */
export function useSheetSave<Request>(
  send: (request: Request) => Promise<{ results: Parameters<typeof saveFailureOf>[0] }>,
  isLoading: boolean,
  reload: () => void,
) {
  const [isSaving, setIsSaving] = useState(false);
  // 저장한 뒤 다시 읽기가 끝나기를 기다리는 쪽. 성공하든 실패하든 끝나면 깨운다.
  const waitersRef = useRef<(() => void)[]>([]);
  useEffect(() => {
    if (!isLoading) waitersRef.current.splice(0).forEach((resolve) => resolve());
  }, [isLoading]);

  /**
   * 실패하면 알리고, 성공하든 실패하든 출석부를 다시 읽는다. 옛 version으로 또 저장하지 않게 읽기가 끝날 때까지 잠근다.
   * onSaved는 잠금이 풀릴 때 함께 부른다(사유 창을 닫으면 누른 칸으로 포커스가 돌아간다).
   */
  const save = async (request: Request, onSaved: () => void) => {
    if (isSaving) return;
    setIsSaving(true);
    let isSaved = false;
    try {
      const { results } = await send(request);
      const failure = saveFailureOf(results);
      if (failure) throw failure;
      isSaved = true;
    } catch (cause) {
      alertApiError(cause);
    }
    await new Promise<void>((resolve) => {
      waitersRef.current.push(resolve);
      reload();
    });
    setIsSaving(false);
    if (isSaved) onSaved();
  };

  return { isSaving, save };
}
