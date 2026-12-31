import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { ATTEND_STATUS_TEXT } from '@/entities/attendance/ui/attendStatusTextClass';
import { ScoreValue } from '@/entities/attendance/ui/ScoreValue';
import type { EventScoreSheetResponse } from '@/entities/event/model/eventScoreDto';

import type { AttendStatus } from '@/entities/event/model/types';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import {
  BODY_CELL,
  HEAD_CELL,
  HEAD_ROW,
  NAME_CELL,
  NUMBER_CELL,
  ROW_CLASS,
  TEXT_BODY,
  TEXT_MUTED,
  TOTAL_BG,
} from '@/shared/ui/table/tableStyles';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  CONFERENCE_COLUMNS,
  generalColumns,
  newcomerColumns,
  TOTAL_COLUMNS,
  type ScoreTableCell,
  type ScoreTableColumn,
} from '../model/scoreTableColumns';

/** 일반 행사형·신입 특칙형의 출결 이름. 기록이 없으면 '-'다. */
const STATUS_LABELS: Record<AttendStatus, string> = {
  present: '출석',
  late: '지각',
  earlyLeave: '조퇴',
  absent: '사유결석',
  excusedAbsent: '인정결석',
  unexcusedLate: '무단지각',
  unexcusedAbsent: '무단결석',
  unmarked: '-',
};

/** 신입 특칙형은 결석을 사유·무단으로 나누지 않는다(모두 제명 대상). */
const NEWCOMER_LABELS: Partial<Record<AttendStatus, string>> = {
  absent: '결석',
  unexcusedAbsent: '결석',
};

/** 컨퍼런스 1차·2차 출결 이름(운영지원팀 명단의 참석·불참·조퇴·지각). */
const CONFERENCE_LABELS: Partial<Record<AttendStatus, string>> = {
  present: '참석',
  absent: '불참',
  unexcusedAbsent: '불참',
};

// 머리 줄·칸은 출결·점수 표의 공용 모양을 쓴다(tableStyles).
/** 제명 대상 줄. 마우스를 올려도 바탕이 그대로 남게 ROW_CLASS의 hover 바탕을 이긴다. */
const EXPELLED_ROW = 'bg-rose-50 hover:bg-rose-50!';
/** 머리글이 두 줄인 표: 줄 높이를 정하지 않고 칸 위아래 여백을 줄여, 두 줄이 한 줄짜리 머리글과 비슷한 높이가 되게 한다. */
const TWO_ROW_HEAD_ROW = HEAD_ROW.replace(' h-12', '');
const HALF_HEAD_CELL = HEAD_CELL.replace('py-4', 'py-2');
/** 아랫줄(출결·감점) 칸: 보조 글자. 윗줄에서 두 줄을 차지하는 칸과의 세로줄은 divide-x가 긋지 않아 직접 긋는다. */
const SUB_HEAD_CELL = `${HALF_HEAD_CELL.replace(TEXT_BODY, TEXT_MUTED)} border-r border-slate-200 text-xs`;

function StatusText({
  status,
  labels,
}: {
  status: AttendStatus | null;
  labels?: typeof CONFERENCE_LABELS;
}) {
  if (!status || status === 'unmarked') {
    return <span className={ATTEND_STATUS_TEXT.unmarked}>-</span>;
  }
  return (
    <span className={ATTEND_STATUS_TEXT[status]}>{labels?.[status] ?? STATUS_LABELS[status]}</span>
  );
}

const LABELS_OF = { newcomer: NEWCOMER_LABELS, conference: CONFERENCE_LABELS };

function ScoreCell({ cell, isTotal }: { cell: ScoreTableCell; isTotal?: boolean }) {
  const background = isTotal ? TOTAL_BG : '';
  switch (cell.kind) {
    case 'name':
      return (
        <td className={`${NAME_CELL} ${background}`}>
          <FadeOverflowText text={cell.text} />
        </td>
      );
    case 'number':
      return <td className={`${NUMBER_CELL} ${background}`}>{cell.text}</td>;
    case 'score':
      return (
        <td className={`${NUMBER_CELL} ${background}`}>
          <ScoreValue score={cell.value} />
        </td>
      );
    case 'status':
      return (
        <td className={`${BODY_CELL} ${background}`}>
          <StatusText status={cell.status} labels={cell.labels && LABELS_OF[cell.labels]} />
        </td>
      );
    case 'alert':
      return (
        <td className={`${BODY_CELL} ${background}`}>
          <span className="font-semibold text-rose-600">{cell.text}</span>
        </td>
      );
    case 'text':
      return (
        <td className={`${BODY_CELL} ${cell.isLeft ? 'text-left!' : ''} ${background}`}>
          {cell.isCut ? <FadeOverflowText text={cell.text} /> : cell.text}
        </td>
      );
  }
}

function ScoreSection<Row extends { key: string }>({
  title,
  table,
  columns,
  rows,
  rowClassName,
  emptyText,
}: {
  title: string;
  /** 열 너비를 표마다 따로 기억하는 이름. */
  table: string;
  columns: readonly ScoreTableColumn<Row>[];
  rows: readonly Row[];
  /** 줄에 덧붙일 클래스(제명 대상 바탕 등). */
  rowClassName?: (row: Row) => string;
  emptyText: string;
}) {
  const resize = useColumnResize({
    columnIds: columns.map((column) => column.id),
    storageKey: `boaz_table_columns:event-score-${table}`,
  });
  const isTwoRows = columns.some((column) => column.group);
  const lastId = columns[columns.length - 1]?.id;
  // 마지막 열은 너비를 주지 않아 남는 폭을 받는다. 공용 훅의 빈 채움 칸은 쓰지 않는다.
  const widthOf = (id: string) =>
    id === lastId
      ? undefined
      : (resize.widthOf(id) ?? columns.find((column) => column.id === id)?.width);
  const tableStyle = resize.tableStyle && { ...resize.tableStyle, '--column-fill-last': undefined };
  const leafHead = (column: ScoreTableColumn<Row>) => (
    <ResizableTh
      key={column.id}
      resize={{ ...resize, widthOf }}
      columnId={column.id}
      label={column.label}
      rowSpan={isTwoRows && !column.group ? 2 : undefined}
      className={column.group ? SUB_HEAD_CELL : HEAD_CELL}
    />
  );
  const headRow = isTwoRows ? TWO_ROW_HEAD_ROW : HEAD_ROW;
  return (
    // 보기마다 표가 하나라 제목은 패널 제목이 맡고, 여기서는 이름(aria-label)만 둔다.
    <section aria-label={title} className="space-y-3">
      <p className="text-xs text-slate-500">
        표의 틀만 맞춘 임시 화면입니다. 점수 규칙과 계산 값은 확정이 아닙니다.
      </p>
      <div className="overflow-hidden rounded-md border border-slate-200/90 bg-white shadow-xs">
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">{emptyText}</p>
        ) : (
          <ScrollTableBox className="overscroll-x-none">
            <table
              className="w-max min-w-full border-collapse whitespace-nowrap text-sm"
              style={tableStyle}
            >
              <colgroup>
                {columns.map((column) => (
                  <col key={column.id} style={{ width: widthOf(column.id) }} />
                ))}
              </colgroup>
              <thead>
                <tr className={headRow}>
                  {columns.map((column, index) => {
                    const { group } = column;
                    if (!group) return leafHead(column);
                    if (columns[index - 1]?.group?.id === group.id) return null;
                    return (
                      <th
                        key={group.id}
                        colSpan={columns.filter((c) => c.group?.id === group.id).length}
                        className={HALF_HEAD_CELL}
                      >
                        <FadeOverflowText text={group.label} />
                      </th>
                    );
                  })}
                </tr>
                {isTwoRows && (
                  <tr className={headRow}>
                    {columns.filter((column) => column.group).map(leafHead)}
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row, index) => (
                  <tr key={row.key} className={`${ROW_CLASS} ${rowClassName?.(row) ?? ''}`}>
                    {columns.map((column) => (
                      <ScoreCell
                        key={column.id}
                        cell={column.cell(row, index)}
                        isTotal={column.isTotal}
                      />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTableBox>
        )}
      </div>
    </section>
  );
}

/** 집계 범위: 최종 집계(사람마다 방식별 점수와 합) 또는 출결 방식 하나(그 표만). */
export type EventScoreView = 'ALL' | 'GENERAL' | 'NEWCOMER' | 'CONFERENCE';

interface EventScoreTablesProps {
  view: EventScoreView;
  /** 패널 제목(고른 집계 카드의 이름). */
  title: string;
  /** 반기 이름(예: 26-2). */
  semester: string;
  /** 점수 집계를 읽는 함수. 그릴 때마다 같은 함수여야 한다(useLoaded). */
  load: (semester: string) => Promise<EventScoreSheetResponse>;
  /** 값이 달라지면 다시 읽는다(행사 목록이 바뀌었을 때). */
  refreshKey: unknown;
  /** 제목 오른쪽에 둘 버튼(전체 화면 확장 등). */
  headerAction?: ReactNode;
}

/** 행사 점수 집계. 행사 출결 방식마다 표 하나이고, 점수는 API가 계산해 내려준다. */
export function EventScoreTables({
  view,
  title,
  semester,
  load,
  refreshKey,
  headerAction,
}: EventScoreTablesProps) {
  const { data, error, isLoading, reload } = useLoaded(semester, load, true);
  const loadedRefreshKey = useRef(refreshKey);
  useEffect(() => {
    if (loadedRefreshKey.current === refreshKey) return;
    loadedRefreshKey.current = refreshKey;
    reload();
  }, [refreshKey, reload]);
  // 제목 줄은 읽는 중이거나 실패해도 그린다. 전체 화면에서는 여기 있는 축소 버튼으로만 돌아갈 수 있다.
  const header = (
    <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
      <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
        <FadeOverflowText text={title} />
      </h2>
      {headerAction}
    </div>
  );
  if (error || !data) {
    return (
      <div className="space-y-8">
        {header}
        {error ? (
          <LoadFailureNotice
            failure={toLoadFailure(error)}
            onRetry={reload}
            title="행사 점수를 불러오지 못했습니다."
            isRetrying={isLoading}
          />
        ) : (
          <p role="status" className="px-1 text-sm text-slate-500">
            행사 점수를 불러오는 중입니다.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {header}
      {view === 'ALL' && (
        <ScoreSection
          title="행사 최종 집계"
          table="total"
          columns={TOTAL_COLUMNS}
          rows={data.total.rows}
          rowClassName={(row) => (row.isExpelled ? EXPELLED_ROW : '')}
          emptyText="행사 참가자가 없습니다."
        />
      )}
      {view === 'GENERAL' && (
        <ScoreSection
          title="일반 행사 점수"
          table="general"
          columns={generalColumns(data.general.sessionLabels)}
          rows={data.general.rows}
          emptyText="일반 행사의 참가자가 없습니다."
        />
      )}
      {view === 'NEWCOMER' && (
        <ScoreSection
          title="신입 행사(OT, 컨퍼런스) 점수"
          table="newcomer"
          columns={newcomerColumns(data.newcomer.events)}
          rows={data.newcomer.rows}
          rowClassName={(row) => (row.deduction === null ? EXPELLED_ROW : '')}
          emptyText="신입 행사의 참가자가 없습니다."
        />
      )}
      {view === 'CONFERENCE' && (
        <ScoreSection
          title="컨퍼런스(BASE, ADV) 점수"
          table="conference"
          columns={CONFERENCE_COLUMNS}
          rows={data.conference.rows}
          emptyText="컨퍼런스의 참가자가 없습니다."
        />
      )}
    </div>
  );
}
