/**
 * 마우스를 올리면 뜨는 상자(달력 주차 요약, 공휴일 상자)의 공통 동작.
 * 상자는 마우스를 받지 않아(pointer-events: none) 마우스가 상자 위에 있는지는 좌표로 본다.
 */

/** 마우스를 올리고 상자를 띄우기까지 기다리는 시간. 기다리지 않고 바로 띄운다(0이면 다음 틱에 연다). */
export const HOVER_CARD_OPEN_DELAY_MS = 0;

/** ⋯ 단추와 메뉴 사이 빈틈을 지나는 동안 메뉴를 닫지 않고 기다리는 시간(ms). */
export const HOVER_MENU_CLOSE_DELAY_MS = 150;

/** 화면 좌표 (x, y)가 요소 안에 있는지. 요소가 없으면 false. */
export function isPointIn(element: Element | null | undefined, x: number, y: number): boolean {
  const rect = element?.getBoundingClientRect();
  return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * 마우스가 elements()의 모든 요소 밖으로 움직이면 onOutside를 한 번 부르고 감시를 멈춘다.
 * shouldWait()가 true인 동안(예: 상자를 보이려고 스크롤하는 중)은 판단을 미룬다.
 * 감시를 멈추는 함수를 돌려준다.
 */
export function trackPointerOutside(
  elements: () => readonly (Element | null | undefined)[],
  onOutside: () => void,
  shouldWait: () => boolean = () => false,
): () => void {
  const handleMove = (event: MouseEvent) => {
    if (shouldWait()) return;
    if (elements().some((element) => isPointIn(element, event.clientX, event.clientY))) return;
    stop();
    onOutside();
  };
  const stop = () => document.removeEventListener('mousemove', handleMove);
  document.addEventListener('mousemove', handleMove);
  return stop;
}
