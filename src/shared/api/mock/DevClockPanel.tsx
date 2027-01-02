import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { FlaskConical, Move, X } from 'lucide-react';

import {
  getCurrentPage,
  isMixedMode,
  isMockPage,
  MOCK_PAGES,
  subscribeCurrentPage,
} from '@/shared/api/mixedMode';
import { PAGE_LABELS } from '@/shared/config/pageLabels';
import { type DevCase, devCasesOf, devCaseStorage, devCaseTitle } from '@/shared/db/devCases';
import { getDevDbState, subscribeDevDbState } from '@/shared/db/devDatabase';
import { DEV_SCENARIOS, devScenarioOf, type DevScenario } from '@/shared/db/devScenarios';
import { clearDevSnapshot, DEV_SCENARIO_KEY } from '@/shared/db/devSnapshot';
import { todayKst } from '@/shared/lib/clock';
import { readStorage, writeStorage } from '@/shared/lib/storage';
import { Btn } from '@/shared/ui/Btn';
import { FloatingScrollbars } from '@/shared/ui/scrollbar/FloatingScrollbars';

import { nearestCorner, nextCorner, panelCornerOf, type PanelCorner } from './devPanelCorner';

/** 패널을 펼쳐 두었는지. 새로고침해도 남긴다. */
const PANEL_OPEN_KEY = 'boaz_dev_panel_open';
/** 패널을 둔 화면 모서리. 새로고침해도 남긴다. */
const PANEL_CORNER_KEY = 'boaz_dev_panel_corner';
/** 경우 바로가기 목록을 펼쳐 두었는지. 새로고침해도 남긴다. */
const CASES_OPEN_KEY = 'boaz_dev_cases_open';
/** 패널 층. 앱의 어떤 층(팝업 z 9999, 스크롤 막대 z 10000)보다 위이고, 패널 안 스크롤 막대 층만 그 위다. */
const PANEL_Z = 2147483646;
const PANEL_SCROLLBAR_Z = PANEL_Z + 1;
/** 이만큼(px) 넘게 움직여야 끌기로 본다. 그보다 작으면 누르기(열기·닫기)다. */
const DRAG_THRESHOLD_PX = 5;

const CORNER_CLASS: Record<PanelCorner, string> = {
  'top-left': 'top-4 left-4',
  'top-right': 'top-4 right-6',
  'bottom-left': 'bottom-4 left-4',
  'bottom-right': 'bottom-4 right-6',
};

/** 누른 곳과 끌기 중인 패널의 왼쪽 위 좌표. */
interface DragState {
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  left: number | null;
  top: number | null;
}

/**
 * 누른 채 끌어 패널을 옮기고, 놓으면 가까운 화면 모서리로 붙인다. 끌기로 끝난 누르기는 클릭으로 치지 않는다.
 * 키보드는 패널의 "옮기기" 버튼으로 모서리를 시계 방향으로 바꾼다.
 */
function useCornerDrag() {
  const [corner, setCorner] = useState(() => panelCornerOf(readStorage(PANEL_CORNER_KEY)));
  const [drag, setDrag] = useState<DragState | null>(null);
  const wasDragged = useRef(false);

  function place(next: PanelCorner) {
    setCorner(next);
    writeStorage(PANEL_CORNER_KEY, next);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    const box = (
      event.currentTarget.closest('[data-dev-panel]') ?? event.currentTarget
    ).getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    wasDragged.current = false;
    setDrag({
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - box.left,
      offsetY: event.clientY - box.top,
      left: null,
      top: null,
    });
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (!drag) return;
    // 놓는 신호 없이 버튼이 풀린 경우(문맥 메뉴 등) 끌기를 끝낸다.
    if (event.buttons === 0) {
      setDrag(null);
      return;
    }
    const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (drag.left === null && moved < DRAG_THRESHOLD_PX) return;
    wasDragged.current = true;
    setDrag({ ...drag, left: event.clientX - drag.offsetX, top: event.clientY - drag.offsetY });
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    if (drag?.left != null) {
      place(nearestCorner(event.clientX, event.clientY, window.innerWidth, window.innerHeight));
    }
    setDrag(null);
  }

  /** 방금 끌기였으면 이번 클릭을 무시한다. 키보드 클릭(detail 0)은 끌기와 상관없다. */
  function isClickFromDrag(event: { detail: number }): boolean {
    if (event.detail === 0) return false;
    const dragged = wasDragged.current;
    wasDragged.current = false;
    return dragged;
  }

  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: () => setDrag(null),
  };
  const isDragging = drag?.left != null;
  const position = isDragging ? { left: drag.left ?? 0, top: drag.top ?? 0 } : undefined;
  const placeClass = isDragging ? 'cursor-grabbing select-none' : CORNER_CLASS[corner];
  return { corner, place, handlers, position, placeClass, isClickFromDrag };
}

const STORAGE_BLOCKED =
  '브라우저 저장소를 쓸 수 없어 저장하지 못했습니다.\n저장소 차단 설정(시크릿 모드 등)을 확인한 뒤 다시 시도해 주세요.';

/**
 * 개발 모드(임시 API)에서 시점 시나리오를 오가는 패널. main.tsx의 임시 API 분기에서만 불러온다.
 * 시나리오를 바꾸면 그 시나리오의 날짜와 저장본으로 새로고침한다(시나리오마다 바꾼 데이터가 남음).
 * 경우 바로가기는 그 화면이 다시 읽는 저장값을 써 두고 새로고침해, 데이터를 바꾸지 않고 화면만 연다(devCases.ts).
 * "처음 상태로"는 지금 시나리오의 저장본만 지워 시드와 시나리오 처리로 다시 만든다.
 * 지금 시나리오와 업무상 오늘은 이 탭을 연 때의 값이다(다른 탭에서 바꿔도 그대로). 저장·읽기 실패는 접혀 있어도 보인다.
 * 앱의 어떤 층(팝업 창, 스크롤 막대 포함)보다 위에 그리고, 기본은 작은 버튼으로 접어 둔다.
 */
export default function DevClockPanel() {
  const { scenarioId, loadFailed, saveFailed } = useSyncExternalStore(
    subscribeDevDbState,
    getDevDbState,
  );
  const current = devScenarioOf(scenarioId);
  const problem = loadFailed
    ? '저장본을 읽지 못해 처음 상태로 열었습니다. 기존 저장본을 지키려고 이 탭에서 바꾼 내용은 저장하지 않습니다. 새로고침해 다시 읽거나, 저장본을 버리려면 아래에서 처음 상태로 되돌리세요.'
    : saveFailed
      ? '저장하지 못했습니다. 새로고침하면 저장하지 못한 변경이 사라집니다.'
      : null;
  const [isOpen, setIsOpen] = useState(readStorage(PANEL_OPEN_KEY) === 'true');
  const [isCasesOpen, setIsCasesOpen] = useState(readStorage(CASES_OPEN_KEY) === 'true');
  // 섞는 모드에서는 시나리오를 바꿀 수 없고(devDatabase.ts), 임시 API로 보내는 화면의 경우만 열 수 있다.
  const isMixed = isMixedMode();
  const cases = devCasesOf(current, todayKst()).filter(
    (item) => !isMixed || MOCK_PAGES.includes(item.page),
  );
  const scenarios = isMixed ? [current] : DEV_SCENARIOS;
  const page = useSyncExternalStore(subscribeCurrentPage, getCurrentPage);
  const dataSource = isMockPage(page) ? '임시 데이터' : '실제 서버';
  const { corner, place, handlers, position, placeClass, isClickFromDrag } = useCornerDrag();
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(isOpen);

  // 열고 닫을 때 포커스를 새로 보이는 버튼으로 옮긴다(누른 요소가 사라져 포커스가 body로 빠지지 않게). 처음 그릴 때는 옮기지 않는다.
  useEffect(() => {
    if (wasOpen.current !== isOpen) (isOpen ? closeButtonRef : openButtonRef).current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  // 펼쳤을 때 포커스가 패널 안에 있으면 Esc로 닫는다(앱 팝업·드롭다운의 Esc와 겹치지 않게).
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (!document.activeElement?.closest('[data-dev-panel]')) return;
      setIsOpen(false);
      writeStorage(PANEL_OPEN_KEY, 'false');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  function toggle(open: boolean) {
    setIsOpen(open);
    writeStorage(PANEL_OPEN_KEY, String(open));
  }

  function choose(scenario: DevScenario) {
    if (scenario.id === current.id) return;
    // 날짜는 devDatabase.ts가 DB를 열 때 시나리오에 맞춘다.
    if (!writeStorage(DEV_SCENARIO_KEY, scenario.id)) {
      window.alert(STORAGE_BLOCKED);
      return;
    }
    // 시나리오가 확인할 화면을 정해 두었으면 그 화면으로 연다.
    if (scenario.page) window.location.hash = scenario.page;
    window.location.reload();
  }

  function openCase(item: DevCase) {
    if (!devCaseStorage(item).every(([key, value, area]) => writeStorage(key, value, area))) {
      window.alert(STORAGE_BLOCKED);
      return;
    }
    // 화면이 기록(history.state)에 남긴 옛 주차로 되돌리지 않게 새 기록으로 연다.
    window.history.pushState(null, '', `#${item.page}`);
    window.location.reload();
  }

  async function reset() {
    if (
      !window.confirm(
        `"${current.label}" 시나리오에서 바꾼 데이터를 지우고 처음 상태로 되돌릴까요?\n다른 시나리오의 데이터는 그대로 둡니다.${loadFailed ? '\n읽지 못한 저장본도 지워집니다.' : ''}`,
      )
    ) {
      return;
    }
    try {
      await clearDevSnapshot(current.id);
    } catch (error) {
      window.alert(
        `임시 DB 저장본을 지우지 못했습니다.\n${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    // 그 사이 다른 탭에서 시나리오를 바꿨어도 초기화한 시나리오를 다시 연다.
    // 섞는 모드는 저장된 선택을 읽지 않으므로(devDatabase.ts) 임시 API만 쓸 때 고른 값을 그대로 둔다.
    if (!isMixed) writeStorage(DEV_SCENARIO_KEY, current.id);
    window.location.reload();
  }

  if (!isOpen) {
    return (
      <>
        <button
          type="button"
          ref={openButtonRef}
          data-dev-panel
          {...handlers}
          onClick={(event) => {
            if (!isClickFromDrag(event)) toggle(true);
          }}
          title="누르면 열리고, 누른 채 끌면 화면 모서리로 옮겨집니다"
          aria-label={`개발용 시나리오 열기, 지금 ${current.label}${isMixed ? `, 이 화면은 ${dataSource}` : ''}${problem ? ', 저장 문제 있음' : ''}`}
          style={{ ...position, zIndex: PANEL_Z }}
          className={`fixed ${placeClass} flex touch-none items-center gap-1 rounded-sm border px-2 py-1 text-xs shadow-md ${problem ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'} focus-visible:outline-2 focus-visible:outline-slate-400`}
        >
          <FlaskConical aria-hidden size={14} />
          {current.label}
          {isMixed && <span className="text-slate-500">{dataSource}</span>}
          {problem && <strong>· {loadFailed ? '저장 안 함' : '저장 실패'}</strong>}
        </button>
        {/* 접혀 있어도 화면 낭독기가 문제를 알린다. */}
        <span role="alert" className="sr-only">
          {problem}
        </span>
      </>
    );
  }

  return (
    <section
      data-dev-panel
      aria-label="개발용 시나리오"
      style={{ ...position, zIndex: PANEL_Z }}
      className={`fixed ${placeClass} flex w-72 flex-col gap-2 rounded-lg border border-slate-300 bg-white p-3 text-xs text-slate-700 shadow-lg`}
    >
      {/* 머리줄을 누른 채 끌어 옮긴다. */}
      <div
        {...handlers}
        title="누른 채 끌면 화면 모서리로 옮겨집니다"
        className="-m-1 flex cursor-grab touch-none items-center select-none justify-between gap-1 rounded-sm p-1"
      >
        <h2 className="flex-1 text-sm font-semibold text-slate-900">개발용 시나리오</h2>
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => place(nextCorner(corner))}
          aria-label="개발용 시나리오를 다음 화면 모서리로 옮기기"
          className="rounded-sm p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-400"
        >
          <Move aria-hidden size={14} />
        </button>
        <button
          ref={closeButtonRef}
          onPointerDown={(event) => event.stopPropagation()}
          type="button"
          onClick={() => toggle(false)}
          aria-label="개발용 시나리오 닫기"
          className="rounded-sm p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-400"
        >
          <X aria-hidden size={14} />
        </button>
      </div>
      {isMixed && <p className="text-slate-500">이 화면의 데이터: {dataSource}</p>}
      <p className="text-slate-500">업무상 오늘 {todayKst()}</p>
      {current.date === null && (
        <p className="text-slate-500">
          실제 오늘 시나리오라 이 탭은 연 날짜로 고정됩니다. 날짜가 바뀐 뒤 새로고침하면 처음 상태로
          다시 만듭니다.
        </p>
      )}
      {problem && (
        <p
          role="alert"
          className="rounded-sm border border-red-200 bg-red-50 px-2 py-1.5 text-red-700"
        >
          {problem}
        </p>
      )}
      {/* 앱 막대 층(z 10000)은 패널 아래라, 패널 목록의 막대는 패널 위 층에 따로 그린다. */}
      <FloatingScrollbars zIndex={PANEL_SCROLLBAR_Z} within="[data-dev-panel]" />
      {/* 시나리오가 많아도 패널이 화면을 넘지 않게 목록만 스크롤한다. */}
      <div className="flex max-h-[min(60vh,28rem)] flex-col gap-2 overflow-y-auto pr-1">
        <details
          open={isCasesOpen}
          onToggle={(event) => {
            setIsCasesOpen(event.currentTarget.open);
            writeStorage(CASES_OPEN_KEY, String(event.currentTarget.open));
          }}
        >
          <summary className="cursor-pointer rounded-sm px-1 py-1 font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400">
            경우 바로가기 {cases.length}개
          </summary>
          <ul className="mt-1 flex flex-col gap-1">
            {cases.map((item) => (
              <li key={`${item.page} ${devCaseTitle(item)}`}>
                <button
                  type="button"
                  onClick={() => openCase(item)}
                  className="flex w-full flex-col items-start gap-0.5 rounded-sm border border-slate-200 px-2 py-1.5 text-left hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-slate-400"
                >
                  <span className="font-semibold text-slate-900">{devCaseTitle(item)}</span>
                  <span className="text-slate-500">
                    {PAGE_LABELS[item.page]}: {item.where}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
        <ul className="flex flex-col gap-1">
          {scenarios.map((scenario) => {
            const isCurrent = scenario.id === current.id;
            return (
              <li key={scenario.id}>
                <button
                  type="button"
                  onClick={() => choose(scenario)}
                  aria-current={isCurrent ? 'true' : undefined}
                  className={`flex w-full flex-col items-start gap-0.5 rounded-sm border px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-slate-400 ${
                    isCurrent
                      ? 'border-slate-400 bg-slate-100'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex w-full justify-between gap-2 font-semibold text-slate-900">
                    {scenario.label}
                    <span className="font-normal text-slate-500">
                      {scenario.date ?? '실제 오늘'}
                    </span>
                  </span>
                  <span className="text-slate-500">{scenario.description}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <Btn size="xs" variant="outline" onClick={() => void reset()}>
        지금 시나리오를 처음 상태로
      </Btn>
    </section>
  );
}
