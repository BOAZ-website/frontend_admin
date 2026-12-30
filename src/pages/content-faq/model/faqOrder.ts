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
const SWAP_RATIO = 0.3;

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

/** 수정 요청에 담을 항목. 바뀐 것만 넣는다. */
type FaqChanges = Partial<Pick<FaqLike, 'category' | 'question' | 'answer' | 'orderNum'>>;

/** 저장 때 보낼 요청 하나. 백엔드에는 FAQ 하나씩 등록·수정·삭제하는 API만 있다. */
export type FaqSaveStep<T extends FaqLike> =
  | { kind: 'delete'; id: string }
  | {
      kind: 'update';
      id: string;
      changes: FaqChanges;
    }
  | { kind: 'create'; item: T };

/**
 * saved(서버에 있는 그대로)를 next(저장할 결과)로 바꾸는 요청 순서. 앞에서부터 하나씩 보낸다.
 * 서버는 카테고리 안에서 순서 번호가 겹치면 거절하므로(409 DUPLICATE_ORDER_NUM),
 * 삭제로 자리를 먼저 비우고, 옮길 자리가 빈 FAQ부터 옮긴다. 서로 자리를 바꾸는 경우처럼 빈 자리가 없으면
 * 하나를 쓰지 않는 큰 번호로 잠시 비켜 둔다. 새 FAQ는 다른 FAQ가 모두 자리를 잡은 뒤 등록한다.
 */
export function saveStepsOf<T extends FaqLike>(
  saved: readonly T[],
  next: readonly T[],
): FaqSaveStep<T>[] {
  const slotOf = (category: string, orderNum: number) => `${category}#${orderNum}`;
  const nextIds = new Set(next.map((item) => item.id));
  const savedById = new Map(saved.map((item) => [item.id, item]));
  /** 자리(카테고리#번호) → 지금 그 자리를 쓰는 FAQ. */
  const taken = new Map(saved.map((item) => [slotOf(item.category, item.orderNum), item.id]));
  const steps: FaqSaveStep<T>[] = [];

  for (const item of saved) {
    if (nextIds.has(item.id)) continue;
    steps.push({ kind: 'delete', id: item.id });
    taken.delete(slotOf(item.category, item.orderNum));
  }

  const moving: { item: T; changes: FaqChanges; at: string }[] = [];
  for (const item of next) {
    const before = savedById.get(item.id);
    if (!before) continue;
    const changes: FaqChanges = {
      ...(before.question !== item.question && { question: item.question }),
      ...(before.answer !== item.answer && { answer: item.answer }),
      ...(before.category !== item.category && { category: item.category }),
    };
    if (before.category === item.category && before.orderNum === item.orderNum) {
      if (Object.keys(changes).length > 0) steps.push({ kind: 'update', id: item.id, changes });
    } else {
      moving.push({ item, changes, at: slotOf(before.category, before.orderNum) });
    }
  }

  let spare = Math.max(0, ...saved.map((item) => item.orderNum), ...next.map((i) => i.orderNum));
  while (moving.length > 0) {
    const ready = moving.findIndex(({ item }) => !taken.has(slotOf(item.category, item.orderNum)));
    if (ready >= 0) {
      const [{ item, changes, at }] = moving.splice(ready, 1);
      taken.delete(at);
      taken.set(slotOf(item.category, item.orderNum), item.id);
      steps.push({ kind: 'update', id: item.id, changes: { ...changes, orderNum: item.orderNum } });
      continue;
    }
    // 남은 FAQ가 모두 서로의 자리를 기다리면 첫 FAQ를 지금 카테고리의 빈 큰 번호로 비켜 둔다.
    const parked = moving[0];
    const category = savedById.get(parked.item.id)!.category;
    spare += 1;
    taken.delete(parked.at);
    parked.at = slotOf(category, spare);
    taken.set(parked.at, parked.item.id);
    steps.push({ kind: 'update', id: parked.item.id, changes: { orderNum: spare } });
  }

  for (const item of next) {
    if (!savedById.has(item.id)) steps.push({ kind: 'create', item });
  }
  return steps;
}

/** 요청 하나가 반영된 뒤의 목록. 등록이면 서버가 준 id를 createdId로 넘긴다. */
export function applyStep<T extends FaqLike>(
  items: readonly T[],
  step: FaqSaveStep<T>,
  createdId?: string,
): T[] {
  if (step.kind === 'delete') return items.filter((item) => item.id !== step.id);
  if (step.kind === 'create') return [...items, { ...step.item, id: createdId ?? step.item.id }];
  return items.map((item) => (item.id === step.id ? { ...item, ...step.changes } : item));
}

function isSameList(a: readonly FaqLike[], b: readonly FaqLike[]): boolean {
  const byId = new Map(b.map((item) => [item.id, item]));
  return (
    a.length === b.length &&
    a.every((item) => {
      const other = byId.get(item.id);
      return (
        other !== undefined &&
        other.category === item.category &&
        other.question === item.question &&
        other.answer === item.answer &&
        other.orderNum === item.orderNum
      );
    })
  );
}

/**
 * 저장하기 전에 서버 목록(latest)이 이 편집의 기준(base)과 같은지 본다. 다른 관리자가 바꿨으면 null이다.
 * 실패한 요청(unconfirmed)은 서버에 반영됐을 수도 있으므로, 반영된 목록과 같아도 기준으로 받는다.
 * 그 요청이 등록이었으면 서버가 준 id를 createdId로 돌려준다.
 */
export function confirmBase<T extends FaqLike>(
  base: readonly T[],
  unconfirmed: FaqSaveStep<T> | null,
  latest: readonly T[],
): { base: readonly T[]; createdId?: string } | null {
  if (isSameList(base, latest)) return { base };
  if (!unconfirmed) return null;
  const createdId =
    unconfirmed.kind === 'create'
      ? latest.find((item) => !base.some((known) => known.id === item.id))?.id
      : undefined;
  const applied = applyStep(base, unconfirmed, createdId);
  return isSameList(applied, latest) ? { base: applied, createdId } : null;
}
