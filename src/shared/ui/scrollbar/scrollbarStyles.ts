/*
 * 스크롤 막대의 모양 기준값. 막대 색·두께·사라지는 시간을 바꿀 때는 이 파일만 고친다.
 * 브라우저 막대는 모든 상자에서 숨기고(app/styles/tailwind.css), 이 값으로 그린 막대를 내용 위에 띄운다(FloatingScrollbars).
 */

/** 막대 색: slate-200(#e2e8f0). 반기 관리 캘린더에서 정한 연한 회색이다. */
export const SCROLLBAR_THUMB_COLOR = 'bg-slate-200';

/** 막대 두께(px). */
export const SCROLLBAR_THUMB_PX = 7;

/** 상자 안쪽 가장자리와 막대 사이(px). */
export const SCROLLBAR_EDGE_PX = 2;

/** 막대가 너무 작아 잡기 어렵지 않도록 두는 가장 작은 길이(px). */
export const SCROLLBAR_MIN_THUMB_PX = 24;

/** 마지막 스크롤 뒤 막대가 흐려지기 시작할 때까지의 시간(ms). macOS 기본 막대와 비슷하게 둔다. */
export const SCROLLBAR_HIDE_DELAY_MS = 800;

/**
 * 막대 한 개의 클래스. 막대 층(group/scrollbar)에 data-scrolling이 있을 때 보이고, 떼면 0.5초(duration-500)에 걸쳐 사라진다.
 * 보이지 않을 때는 마우스를 받지 않아 아래 내용을 누를 수 있다. 고대비 모드에서는 글자색(CanvasText)으로 그린다.
 */
export const SCROLLBAR_THUMB_CLASS = `absolute left-0 top-0 touch-none rounded-full ${SCROLLBAR_THUMB_COLOR} pointer-events-none opacity-0 transition-opacity duration-500 group-data-[scrolling]/scrollbar:pointer-events-auto group-data-[scrolling]/scrollbar:opacity-100 group-data-[scrolling]/scrollbar:duration-0 forced-colors:bg-[CanvasText]`;
