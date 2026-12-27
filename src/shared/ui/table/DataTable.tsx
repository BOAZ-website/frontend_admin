import type { ReactNode } from 'react';

import { FadeOverflowText } from '../FadeOverflowText';
import { ColumnResizeHandle } from './ColumnResizeHandle';
import { type CellAlign, Table, TableBody, TableHead, Td, Th, Tr } from './Table';
import { useColumnResize } from './useColumnResize';
import type { ScrollTableBoxOptions } from './ScrollTableBox';

/**
 * 목록 표의 열 하나(컬럼 정의). 이름은 TanStack Table의 ColumnDef 관례를 따른다:
 * id·header·accessorKey·accessorFn·cell·size, 그 밖의 화면 설정은 meta에 둔다.
 * 나중에 정렬·필터가 필요해 TanStack Table을 들이면 이 배열을 거의 그대로 옮길 수 있게 하기 위해서다.
 */
export interface DataTableColumn<Row> {
  /** 열을 구분하는 값(React key). 화면 안에서 겹치지 않게 한다. */
  id: string;
  header: ReactNode;
  /** 칸 값을 그대로 꺼낼 행의 필드. cell이 없으면 이 값을 글자로 보인다. */
  accessorKey?: keyof Row & string;
  /** 칸 값을 계산해 꺼낸다. accessorKey보다 먼저 쓴다. */
  accessorFn?: (row: Row) => unknown;
  /** 칸 내용. 없으면 getValue()(accessorFn·accessorKey 값)를 글자로 보인다. */
  cell?: (context: DataTableCellContext<Row>) => ReactNode;
  /** 열 너비(px). 비우면 남는 너비를 나눠 쓴다. */
  size?: number;
  /** 화면 설정(TanStack의 meta 자리). */
  meta?: DataTableColumnMeta<Row>;
}

export interface DataTableCellContext<Row> {
  /** 이 줄의 원래 데이터(TanStack의 row.original). */
  row: Row;
  /** 화면에 보이는 순서(0부터). */
  index: number;
  /** accessorFn 또는 accessorKey로 꺼낸 값. */
  getValue: () => unknown;
}

/** 오른쪽에 고정한 열. 옆으로 지나가는 칸이 비치지 않게 옅은 회색 바탕을 칠해 떠 있는 칸임을 알리고, 왼쪽에 경계선을 그린다. */
// 다른 칸의 글자(흐림 처리로 자리 잡힌 요소) 위에 오도록 z-index를 준다.
const PINNED_TH = 'sticky right-0 z-[2] shadow-[-1px_0_0_var(--color-slate-200)]';
const PINNED_TD = 'sticky right-0 z-[1] bg-slate-50 shadow-[-1px_0_0_var(--color-slate-200)]';

interface DataTableColumnMeta<Row> {
  /** 칸 내용 정렬. 머리 칸은 늘 가운데다. */
  align?: CellAlign;
  /** 긴 글자를 줄바꿈한다. */
  isWrapped?: boolean;
  /** 칸에 덧붙일 클래스(글자 색 등). 줄마다 다르면 함수로 준다. */
  cellClassName?: string | ((row: Row) => string);
  /** 표가 isResizable이어도 이 열은 끌어서 너비를 바꾸지 않는다(예: 줄 번호). */
  isFixedWidth?: boolean;
  /** 가로로 스크롤해도 표 오른쪽 끝에 붙어 보인다. 마지막 열에만 쓴다(예: 편집할 때의 관리 칸). */
  isPinnedRight?: boolean;
}

interface DataTableProps<Row> {
  columns: readonly DataTableColumn<Row>[];
  /** 표에 그릴 데이터(TanStack의 data). */
  data: readonly Row[];
  /** 줄을 구분하는 값(TanStack의 getRowId). */
  getRowId: (row: Row) => string;
  /** 줄이 없을 때 보일 내용(글자 또는 `<EmptyState variant="table" />`). 열 전체를 덮는 칸은 DataTable이 만든다. 없으면 머리 줄만 보인다. */
  empty?: ReactNode;
  /** 줄마다 덧붙일 클래스(예: 제외한 줄 바탕). */
  rowClassName?: (row: Row) => string;
  caption?: string;
  /** Table의 className과 같다(표 상자에 덧붙일 클래스). */
  className?: string;
  /** Table의 scroll과 같다(가로·세로 넘기기, 머리 줄 고정). */
  scroll?: ScrollTableBoxOptions;
  /** Table의 tableClassName과 같다(최소 너비 등). */
  tableClassName?: string;
  /** 머리 칸 오른쪽 끝을 끌어(또는 키보드 ←·→로) 열 너비를 바꿀 수 있게 한다. 처음 그린 너비보다 좁게는 줄이지 못하고, 새로고침하면 처음 너비로 돌아간다. */
  isResizable?: boolean;
  /**
   * 주면 끌어 정한 열 너비를 이 이름으로 sessionStorage에 두어 새로고침해도 그대로 연다.
   * 브라우저 탭을 닫으면 지워져 다음에는 기본 너비로 연다. 예: 'boaz_semester_roster_columns'.
   */
  widthsKey?: string;
}

function valueOf<Row>(column: DataTableColumn<Row>, row: Row): unknown {
  if (column.accessorFn) return column.accessorFn(row);
  return column.accessorKey === undefined ? undefined : row[column.accessorKey];
}

/** 값이 없으면 '-', 있으면 글자로 보인다(cell이 없는 열). */
const isEmptyValue = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

function textOf(value: unknown): ReactNode {
  return isEmptyValue(value) ? '-' : String(value);
}

/** 줄마다 같은 열을 그리는 목록 표. 열 정의(columns)를 화면이 넘기고, 모양은 Table이 정한다. */
export function DataTable<Row>({
  columns,
  data,
  getRowId,
  empty,
  rowClassName,
  caption,
  className,
  scroll,
  tableClassName,
  isResizable = false,
  widthsKey,
}: DataTableProps<Row>) {
  const resize = useColumnResize({
    columnIds: columns.map((column) => column.id),
    storageKey: isResizable ? widthsKey : undefined,
    fallbackWidth: (id) => columns.find((column) => column.id === id)?.size,
  });
  const widthOf = (column: DataTableColumn<Row>) =>
    (isResizable ? resize.widthOf(column.id) : undefined) ?? column.size;
  const resizedWidth = isResizable ? resize.tableStyle?.width : undefined;

  return (
    <Table
      caption={caption}
      className={className}
      scroll={scroll}
      tableClassName={tableClassName}
      // 끄는 표는 처음부터 열마다 size 너비로 연다. 상자가 좁으면 열을 줄이지 않고 가로로 넘긴다.
      minWidth={
        isResizable ? columns.reduce((sum, column) => sum + (column.size ?? 0), 0) : undefined
      }
      resizedWidth={typeof resizedWidth === 'number' ? resizedWidth : undefined}
    >
      <TableHead>
        <Tr>
          {columns.map((column) => (
            // 머리 칸은 늘 가운데 정렬이다(칸 내용 정렬과 따로 둔다).
            <Th
              key={column.id}
              data-column-id={column.id}
              style={widthOf(column) === undefined ? undefined : { width: widthOf(column) }}
              // 고정 열은 sticky가 손잡이의 기준 자리도 겸한다. 머리 줄(z-10) 안에서 다른 머리 칸 위에 둔다.
              className={column.meta?.isPinnedRight ? PINNED_TH : isResizable ? 'relative' : ''}
            >
              {/* 글자 머리는 넘치면 끝을 흐리게 지운다(Th와 같음). 손잡이와 함께 넣으면 Th가 글자로 알아보지 못해 여기서 감싼다. */}
              {typeof column.header === 'string' ? (
                <FadeOverflowText text={column.header} />
              ) : (
                column.header
              )}
              {isResizable && !column.meta?.isFixedWidth && (
                <ColumnResizeHandle
                  {...resize.handleProps(
                    column.id,
                    typeof column.header === 'string' ? column.header : column.id,
                  )}
                />
              )}
            </Th>
          ))}
        </Tr>
      </TableHead>
      <TableBody>
        {data.length === 0 && empty !== undefined && (
          <Tr>
            <Td colSpan={columns.length} isWrapped className="text-slate-500">
              {empty}
            </Td>
          </Tr>
        )}
        {data.map((row, index) => (
          <Tr key={getRowId(row)} isHoverable className={rowClassName?.(row) ?? ''}>
            {columns.map((column) => {
              const getValue = () => valueOf(column, row);
              const cellClassName = column.meta?.cellClassName;
              // 빈 값의 「-」는 왼쪽 정렬 열에서도 가운데에 둔다. 다른 열의 「-」와 줄을 맞추기 위해서다.
              const isEmpty = !column.cell && isEmptyValue(getValue());
              return (
                <Td
                  key={column.id}
                  align={isEmpty ? 'center' : column.meta?.align}
                  isWrapped={column.meta?.isWrapped}
                  className={`${column.meta?.isPinnedRight ? PINNED_TD : ''} ${
                    typeof cellClassName === 'function' ? cellClassName(row) : (cellClassName ?? '')
                  }`}
                >
                  {column.cell ? column.cell({ row, index, getValue }) : textOf(getValue())}
                </Td>
              );
            })}
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}
