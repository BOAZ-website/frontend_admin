import type { ReactNode, ThHTMLAttributes } from 'react';

import { FadeOverflowText } from '../FadeOverflowText';
import { ColumnResizeHandle } from './ColumnResizeHandle';
import type { ColumnResize } from './useColumnResize';

interface ResizableThProps extends ThHTMLAttributes<HTMLTableCellElement> {
  /** useColumnResize가 준 값. */
  resize: ColumnResize;
  /** 열 id. useColumnResize의 columnIds와 같은 값. */
  columnId: string;
  /** 열 이름. children이 없으면 이 글자를 그리고, 넘치면 끝을 흐리게 지운다. */
  label: string;
  /** 머리 칸 내용(글자가 아닐 때). 없으면 label을 그린다. */
  children?: ReactNode;
  /** 이 열은 너비를 바꾸지 않는다(예: 줄 번호, 선택 칸). */
  isFixedWidth?: boolean;
}

/**
 * 열 너비를 끌어서 바꿀 수 있는 머리 칸. 표마다 머리 칸 모양(className)은 그대로 두고
 * data-column-id·relative·손잡이·넘친 글자 흐림만 더한다. 머리가 한 줄인 표는 width도 여기서 준다.
 */
export function ResizableTh({
  resize,
  columnId,
  label,
  children,
  isFixedWidth = false,
  className = '',
  style,
  ...rest
}: ResizableThProps) {
  const width = resize.widthOf(columnId);
  return (
    <th
      {...rest}
      data-column-id={columnId}
      className={`relative ${className}`}
      style={width === undefined ? style : { ...style, width }}
    >
      {children ?? <FadeOverflowText text={label} />}
      {!isFixedWidth && <ColumnResizeHandle {...resize.handleProps(columnId, label)} />}
    </th>
  );
}
