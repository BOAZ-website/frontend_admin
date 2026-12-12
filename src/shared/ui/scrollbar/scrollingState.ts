import { SCROLLBAR_HIDE_DELAY_MS } from './scrollbarStyles';

/*
 * 스크롤하는 동안만 막대를 보이게 막대 층에 data-scrolling을 붙였다가, 멈추고 잠시 뒤 뗀다.
 * 다시 그리지 않도록 React 상태 대신 data 속성을 바로 바꾼다.
 */
const hideTimers = new WeakMap<Element, number>();

/** 스크롤 이벤트마다 부른다. */
export function showScrollbarWhileScrolling(target: HTMLElement): void {
  target.dataset.scrolling = '';
  window.clearTimeout(hideTimers.get(target));
  hideTimers.set(
    target,
    window.setTimeout(() => delete target.dataset.scrolling, SCROLLBAR_HIDE_DELAY_MS),
  );
}

/** 막대를 바로 감추고 남은 타이머를 지운다. 막대를 치울 때(effect 정리) 부른다. */
export function stopShowingScrollbar(target: HTMLElement): void {
  window.clearTimeout(hideTimers.get(target));
  hideTimers.delete(target);
  delete target.dataset.scrolling;
}
