/** 모든 표의 이름 열 기본 너비. 동명이인 구분용 연도가 이름 뒤에 붙어도 들어간다. */
export const NAME_WIDTH = 112;
/** 이름에 맞춰 늘리는 상한. 이보다 긴 이름은 그라데이션으로 흐리게 두고, 열을 끌어서 본다. */
export const NAME_MAX_WIDTH = 180;
/** 칸 좌우 여백(px-2)과 테두리, 반올림 여유. */
const NAME_CELL_EXTRA = 20;
const NAME_FONT = '600 14px Pretendard, sans-serif';

let measureContext: CanvasRenderingContext2D | null = null;

/** 가장 긴 이름에 맞춘 이름 열 너비와, 상한을 넘는 이름이 있는지. */
export function nameColumnWidth(names: readonly string[]): { width: number; isOver: boolean } {
  measureContext ??= document.createElement('canvas').getContext('2d');
  if (!measureContext) return { width: NAME_WIDTH, isOver: false };
  measureContext.font = NAME_FONT;
  let needed = NAME_WIDTH;
  for (const name of names) {
    needed = Math.max(needed, Math.ceil(measureContext.measureText(name).width) + NAME_CELL_EXTRA);
  }
  return { width: Math.min(needed, NAME_MAX_WIDTH), isOver: needed > NAME_MAX_WIDTH };
}
