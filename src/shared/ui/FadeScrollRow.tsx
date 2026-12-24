import type { ReactNode } from 'react';

import { useScrollFade } from '@/shared/lib/useScrollFade';

interface FadeScrollRowProps {
  /** 줄의 이름. 화면 읽기 프로그램이 읽는다. */
  label: string;
  className?: string;
  children: ReactNode;
}

/**
 * 한 줄로 두는 항목 묶음. 폭이 모자라면 줄을 바꾸지 않고 가로로 넘기며,
 * 가려진 쪽 끝을 흐리게 지워 더 있다는 것을 보인다(useScrollFade, 밑줄 탭 줄과 같은 방식).
 * 가려진 내용이 있으면 Tab으로 들어올 수 있어 방향키로도 넘긴다(WCAG 2.1.1).
 */
export function FadeScrollRow({ label, className = '', children }: FadeScrollRowProps) {
  const { ref, isCut, maskImage } = useScrollFade<HTMLDivElement>(1, children);

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      tabIndex={isCut ? 0 : undefined}
      // 한 줄짜리라 겹쳐 뜨는 스크롤 막대가 글자를 덮는다. 끝의 흐림이 더 있다는 표시를 대신한다.
      data-hide-floating-scrollbar
      style={{ maskImage }}
      className={`min-w-0 overflow-x-auto overscroll-x-none whitespace-nowrap ${className}`}
    >
      {children}
    </div>
  );
}
