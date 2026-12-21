import type { CompositionEvent, KeyboardEvent } from 'react';

/** 조합 중에 Enter를 누른 입력칸. 조합이 끝나면(compositionend) 그때 입력을 끝낸다. */
const pendingInputs = new WeakSet<HTMLInputElement>();

/**
 * 한 줄 입력칸에서 Enter를 누르면 입력을 끝내는(포커스를 놓는) 속성. 입력칸에 `{...finishOnEnter}`로 붙인다.
 * 포커스가 빠지면 테두리·커서가 사라지고, 입력한 글자는 그대로 남는다. 창의 저장 버튼을 누르지는 않는다.
 * 한글처럼 글자를 조합하는 중에 Enter를 누르면 브라우저가 먼저 조합을 끝내므로, 바로 포커스를 놓으면
 * 마지막 글자가 빠지거나 두 번 들어갈 수 있다. 그래서 조합이 끝난 뒤에 놓는다.
 * 여러 줄 입력칸(textarea)에는 붙이지 않는다. Enter가 줄바꿈이기 때문이다.
 */
export const finishOnEnter = {
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (event.nativeEvent.isComposing) {
      pendingInputs.add(event.currentTarget);
      return;
    }
    event.currentTarget.blur();
  },
  onCompositionEnd: (event: CompositionEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (!pendingInputs.has(input)) return;
    pendingInputs.delete(input);
    setTimeout(() => input.blur());
  },
};
