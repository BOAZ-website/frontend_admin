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
 * 위아래 여백(py-1)은 스크롤 상자가 자르는 버튼 그림자 자리이고, 같은 크기의 음수 여백으로 줄 높이를 그대로 둔다.
 * scroll-px는 Tab으로 간 항목이 흐려진 끝(2.5rem)에 걸리지 않게 한다.
 * 줄 안에서 absolute로 펼치는 목록·달력은 잘리므로 넣지 않는다(FilterDropdown·SelectDropdown 목록은 화면 맨 위층에 뜬다).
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
      // 서류 평가 탭(.evaluation-page)은 전역 포커스 선(index.css)에서 빠지므로 같은 선을 여기에 둔다(그림자를 지우는 규칙을 이기게 !important).
      className={`-my-1 min-w-0 scroll-px-10 overflow-x-auto overscroll-x-none py-1 whitespace-nowrap *:shrink-0 focus-visible:shadow-[inset_0_0_0_1px_var(--color-slate-400)]! ${className}`}
    >
      {children}
    </div>
  );
}
