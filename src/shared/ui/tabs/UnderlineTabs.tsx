import type { ReactNode } from 'react';

export interface UnderlineTabItem<T extends string> {
  id: T;
  label: string;
}

interface UnderlineTabsProps<T extends string> {
  items: readonly UnderlineTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** 탭 묶음의 이름. 화면 읽기 프로그램이 읽는다. */
  label: string;
  /** 탭 줄 오른쪽 끝에 함께 두는 것(내려받기 버튼 등). 탭 줄 아래 선은 이것까지 이어진다. */
  trailing?: ReactNode;
}

/**
 * 보는 내용을 바꾸는 밑줄 탭. 서류 평가 앱 `SegmentedTabs`와 같은 모양·동작이다(`docs/05-design-system.md` 6절 "탭").
 * 글자 14px semibold, 탭 사이 32px, 고른 탭은 `slate-900` 글자와 `slate-500` 막대, 나머지는 `slate-500` 글자.
 * 고른 탭은 aria-pressed로 표시하고, 탭 사이는 Tab 키로 옮긴다.
 * Tab으로 왔을 때는 서류 평가 앱 지원자 상세 탭처럼 글자 둘레에 위아래 6px, 양옆 10px를 띄워 선을 그린다(전역 안쪽 선은 index.css에서 뺌).
 * 고대비 모드는 그 상자 대신 전역 윤곽선을 쓰고, 막대는 시스템 글자색으로 그린다.
 */
export function UnderlineTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  trailing,
}: UnderlineTabsProps<T>) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-slate-200 px-1">
      <div role="group" aria-label={label} className="flex items-center gap-8">
        {items.map(({ id, label: itemLabel }) => {
          const isActive = value === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(id)}
              className={`underline-tab relative isolate shrink-0 cursor-pointer pb-3 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:before:pointer-events-none focus-visible:before:absolute focus-visible:before:-inset-x-[10px] focus-visible:before:-top-[6px] focus-visible:before:bottom-[calc(--spacing(3)-6px)] focus-visible:before:-z-1 focus-visible:before:rounded-[6px] focus-visible:before:border focus-visible:before:border-slate-400 focus-visible:before:bg-slate-100/70 forced-colors:before:hidden ${
                isActive ? 'text-slate-900' : 'text-slate-500'
              }`}
            >
              {itemLabel}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-slate-500 forced-colors:bg-[CanvasText] forced-colors:forced-color-adjust-none" />
              )}
            </button>
          );
        })}
      </div>
      {trailing != null && <div className="mb-1 shrink-0">{trailing}</div>}
    </div>
  );
}
