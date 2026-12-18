import { useState } from 'react';

import { DEV_TODAY_KEY, devTodayOverride, todayKst } from '@/shared/lib/clock';
import { isValidIsoDate } from '@/shared/lib/date';
import { removeStorage, writeStorage } from '@/shared/lib/storage';
import { Btn } from '@/shared/ui/Btn';

/**
 * 개발 모드(임시 API)에서 업무상 오늘을 바꾸는 작은 패널. main.tsx의 임시 API 분기에서만 불러온다.
 * 바꾸거나 해제하면 새로고침한다(임시 DB도 시드 상태로 다시 만들어진다).
 */
export default function DevClockPanel() {
  const saved = devTodayOverride();
  const [value, setValue] = useState(saved ?? todayKst());
  const [error, setError] = useState<string | null>(null);

  function apply() {
    if (!isValidIsoDate(value)) return;
    if (!writeStorage(DEV_TODAY_KEY, value)) {
      setError('저장소를 쓸 수 없어 저장하지 못했습니다.');
      return;
    }
    window.location.reload();
  }

  function clear() {
    if (!removeStorage(DEV_TODAY_KEY)) {
      setError('저장소를 쓸 수 없어 해제하지 못했습니다.');
      return;
    }
    window.location.reload();
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col gap-1 rounded-md border border-slate-300 bg-white p-2 text-xs shadow-lg">
      <label htmlFor="dev-clock-date" className="font-semibold">
        개발 기준 날짜
      </label>
      <div className="flex items-center gap-1">
        <input
          id="dev-clock-date"
          type="date"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          className="rounded border border-slate-300 px-1 py-1"
        />
        <Btn size="xs" onClick={apply} disabled={!isValidIsoDate(value)}>
          적용
        </Btn>
        {saved && (
          <Btn size="xs" variant="outline" onClick={clear}>
            해제
          </Btn>
        )}
      </div>
      {saved && <span className="text-slate-600">실제 오늘 대신 {saved} 사용 중</span>}
      {error && <span className="text-red-600">{error}</span>}
    </div>
  );
}
