import { cloneElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { FadeOverflowText } from '../FadeOverflowText';

const textOf = (node: ReactNode): string | null => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  // `{term}기`처럼 글자와 숫자가 이어진 칸.
  if (Array.isArray(node) && node.every((n) => typeof n === 'string' || typeof n === 'number'))
    return node.join('');
  return null;
};

/**
 * 표 칸 내용 규칙: 글자(또는 글자만 든 span)는 말줄임표(…) 대신 끝을 흐리게 지운다.
 * 버튼·입력칸처럼 글자가 아닌 내용은 그대로 둔다.
 */
export function withFade(children: ReactNode): ReactNode {
  const text = textOf(children);
  if (text) return <FadeOverflowText text={text} />;
  if (isValidElement(children) && children.type === 'span') {
    const span = children as ReactElement<{ children?: ReactNode }>;
    const inner = textOf(span.props.children);
    if (inner) return cloneElement(span, {}, <FadeOverflowText text={inner} />);
  }
  return children;
}
