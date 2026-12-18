import { useState } from 'react';

import { DEV_TODAY_KEY, devTodayOverride, todayKst } from '@/shared/lib/clock';
import { isValidIsoDate } from '@/shared/lib/date';
import { removeStorage, writeStorage } from '@/shared/lib/storage';

/**
 * 개발 모드(임시 API)에서 업무상 오늘을 바꾸는 작은 패널. main.tsx의 임시 API 분기에서만 불러온다.
 * 바꾸거나 해제하면 새로고침한다(임시 DB도 시드 상태로 다시 만들어진다).
 */
export default function DevClockPanel() {
  const saved = devTodayOverride();
  const [value, setValue] = useState(saved ?? todayKst());
  const [failed, setFailed] = useState(false);

  function apply() {
    if (!isValidIsoDate(value)) return;
    if (!writeStorage(DEV_TODAY_KEY, value)) {
      setFailed(true);
      return;
    }
    window.location.reload();
  }

  function clear() {
    removeStorage(DEV_TODAY_KEY);
    window.location.reload();
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col gap-1 rounded-md border border-slate-300 bg-white p-2 text-xs shadow-lg">
      <span className="font-semibold">개발 기준 날짜</span>
      <div className="flex items-center gap-1">
        <input
          type="date"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setFailed(false);
          }}
          className="rounded border border-slate-300 px-1 py-0.5"
        />
        <button
          type="button"
          onClick={apply}
          disabled={!isValidIsoDate(value)}
          className="rounded bg-slate-800 px-2 py-0.5 text-white disabled:opacity-40"
        >
          적용
        </button>
        {saved && (
          <button
            type="button"
            onClick={clear}
            className="rounded border border-slate-300 px-2 py-0.5"
          >
            해제
          </button>
        )}
      </div>
      {saved && <span className="text-slate-600">실제 오늘 대신 {saved} 사용 중</span>}
      {failed && <span className="text-red-600">저장소를 쓸 수 없어 저장하지 못했습니다.</span>}
    </div>
  );
}
