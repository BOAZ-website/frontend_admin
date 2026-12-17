import { useEffect, useRef, useState } from 'react';

/** 왼쪽 목록이 차지하는 비율(%). */
const SPLIT_RATIO = { initial: 23, max: 65 } as const;
/** 왼쪽 목록의 최소 너비(px). 짧은 이름과 아이콘 하나가 들어가는 크기까지 줄여 오른쪽 자리를 넓힌다. */
const LIST_MIN_WIDTH_PX = 120;
/** 오른쪽 패널에 남길 최소 너비(px). 목록을 끝까지 넓혀도 패널이 화면 밖으로 밀리지 않는다. */
const PANEL_MIN_WIDTH_PX = 340;

/**
 * 목록 | 상세 분할 화면의 너비. 가운데 손잡이(SplitDivider)를 끄는 동안 마우스 위치로 왼쪽 비율을 다시 잡는다.
 * 목록에는 listStyle을 주고, 오른쪽 패널은 `min-w-0 flex-1`로 남는 너비를 채운다.
 */
export function useSplitRatio(initialRatio: number = SPLIT_RATIO.initial) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = useState<number>(initialRatio);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (event: MouseEvent | TouchEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const clientX = 'touches' in event ? event.touches[0].clientX : event.clientX;
      const ratio = ((clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(Math.max(ratio, 0), SPLIT_RATIO.max));
    };
    const handlePointerUp = () => setIsDragging(false);

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('touchmove', handlePointerMove);
    window.addEventListener('touchend', handlePointerUp);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('touchmove', handlePointerMove);
      window.removeEventListener('touchend', handlePointerUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isDragging]);

  return {
    containerRef,
    listStyle: {
      width: `${splitRatio}%`,
      minWidth: LIST_MIN_WIDTH_PX,
      maxWidth: `calc(100% - ${PANEL_MIN_WIDTH_PX}px)`,
    },
    divider: { isDragging, onDragStart: () => setIsDragging(true) },
  };
}
