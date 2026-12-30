import type { CSSProperties, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';

import { FadeOverflowText } from '../FadeOverflowText';
import { withFade } from './withFade';
import { ScrollTableBox } from './ScrollTableBox';
import type { ScrollTableBoxOptions } from './ScrollTableBox';
import { TEXT_BODY } from './tableStyles';

/**
 * 관리자 화면 표의 기본 조각. 표가 "어떻게 생겼는지"(테두리·머리 칸·세로줄·모서리·글자)만 정하고,
 * 어떤 열·행이 있는지는 쓰는 화면이 정한다. 행·열 수, 칸 합치기(rowSpan·colSpan)는 자유롭다.
 *
 *   <Table>
 *     <TableHead><Tr><Th>활동</Th><Th>기간</Th></Tr></TableHead>
 *     <TableBody><Tr><Th scope="row">BASE</Th><Td>07-08 ~ 08-31</Td></Tr></TableBody>
 *   </Table>
 *
 * 줄마다 같은 열을 그리는 목록 표는 열 정의 배열을 받는 DataTable을 쓴다.
 */

export type CellAlign = 'left' | 'center' | 'right';

const ALIGN_CLASS: Record<CellAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

/**
 * 세로줄은 줄의 첫 칸을 뺀 모든 칸의 왼쪽 선으로 긋는다. 오른쪽 선(divide-x)으로 그으면
 * 위 줄에서 rowSpan으로 내려온 칸 옆 줄의 마지막 칸에 선이 빠지기 때문이다.
 */
const ROW_LINES = '[&>*:not(:first-child)]:border-l [&>*]:border-slate-200';

interface TableProps {
  children: ReactNode;
  /** 화면 낭독기용 표 이름. 보이지 않는다. */
  caption?: string;
  /** 표 상자(테두리)에 덧붙일 클래스. 넘기기는 여기에 overflow를 쓰지 않고 scroll로 정한다. */
  className?: string;
  /**
   * 주면 표를 ScrollTableBox 안에 넣어 가로·세로로 넘긴다(머리 줄 고정, 막대는 표 위에 겹침).
   * 예: `scroll={{ className: 'max-h-96' }}`, 화면 높이에 맞추려면 `scroll={{ reservedPx: 336 }}`.
   */
  scroll?: ScrollTableBoxOptions;
  /** 표에 덧붙일 클래스. 가로로 넘길 최소 너비(`min-w-[920px]`)나 열 너비 고정(`table-fixed`)을 넣는다. */
  tableClassName?: string;
  /**
   * 칸 안의 목록(드롭다운 등)이 표 밖으로 펼쳐져야 하면 true. 상자가 내용을 자르지 않고,
   * 머리 칸 양 끝을 둥글게 해 모서리를 맞춘다. scroll과 함께 쓰지 않는다.
   */
  isOverflowVisible?: boolean;
  /**
   * 사용자가 끌어서 정한 열 너비의 합(px). 주면 열 너비를 고정(table-layout: fixed)하고 표에 data-resized를 붙인다.
   * 칸 안 글자는 `in-data-resized:` 로 이때의 모양을 따로 정할 수 있다(예: 최대 너비를 풀기).
   */
  resizedWidth?: number;
  /** 표의 최소 너비(px). 열마다 정한 기본 너비가 상자보다 넓으면 열을 줄이지 않고 가로로 넘기게 한다. */
  minWidth?: number;
}

export function Table({
  children,
  caption,
  className = '',
  scroll,
  tableClassName = '',
  isOverflowVisible = false,
  resizedWidth,
  minWidth,
}: TableProps) {
  const table = (
    <table
      data-resized={resizedWidth === undefined ? undefined : ''}
      style={
        resizedWidth === undefined
          ? { minWidth }
          : // 끈 너비의 합이 상자보다 좁으면 남는 폭은 마지막 열이 채운다. 없으면 모든 열에 나뉘어 줄인 열이 도로 늘어난다.
            ({
              tableLayout: 'fixed',
              width: resizedWidth,
              minWidth: '100%',
              '--column-fill-last': 1,
            } as CSSProperties)
      }
      className={`w-full border-collapse text-sm ${TEXT_BODY} ${tableClassName}`}
    >
      {caption && <caption className="sr-only">{caption}</caption>}
      {children}
    </table>
  );
  return (
    <div
      // relative: 숨긴 표 제목(sr-only, absolute)이 이 상자 안에 머물게 한다. 없으면 넘기는 상자 밖에 놓여 화면 전체가 길어진다.
      className={`relative rounded-md border border-slate-200 bg-white ${
        isOverflowVisible
          ? '[&_thead_tr>*:first-child]:rounded-tl-md [&_thead_tr>*:last-child]:rounded-tr-md'
          : 'overflow-hidden'
      } ${className}`}
    >
      {scroll ? <ScrollTableBox {...scroll}>{table}</ScrollTableBox> : table}
    </div>
  );
}

/** 표 머리 줄. Table에 scroll을 주면 ScrollTableBox가 위에 고정한다. */
export function TableHead({ children }: { children: ReactNode }) {
  return <thead className="select-none [&>tr]:border-b [&>tr]:border-slate-200">{children}</thead>;
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-slate-200">{children}</tbody>;
}

interface TrProps {
  children: ReactNode;
  /** 줄 바탕·글자 등 덧붙일 클래스(예: 제외한 줄은 `bg-slate-50`). */
  className?: string;
  /** 마우스를 올리면 바탕을 연하게 칠한다(목록 표). */
  isHoverable?: boolean;
}

export function Tr({ children, className = '', isHoverable = false }: TrProps) {
  return (
    <tr
      className={`h-12 ${ROW_LINES} ${
        isHoverable ? 'transition-colors hover:bg-slate-50/70' : ''
      } ${className}`}
    >
      {children}
    </tr>
  );
}

interface ThProps extends ThHTMLAttributes<HTMLTableCellElement> {
  align?: CellAlign;
}

/**
 * 머리 칸. `scope="col"`(기본)은 회색 바탕의 열 머리, `scope="row"`는 본문 줄의 첫 칸(굵은 글자)이다.
 */
export function Th({
  align = 'center',
  scope = 'col',
  className = '',
  children,
  ...rest
}: ThProps) {
  const look =
    scope === 'row'
      ? `px-2 py-4 font-semibold ${TEXT_BODY}`
      : `bg-slate-100 px-2 py-4 font-semibold ${TEXT_BODY}`;
  return (
    <th
      scope={scope}
      className={`${look} ${ALIGN_CLASS[align]} text-sm truncate ${className}`}
      {...rest}
    >
      {/* 글자 머리는 넘치면 말줄임표 대신 끝을 흐리게 지우고, 마우스를 올리면 전체 글자를 보인다. */}
      {typeof children === 'string' ? <FadeOverflowText text={children} /> : children}
    </th>
  );
}

interface TdProps extends TdHTMLAttributes<HTMLTableCellElement> {
  align?: CellAlign;
  /** 긴 글자를 줄바꿈한다(참여 그룹·비고처럼 길어질 수 있는 칸). */
  isWrapped?: boolean;
}

export function Td({
  align = 'center',
  isWrapped = false,
  className = '',
  children,
  ...rest
}: TdProps) {
  return (
    <td
      className={`px-2 py-4 text-sm ${ALIGN_CLASS[align]} ${
        isWrapped ? 'whitespace-normal' : 'overflow-hidden whitespace-nowrap'
      } ${className}`}
      {...rest}
    >
      {isWrapped ? children : withFade(children)}
    </td>
  );
}
