import { useState } from 'react';

import { clearDevSnapshot, DEV_SCENARIO_KEY } from '@/shared/db/devSnapshot';
import { DEV_TODAY_KEY, devTodayOverride, todayKst } from '@/shared/lib/clock';
import { isValidIsoDate } from '@/shared/lib/date';
import { removeStorage, writeStorage } from '@/shared/lib/storage';
import { Btn } from '@/shared/ui/Btn';

/**
 * 시작 상태. 고르면 임시 DB를 시드로 되돌리고 기준 날짜를 그 날로 맞춘다(날짜 null은 실제 오늘).
 * 시드 반기 일정(db/seed.sql, db/seed-dev.sql): 26-2 방학 2026-07-06~08-23·학기 08-31~12-13, 27-1 방학 2027-01-04~.
 */
const START_STATES: readonly { id: string; label: string; date: string | null }[] = [
  { id: 'today', label: '실제 오늘', date: null },
  { id: '26-2-semester', label: '26-2 학기 진행 중 (2026-11-02)', date: '2026-11-02' },
  { id: '26-2-ended', label: '26-2 학기 종료 다음 날 (2026-12-14)', date: '2026-12-14' },
  { id: '27-1-vacation', label: '27-1 방학 1주차 (2027-01-04)', date: '2027-01-04' },
];

const STORAGE_BLOCKED =
  '브라우저 저장소를 쓸 수 없어 저장하지 못했습니다.\n저장소 차단 설정(시크릿 모드 등)을 확인한 뒤 다시 시도해 주세요.';

/**
 * 개발 모드(임시 API)에서 업무상 오늘과 임시 DB 시작 상태를 바꾸는 작은 패널. main.tsx의 임시 API 분기에서만 불러온다.
 * 기준 날짜만 바꾸면 임시 DB는 그대로 두고 새로고침한다(반기를 넘긴 뒤 날짜를 옮겨 다음 반기를 시험할 때 씀).
 * 시작 상태를 고르면 임시 DB 저장본을 지우고 새로고침한다(시드 상태로 다시 만들어짐). "해제"는 기준 날짜만 지우고 임시 DB는 그대로 둔다.
 */
export default function DevClockPanel() {
  const saved = devTodayOverride();
  const [value, setValue] = useState(saved ?? todayKst());

  function apply() {
    if (!isValidIsoDate(value)) return;
    if (!writeStorage(DEV_TODAY_KEY, value)) {
      window.alert(
        '브라우저 저장소를 쓸 수 없어 기준 날짜를 저장하지 못했습니다.\n저장소 차단 설정(시크릿 모드 등)을 확인한 뒤 다시 시도해 주세요.',
      );
      return;
    }
    window.location.reload();
  }

  async function restart(id: string, date: string | null) {
    // 저장본을 먼저 지운다. 지우기에 실패하면 날짜·시작 상태도 바꾸지 않아 지금 DB와 날짜가 어긋나지 않는다.
    try {
      await clearDevSnapshot();
    } catch (error) {
      window.alert(
        `임시 DB 저장본을 지우지 못했습니다. 기준 날짜와 시작 상태도 바꾸지 않았습니다.\n${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    const saved =
      (date ? writeStorage(DEV_TODAY_KEY, date) : removeStorage(DEV_TODAY_KEY)) &&
      writeStorage(DEV_SCENARIO_KEY, id);
    // 저장본은 이미 지웠으므로 날짜를 저장하지 못해도 새로고침해 시드로 다시 시작한다.
    if (!saved) window.alert(`${STORAGE_BLOCKED}\n임시 DB는 처음 상태로 다시 시작합니다.`);
    window.location.reload();
  }

  function chooseStart(index: string) {
    const state = START_STATES[Number(index)];
    if (!state) return;
    if (!window.confirm(`임시 DB를 처음 상태로 되돌리고 "${state.label}"로 시작할까요?`)) return;
    void restart(state.id, state.date);
  }

  function clear() {
    if (!removeStorage(DEV_TODAY_KEY)) {
      window.alert(
        '브라우저 저장소를 쓸 수 없어 기준 날짜를 해제하지 못했습니다.\n저장소 차단 설정(시크릿 모드 등)을 확인한 뒤 다시 시도해 주세요.',
      );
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
          onChange={(event) => setValue(event.target.value)}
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
      <label htmlFor="dev-start-state" className="mt-1 font-semibold">
        시작 상태(임시 DB 초기화)
      </label>
      <select
        id="dev-start-state"
        value=""
        onChange={(event) => chooseStart(event.target.value)}
        className="rounded border border-slate-300 px-1 py-1"
      >
        <option value="" disabled>
          골라서 처음부터 시작
        </option>
        {START_STATES.map((state, index) => (
          <option key={state.label} value={index}>
            {state.label}
          </option>
        ))}
      </select>
    </div>
  );
}
