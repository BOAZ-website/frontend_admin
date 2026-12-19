/** 개발용 패널을 둘 화면 모서리. 끌어 놓으면 가까운 모서리로 붙는다(DevClockPanel). */
export type PanelCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export const DEFAULT_PANEL_CORNER: PanelCorner = 'bottom-right';

/** 키보드로 옮길 때 도는 순서(시계 방향). */
const CORNER_ORDER: readonly PanelCorner[] = [
  'top-left',
  'top-right',
  'bottom-right',
  'bottom-left',
];

/** 저장된 값을 모서리로 읽는다. 모르는 값이면 기본 모서리. */
export function panelCornerOf(value: string | null): PanelCorner {
  return CORNER_ORDER.find((corner) => corner === value) ?? DEFAULT_PANEL_CORNER;
}

/** 놓은 점(x, y)에서 가장 가까운 모서리. 화면을 가로세로 반으로 나눠 정한다. */
export function nearestCorner(x: number, y: number, width: number, height: number): PanelCorner {
  const vertical = y < height / 2 ? 'top' : 'bottom';
  const horizontal = x < width / 2 ? 'left' : 'right';
  return `${vertical}-${horizontal}`;
}

/** 시계 방향 다음 모서리. */
export function nextCorner(corner: PanelCorner): PanelCorner {
  return CORNER_ORDER[(CORNER_ORDER.indexOf(corner) + 1) % CORNER_ORDER.length];
}
