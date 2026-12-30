import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import type { EventScoreSheetResponse } from '@/entities/event/model/eventScoreDto';

import type { AttendStatus } from '@/entities/event/model/types';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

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

const TH = 'border-r border-slate-200 bg-slate-100 px-3 py-2 text-center font-semibold';
const TD = 'border-r border-slate-200 px-3 py-3 text-center text-[#4b4d52]';
const NUM = `${TD} font-mono`;

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

function StatusText({
  status,
  labels,
}: {
  status: AttendStatus | null;
  labels?: typeof CONFERENCE_LABELS;
}) {
  if (!status || status === 'unmarked') return <span className="text-slate-500">-</span>;
  const isPlain = status === 'present' || status === 'excusedAbsent';
  return (
    <span className={isPlain ? 'text-[#4b4d52]' : 'font-semibold text-rose-600'}>
      {labels?.[status] ?? STATUS_LABELS[status]}
    </span>
  );
}

function Points({ value }: { value: number }) {
  return (
    <span className={value < 0 ? 'font-semibold text-rose-600' : undefined}>{signed(value)}</span>
  );
}

function ScoreSection({
  title,
  isEmpty,
  emptyText,
  children,
}: {
  title: string;
  isEmpty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  return (
    // 보기마다 표가 하나라 제목은 패널 제목이 맡고, 여기서는 이름(aria-label)만 둔다.
    <section aria-label={title} className="space-y-3">
      <p className="text-xs text-slate-500">
        표의 틀만 맞춘 임시 화면입니다. 점수 규칙과 계산 값은 확정이 아닙니다.
      </p>
      <div className="overflow-hidden rounded-md border border-slate-200/90 bg-white shadow-xs">
        {isEmpty ? (
          <p className="px-5 py-6 text-sm text-slate-500">{emptyText}</p>
        ) : (
          <ScrollTableBox className="overscroll-x-none">
            <table className="w-full border-collapse whitespace-nowrap text-sm">{children}</table>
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
      <h2 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h2>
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

  const general = data.general.rows;
  const newcomer = data.newcomer.rows;
  const conference = data.conference.rows;
  const memberCells = (row: { term: number | null; trackLabel: string; name: string }) => (
    <>
      <td className={TD}>{row.term === null ? '-' : `${row.term}기`}</td>
      <td className={TD}>{row.trackLabel || '-'}</td>
      <td className={`${TD} font-semibold text-slate-900`}>{row.name}</td>
    </>
  );
  const memberHeads = (rowSpan?: number) =>
    ['기수', '부문', '이름'].map((label) => (
      <th key={label} rowSpan={rowSpan} className={TH}>
        {label}
      </th>
    ));

  return (
    <div className="space-y-8">
      {header}
      {view === 'ALL' && (
        <ScoreSection
          title="행사 최종 집계"
          isEmpty={data.total.rows.length === 0}
          emptyText="행사 참가자가 없습니다."
        >
          <thead>
            <tr className="border-b border-slate-200 text-[#4b4d52]">
              {memberHeads()}
              {['일반 행사', '신입 행사', '컨퍼런스'].map((label) => (
                <th key={label} className={TH}>
                  {label}
                </th>
              ))}
              <th className={`${TH} border-r-0`}>행사 최종 점수</th>
            </tr>
          </thead>
          <tbody>
            {data.total.rows.map((row) => (
              <tr
                key={row.key}
                className={`border-b border-slate-200 last:border-b-0 ${row.isExpelled ? 'bg-rose-50' : ''}`}
              >
                {memberCells(row)}
                <td className={NUM}>
                  {row.general === null ? '-' : <Points value={row.general} />}
                </td>
                <td className={NUM}>
                  {row.isExpelled ? (
                    <span className="font-sans font-semibold text-rose-600">제명 대상</span>
                  ) : row.newcomer === null ? (
                    '-'
                  ) : (
                    <Points value={row.newcomer} />
                  )}
                </td>
                <td className={NUM}>
                  {row.conference === null ? '-' : <Points value={row.conference} />}
                </td>
                <td className={`${NUM} border-r-0 bg-slate-50/50 font-semibold`}>
                  <Points value={row.total} />
                </td>
              </tr>
            ))}
          </tbody>
        </ScoreSection>
      )}
      {view === 'GENERAL' && (
        <ScoreSection
          title="일반 행사 점수"
          isEmpty={general.length === 0}
          emptyText="일반 행사의 참가자가 없습니다."
        >
          <thead>
            <tr className="border-b border-slate-200 text-[#4b4d52]">
              <th className={TH}>활동</th>
              {memberHeads()}
              {data.general.sessionLabels.map((label, index) => (
                // 이름이 같은 행사가 있을 수 있어 순서를 함께 쓴다.
                <th key={`${index}:${label}`} className={TH}>
                  {label}
                </th>
              ))}
              {['지각', '조퇴', '사유결석', '무단지각', '무단결석', '일반 행사 감점'].map(
                (label) => (
                  <th key={label} className={TH}>
                    {label}
                  </th>
                ),
              )}
              <th className={TH}>참석 행사 수</th>
              <th className={`${TH} border-r-0`}>ADV 이수</th>
            </tr>
          </thead>
          <tbody>
            {general.map((row) => (
              <tr key={row.key} className="border-b border-slate-200 last:border-b-0">
                <td className={TD}>{row.activity}</td>
                {memberCells(row)}
                {row.statuses.map((status, index) => (
                  <td key={`${index}:${data.general.sessionLabels[index]}`} className={TD}>
                    <StatusText status={status} />
                  </td>
                ))}
                <td className={NUM}>{row.lateCount}</td>
                <td className={NUM}>{row.earlyLeaveCount}</td>
                <td className={NUM}>{row.absentCount}</td>
                <td className={NUM}>{row.unexcusedLateCount}</td>
                <td className={NUM}>{row.unexcusedAbsentCount}</td>
                <td className={`${NUM} bg-slate-50/50`}>
                  <Points value={row.deduction} />
                </td>
                <td className={NUM}>{row.attendedCount ?? ''}</td>
                <td className={`${TD} border-r-0`}>
                  {row.attendedCount === null ? (
                    ''
                  ) : row.attendedCount > 0 ? (
                    '가능'
                  ) : (
                    <span className="font-semibold text-rose-600">불가</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </ScoreSection>
      )}

      {view === 'NEWCOMER' && (
        <ScoreSection
          title="신입 행사(OT, 컨퍼런스) 점수"
          isEmpty={newcomer.length === 0}
          emptyText="신입 행사의 참가자가 없습니다."
        >
          <thead>
            <tr className="border-b border-slate-200 text-[#4b4d52]">
              {memberHeads(2)}
              {data.newcomer.events.map((event) => (
                <th key={event.id} colSpan={2} className={TH}>
                  {event.title}
                </th>
              ))}
              <th rowSpan={2} className={TH}>
                신입 특칙 감점
              </th>
              <th rowSpan={2} className={`${TH} border-r-0`}>
                판정
              </th>
            </tr>
            <tr className="border-b border-slate-200 text-xs text-[#73757b]">
              {data.newcomer.events.flatMap((event) => [
                <th key={`${event.id}-status`} className={TH}>
                  출결
                </th>,
                <th key={`${event.id}-points`} className={TH}>
                  감점
                </th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {newcomer.map((row) => (
              <tr
                key={row.key}
                className={`border-b border-slate-200 last:border-b-0 ${row.deduction === null ? 'bg-rose-50' : ''}`}
              >
                {memberCells(row)}
                {row.results.flatMap((result, index) => {
                  const eventId = data.newcomer.events[index]?.id ?? index;
                  return [
                    <td key={`${eventId}-status`} className={TD}>
                      <StatusText status={result?.status ?? null} labels={NEWCOMER_LABELS} />
                    </td>,
                    <td key={`${eventId}-points`} className={NUM}>
                      {result?.points == null ? '-' : <Points value={result.points} />}
                    </td>,
                  ];
                })}
                <td className={`${NUM} bg-slate-50/50`}>
                  {row.deduction === null ? '-' : <Points value={row.deduction} />}
                </td>
                <td className={`${TD} border-r-0 font-semibold text-rose-600`}>
                  {row.deduction === null ? '제명 대상' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </ScoreSection>
      )}

      {view === 'CONFERENCE' && (
        <ScoreSection
          title="컨퍼런스(BASE, ADV) 점수"
          isEmpty={conference.length === 0}
          emptyText="컨퍼런스의 참가자가 없습니다."
        >
          <thead>
            <tr className="border-b border-slate-200 text-[#4b4d52]">
              <th className={TH}>행사</th>
              {memberHeads()}
              {['1차', '2차', '1차 가점', '2차 가점', '컨퍼런스 가점'].map((label) => (
                <th key={label} className={TH}>
                  {label}
                </th>
              ))}
              <th className={`${TH} border-r-0`}>비고</th>
            </tr>
          </thead>
          <tbody>
            {conference.map((row) => (
              <tr key={row.key} className="border-b border-slate-200 last:border-b-0">
                <td className={TD}>{row.eventTitle}</td>
                {memberCells(row)}
                <td className={TD}>
                  <StatusText status={row.first} labels={CONFERENCE_LABELS} />
                </td>
                <td className={TD}>
                  <StatusText status={row.second} labels={CONFERENCE_LABELS} />
                </td>
                <td className={NUM}>{signed(row.firstBonus)}</td>
                <td className={NUM}>{signed(row.secondBonus)}</td>
                <td className={`${NUM} bg-slate-50/50 font-semibold text-blue-700`}>
                  {signed(row.bonus)}
                </td>
                <td className={`${TD} border-r-0 text-left`}>{row.memo}</td>
              </tr>
            ))}
          </tbody>
        </ScoreSection>
      )}
    </div>
  );
}
