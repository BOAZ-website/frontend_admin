/** 쪽 번호 줄에 한 번에 보이는 칸 수(번호와 '…'을 합친 수). */
const MAX_SLOTS = 5;

/** 쪽 번호 줄의 한 칸. 숫자는 쪽 번호, 'gap'은 건너뛴 쪽을 뜻하는 '…'이다. */
export type PageItem = number | 'gap';

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

/**
 * 쪽 번호 줄에 보일 칸. 쪽이 MAX_SLOTS 이하면 모두 보이고, 넘으면 첫 쪽·마지막 쪽과 지금 쪽 둘레만 보인다.
 * 예(전체 99쪽): 1~3쪽이면 1 2 3 … 99, 50쪽이면 1 … 50 … 99, 97~99쪽이면 1 … 97 98 99.
 */
export function pageItems(page: number, totalPages: number): PageItem[] {
  // 범위 밖 값이 와도 첫 쪽, 지금 쪽, 마지막 쪽이 늘 들어가게 1~마지막 쪽으로 맞춘다(Pagination과 같다).
  const last = Math.max(1, totalPages);
  const current = Math.min(Math.max(1, page), last);
  if (last <= MAX_SLOTS) return range(1, last);
  // 가운데 모양(1 … 지금 쪽 둘레 … 마지막)에서 지금 쪽 둘레에 쓸 칸 수와 그 범위.
  const middleCount = MAX_SLOTS - 4;
  const from = current - Math.floor((middleCount - 1) / 2);
  const to = from + middleCount - 1;
  // '…'이 쪽을 하나도 가리지 못하거나 하나만 가리면 '…' 대신 번호를 이어서 보인다.
  const edgeCount = MAX_SLOTS - 2;
  if (from <= 3) return [...range(1, edgeCount), 'gap', last];
  if (to >= last - 2) return [1, 'gap', ...range(last - edgeCount + 1, last)];
  return [1, 'gap', ...range(from, to), 'gap', last];
}
