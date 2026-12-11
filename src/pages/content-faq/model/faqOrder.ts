/**
 * 한 카테고리의 FAQ 목록(순서대로)에서 id 항목을 빼낸 뒤 나머지 목록의 toIndex 자리에 넣고,
 * 순서 번호를 1부터 다시 매긴다. toIndex는 0(맨 위)부터 나머지 개수(맨 아래)까지로 자른다.
 */
export function moveToIndex<T extends { id: string; orderNum: number }>(
  items: readonly T[],
  id: string,
  toIndex: number,
): T[] {
  const moving = items.find((item) => item.id === id);
  if (!moving) return [...items];
  const rest = items.filter((item) => item.id !== id);
  const at = Math.max(0, Math.min(toIndex, rest.length));
  return [...rest.slice(0, at), moving, ...rest.slice(at)].map((item, index) => ({
    ...item,
    orderNum: index + 1,
  }));
}

/** 이웃 줄 높이의 이 비율만큼 끄는 줄이 겹치면 자리를 바꾼다(가운데까지 기다리지 않게). */
export const SWAP_RATIO = 0.3;

/**
 * 끄는 줄의 위·아래 끝(top·bottom)으로 넣을 자리를 정한다. rows는 끄는 줄을 뺀 나머지 줄(위에서부터),
 * from은 끄는 줄의 원래 자리다. 원래 위에 있던 줄은 끄는 줄 위 끝이 그 줄 아래쪽 SWAP_RATIO 안으로
 * 들어오면, 원래 아래에 있던 줄은 끄는 줄 아래 끝이 그 줄 위쪽 SWAP_RATIO 안으로 들어오면 자리를 내준다.
 */
export function dropIndexOf(
  rows: readonly { top: number; height: number }[],
  from: number,
  top: number,
  bottom: number,
): number {
  return rows.filter((row, index) =>
    index < from
      ? top > row.top + row.height * (1 - SWAP_RATIO)
      : bottom > row.top + row.height * SWAP_RATIO,
  ).length;
}

interface FaqLike {
  id: string;
  category: string;
  question: string;
  answer: string;
  orderNum: number;
}

/**
 * 저장된 목록(saved)과 저장할 목록(next, 카테고리마다 1부터 번호를 다시 매긴 것)을 결과만 보고 비교한다.
 * 추가했다 지운 것은 next에 없으니 세지 않는다. 앞 FAQ가 지워져 번호만 당겨진 FAQ는
 * 남은 FAQ끼리의 앞뒤 순서가 그대로라 수정으로 세지 않는다.
 */
export function changesOf<T extends FaqLike>(saved: readonly T[], next: readonly T[]) {
  const nextIds = new Set(next.map((item) => item.id));
  // 저장된 FAQ 가운데 남는 것끼리 카테고리별로 몇 번째인지(0부터).
  const savedRank = new Map<string, number>();
  for (const category of new Set(saved.map((item) => item.category))) {
    saved
      .filter((item) => item.category === category && nextIds.has(item.id))
      .sort((a, b) => a.orderNum - b.orderNum)
      .forEach((item, index) => savedRank.set(item.id, index));
  }
  const savedById = new Map(saved.map((item) => [item.id, item]));
  return {
    created: next.filter((item) => !savedById.has(item.id)),
    updated: next.filter((item) => {
      const before = savedById.get(item.id);
      if (!before) return false;
      return (
        before.category !== item.category ||
        before.question !== item.question ||
        before.answer !== item.answer ||
        savedRank.get(item.id) !== item.orderNum - 1
      );
    }),
    deleted: saved.filter((item) => !nextIds.has(item.id)),
  };
}
