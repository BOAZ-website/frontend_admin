/** 칸 묶음에서 포커스가 바깥으로 나갈 때만 부른다(달력 버튼 등 안쪽 이동은 무시). */
export const blurOutside =
  (handler: (() => void) | undefined) =>
  (event: React.FocusEvent<HTMLDivElement>): void => {
    if (!event.currentTarget.contains(event.relatedTarget)) handler?.();
  };
