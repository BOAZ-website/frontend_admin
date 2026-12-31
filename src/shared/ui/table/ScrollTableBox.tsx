import type { ReactNode } from 'react';

/** 화면이 낮아도 표가 이보다 작아지지 않는 높이(px). 그보다 낮은 화면에서는 페이지가 스크롤된다. */
const MIN_HEIGHT_PX = 224;

export interface ScrollTableBoxOptions {
  /**
   * 주면 표 높이를 화면에 맞춘다: 화면 높이에서 뺄 표 위·아래 영역 높이(px, 제목·탭·필터 줄과 아래 여백).
   * 1440×900에서 표 상자 위쪽 위치와 그 아래 여백을 더해 잰다. 그 영역 높이가 바뀌면 다시 잰다.
   * 없으면 높이는 그대로 두고 가로로만 넘긴다(className에 max-h-*를 주면 그 높이로 자른다).
   */
  reservedPx?: number;
  /** 스크롤 상자에 덧붙일 클래스(예: `max-h-96`, `select-none relative`). 테두리·모서리는 바깥 상자(TABLE_BOX)에 둔다. */
  className?: string;
}

interface ScrollTableBoxProps extends ScrollTableBoxOptions {
  /** 표(table) 하나. 세로로 넘길 때 그 머리 줄(thead)은 위에 고정된다. */
  children: ReactNode;
}

/**
 * 넘치는 표의 스크롤 상자. 관리자 화면 표는 넘길 때 모두 이 상자를 쓴다(표 바로 바깥에 overflow-auto를 직접 쓰지 않는다).
 * 막대는 앱 전체의 FloatingScrollbars가 표 위에 겹쳐 그리고, 세로 막대는 머리 줄 아래에서 시작한다.
 * 상자는 Tab으로 들어올 수 있어 포커스 받을 곳이 없는 표도 방향키로 넘긴다(WCAG 2.1.1).
 * Table·DataTable은 scroll 옵션으로 이 상자를 쓴다. 직접 만든 <table>은 TABLE_BOX 상자 안에서 이 상자로 감싼다.
 */
export function ScrollTableBox({ children, reservedPx, className = '' }: ScrollTableBoxProps) {
  return (
    <div
      tabIndex={0}
      // 머리 줄 바탕(bg-white)은 머리 칸에 바탕이 없는 표에서도 아래 줄이 비쳐 보이지 않게 한다.
      // :where()로 우선순위를 0으로 두어 thead에 직접 준 바탕(bg-slate-100, R12-19)이 이기게 한다.
      // border-collapse 표의 줄 테두리는 머리 줄을 고정해도 본문과 함께 밀려 올라가므로, 아래 선은 after로 머리 줄에 직접 그린다(바탕색이 사라지는 고대비 모드에서도 보이게 테두리로).
      className={`overflow-auto [&>table>thead]:sticky [&>table>thead]:top-0 [&>table>thead]:z-10 [:where(&>table>thead)]:bg-white [&>table>thead]:after:pointer-events-none [&>table>thead]:after:absolute [&>table>thead]:after:inset-x-0 [&>table>thead]:after:bottom-0 [&>table>thead]:after:z-30 [&>table>thead]:after:border-b [&>table>thead]:after:border-slate-200 [&>table>thead]:after:content-[''] ${className}`}
      style={
        reservedPx === undefined
          ? undefined
          : { maxHeight: `max(${MIN_HEIGHT_PX}px, calc(100dvh - ${reservedPx}px))` }
      }
    >
      {children}
    </div>
  );
}
