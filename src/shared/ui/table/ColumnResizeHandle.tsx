import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

export interface ColumnResizeHandleProps {
  /** 열 이름. 화면 읽기 프로그램에 「○○ 열 너비 조절」로 읽힌다. */
  label: string;
  /** 지금 열 너비(px). 아직 재지 않았으면 비운다. */
  width?: number;
  /** 이 손잡이를 끄는 중. 막대를 칸 높이만큼 진하게 보인다. */
  isActive: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLSpanElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLSpanElement>) => void;
}

/**
 * 표 머리 칸 오른쪽 끝의 열 너비 손잡이. 출결 입력 표의 손잡이와 같은 모양이다:
 * 평소에는 짧고 연한 막대, 올리면 조금 길고 진해지고, 끄는 동안 칸 높이만큼 진하게 보인다.
 * 머리 칸(th)에 relative를 주고 그 안 끝에 넣는다. 끌기·키보드 ←·→ 처리는 useColumnResize가 준다.
 */
export function ColumnResizeHandle({
  label,
  width,
  isActive,
  onPointerDown,
  onKeyDown,
}: ColumnResizeHandleProps) {
  return (
    // 막대를 열 경계선 위에 가운데로 둔다. 마지막 열은 표 밖으로 나가 가로 스크롤을 만들지 않게 칸 안쪽 끝에 둔다.
    <span
      role="separator"
      data-column-resize-handle=""
      aria-orientation="vertical"
      aria-label={`${label} 열 너비 조절`}
      aria-valuenow={width}
      title="열 너비 조절"
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="group/resize absolute inset-y-0 -right-1.5 z-20 flex w-3 cursor-col-resize touch-none select-none items-center justify-center focus-visible:outline-none [th:last-child_&]:right-0 [th:last-child_&]:justify-end"
    >
      <span
        aria-hidden="true"
        className={`w-0.5 rounded-full transition-all ${
          isActive
            ? 'h-full bg-slate-400'
            : 'h-3 bg-slate-200 group-hover/resize:h-4.5 group-hover/resize:bg-slate-400 group-focus-visible/resize:h-4.5 group-focus-visible/resize:bg-slate-500 forced-colors:bg-[CanvasText]'
        }`}
      />
    </span>
  );
}
