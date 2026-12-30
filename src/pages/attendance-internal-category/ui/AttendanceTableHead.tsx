import type { ReactNode } from 'react';

import { NoteHeading } from '@/entities/attendance/ui/NoteHeading';
import { WeekHeading } from '@/entities/attendance/ui/WeekHeading';
import { ColumnResizeHandle } from '@/shared/ui/table/ColumnResizeHandle';
import {
  HEAD_CELL,
  HEAD_ROW,
  NOTE_HEAD_CELL,
  SUMMARY_HEAD_ROW,
  TEXT_BODY,
  WEEK_HEAD_CELL,
} from '@/shared/ui/table/tableStyles';
import type { ColumnResize } from '@/shared/ui/table/useColumnResize';

import { isWeekColumn, type TableColumn } from '../model/attendanceTableColumns';

const NARROW_HEAD_CELL = `text-center px-1 py-4 ${TEXT_BODY} font-semibold bg-slate-100`;
/** 좌우 여백이 HEAD_CELL과 다른 열. */
const HEAD_CELL_OF: Readonly<Record<string, string>> = {
  index: `relative ${NARROW_HEAD_CELL}`,
  memo: `relative text-center px-3 py-4 ${TEXT_BODY} font-semibold bg-slate-100`,
};

interface AttendanceTableHeadProps {
  columns: readonly TableColumn<string>[];
  resize: Pick<ColumnResize, 'widthOf' | 'handleProps'>;
  /** 배점·포함 항목 안내가 붙는 높은 머리 줄. */
  isTall: boolean;
  /** 주차·회차 번호 → 날짜. */
  weekDates: Readonly<Record<number, string>>;
  /** 비고 머리 칸 오른쪽의 수정 버튼. */
  memoAction?: ReactNode;
}

/** 출결 관리 표의 머리 줄. 열 목록을 그대로 그리고 열마다 너비 손잡이를 단다. */
export function AttendanceTableHead({
  columns,
  resize,
  isTall,
  weekDates,
  memoAction,
}: AttendanceTableHeadProps) {
  return (
    <thead className="bg-slate-100 select-none">
      <tr className={isTall ? SUMMARY_HEAD_ROW : HEAD_ROW}>
        {columns.map((column) => {
          const title = <div className="h-5 flex items-center justify-center">{column.label}</div>;
          // 관리 열은 버튼 하나만 들어 너비를 바꾸지 않는다.
          if (column.kind === 'manage')
            return (
              <th
                key={column.id}
                style={{ width: column.width }}
                className={`${NARROW_HEAD_CELL} w-10`}
              >
                {title}
              </th>
            );
          const isWeek = isWeekColumn(column);
          return (
            <th
              key={isWeek ? `week-${column.weekNum}` : column.id}
              data-column-id={column.id}
              style={{ width: resize.widthOf(column.id) }}
              className={
                isWeek
                  ? WEEK_HEAD_CELL
                  : column.note
                    ? NOTE_HEAD_CELL
                    : (HEAD_CELL_OF[column.kind] ?? HEAD_CELL)
              }
            >
              {isWeek ? (
                <WeekHeading
                  label={column.label}
                  date={weekDates[column.weekNum]?.trim()}
                  isSpacious={isTall}
                />
              ) : column.note ? (
                <NoteHeading label={column.label} lines={column.note} />
              ) : (
                title
              )}
              <ColumnResizeHandle {...resize.handleProps(column.id, column.label)} />
              {column.kind === 'memo' && memoAction}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}
