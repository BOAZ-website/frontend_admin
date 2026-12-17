import type { TdHTMLAttributes } from 'react';

import { withFade } from './withFade';

/** TD_CLASS를 쓰는 표의 본문 칸. 긴 글자는 withFade 규칙으로 흐리게 지운다. */
export function FadeTd({ children, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td {...rest}>{withFade(children)}</td>;
}
