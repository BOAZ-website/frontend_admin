import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { readStorage, writeStorage } from '@/shared/lib/storage';
import { downloadCsv } from '@/shared/lib/csv';
import { Fragment, useMemo, useState } from 'react';
import { Download } from 'lucide-react';

import { fetchAttendanceOverview } from '@/entities/attendance/api/attendanceOverviewApi';
import { fetchSeasonScores } from '@/entities/attendance/api/seasonScoreApi';
import type {
  AttendanceOverview,
  OverviewColumn,
} from '@/entities/attendance/model/attendanceOverviewDto';
import type { SeasonScores, SeasonScoreUnit } from '@/entities/attendance/model/seasonScoreDto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { ATTEND_STATUS_TEXT } from '@/entities/attendance/ui/attendStatusTextClass';
import { ScoreValue } from '@/entities/attendance/ui/ScoreValue';
import { toLoadFailure, type LoadFailure } from '@/shared/lib/formatApiError';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { Tooltip } from '@/shared/ui/Tooltip';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { INDEX_WIDTH, TERM_WIDTH, TRACK_WIDTH, WEEK_WIDTH } from '@/shared/ui/table/columnWidths';
import { NAME_WIDTH } from '@/shared/ui/table/nameColumn';
import {
  BODY_CELL,
  HEAD_CELL,
  NAME_CELL,
  NOTE_HEAD_CELL,
  NUMBER_CELL,
  pairRowClass,
  STATUS_CELL,
  TEXT_MUTED,
} from '@/shared/ui/table/tableStyles';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';
import { cohortsOf } from '@/entities/cohort/model/lib';
import type { SemesterDto } from '@/entities/cohort/model/dto';
import { CohortSelect } from '@/entities/cohort/ui/CohortSelect';
import { useLoaded } from '@/shared/lib/useLoaded';
import { fetchAppliedScoreRule } from '@/entities/score-rule/api/scoreRuleApi';
import { regularRuleNotes } from '@/entities/score-rule/model/attendanceScore';
import { getTrackFilterLabel, trackLabelOf, type Track } from '@/entities/track/model/track';
import { SCORE_COLUMNS, type RuleNotes } from '../model/scoreColumns';
import { buildScoreCsv } from '../model/scoreCsv';
import { scoreRecords, type DisplayStatus, type MemberFullRecord } from '../model/scoreRecords';
import { SCORE_COLUMN_CLASS } from './scoreColumnClass';

/** CSV 다운로드를 아직 할 수 없는 이유. 버튼에 마우스를 올리면 보인다. */
const CSV_BLOCKED_REASON = '활동 점수가 아직 연결되지 않아 저장할 수 없습니다';

const SCORE_PERIOD_ITEMS = [
  { id: 'MID', label: '방학' },
  { id: 'FINAL', label: '학기' },
] as const;

type ScorePeriod = (typeof SCORE_PERIOD_ITEMS)[number]['id'];

const PERIOD_TYPE = { MID: 'VACATION', FINAL: 'SEMESTER' } as const;

/** 점수 집계 화면은 출결 종합을 BASE, ADV 등록만 한 번에 읽는다(ATT-79). */
const fetchOverview = (seasonId: string): Promise<AttendanceOverview> =>
  fetchAttendanceOverview(Number(seasonId), { season_role: 'BASE,ADV' });

const fetchScores = (key: string): Promise<SeasonScores> => {
  const [seasonId, unit] = key.split(':');
  return fetchSeasonScores(Number(seasonId), unit as SeasonScoreUnit);
};

/** 표 위·아래 영역 높이(px, ScrollTableBox): 1440×900에서 잰 제목·탭·필터 줄(표 위쪽 242px)과 아래 여백. */
const SCORE_TABLE_RESERVED_PX = 221;

export function ScoresPage({
  semesters,
  currentCohort,
}: {
  semesters: readonly SemesterDto[];
  currentCohort: number | null;
}) {
  const [period, setPeriod] = useState<ScorePeriod>(() =>
    readStorage('boaz_att_scores_tab', 'session')?.endsWith('FINAL') ? 'FINAL' : 'MID',
  );
  const [chosenCohort, setChosenCohort] = useState<number | null>(() => {
    const saved = Number(readStorage('boaz_att_scores_cohort', 'session'));
    return Number.isInteger(saved) && saved > 0 ? saved : null;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [chosenTerm, setChosenTerm] = useState(
    () => readStorage('boaz_att_scores_term', 'session') ?? '',
  );
  const [trackFilter, setTrackFilter] = useState<'ALL' | Track>('ALL');
  const activeSemester =
    semesters.find(({ cohort }) => cohort === chosenCohort) ??
    semesters.find(({ cohort }) => cohort === currentCohort) ??
    semesters[0];
  const cohortOptions = cohortsOf(semesters.map(({ cohort }) => cohort));
  const cohortLabels = Object.fromEntries(
    semesters.map(({ cohort, semester }) => [cohort, semester]),
  );
  // 고른 값이 없으면 BASE부터 보인다.
  const termFilter = chosenTerm === 'ALL' || chosenTerm === 'ADV' ? chosenTerm : 'BASE';

  const seasonKey = activeSemester ? String(activeSemester.cohort) : null;
  const overview = useLoaded(seasonKey, fetchOverview, true);
  // 머리글의 배점 설명은 보는 반기에 적용된 점수 규칙에서 읽는다. 못 읽으면 `-`로 둔다.
  const appliedRule = useLoaded(activeSemester?.semester ?? null, fetchAppliedScoreRule, true);
  const ruleNotes = appliedRule.data ? regularRuleNotes(appliedRule.data) : null;
  // 점수 조회 권한이 없으면 출결 종합의 점수가 모두 비어 온다. 그때는 점수 집계를 부르지 않고 점수 칸을 비운다.
  const canReadScore = overview.data?.rows.some((row) => row.score !== null) ?? false;
  const scores = useLoaded(
    canReadScore && seasonKey ? `${seasonKey}:${PERIOD_TYPE[period]}` : null,
    fetchScores,
    true,
  );
  // 병행 가점, 감점은 반기 전체 점수에만 있다(ATT-72). 화면에는 반기 전체 탭이 없어 학기 탭에서 함께 보인다.
  const seasonScores = useLoaded(
    canReadScore && seasonKey && period === 'FINAL' ? `${seasonKey}:SEASON` : null,
    fetchScores,
    true,
  );

  // 학기 탭은 반기 전체 점수까지 있어야 총점이 맞는다. 하나라도 없으면 일부만 더한 값 대신 `-`를 보인다.
  const sheetScores = period === 'FINAL' && !seasonScores.data ? null : scores.data;
  const failedReads = [overview, scores, seasonScores].filter((read) => read.error);

  const weeks = useMemo(() => scoreWeeks(overview.data, period), [overview.data, period]);
  const records = useMemo(
    () =>
      scoreRecords(
        overview.data,
        sheetScores,
        seasonScores.data,
        weeks,
        searchQuery,
        termFilter,
        trackFilter,
      ),
    [overview.data, sheetScores, seasonScores.data, weeks, searchQuery, termFilter, trackFilter],
  );

  const handleDownloadCsv = () => {
    const csv = buildScoreCsv(
      weeks.map(weekLabelOf),
      records.map((m) => ({
        term: m.term,
        trackLabel: trackLabelOf(m.track, m.term) ?? '',
        name: m.name,
        sessionWeeks: m.sessionWeeks,
        scores: m.scores,
      })),
    );
    downloadCsv(
      csv,
      `BOAZ_${activeSemester?.semester ?? ''}_${termFilter}_${period}_점수집계표_${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <div className="space-y-4">
      {/* 0. 상단 페이지 제목 영역 */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <div className="flex min-w-0 items-center gap-3.5">
          <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
            <FadeOverflowText text="출결 점수 집계" />
          </h2>
          <SegmentedToggle
            label="기간"
            items={SCORE_PERIOD_ITEMS}
            value={period}
            onChange={(nextPeriod) => {
              setPeriod(nextPeriod);
              writeStorage('boaz_att_scores_tab', nextPeriod, 'session');
            }}
          />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Tooltip label={CSV_BLOCKED_REASON} align="end" isBlocked>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled
              aria-label={`CSV 다운로드 (${CSV_BLOCKED_REASON})`}
              // 쓸 수 없는 버튼은 마우스 동작을 감싼 칸(말풍선)에 넘긴다.
              className="pointer-events-none inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-500"
            >
              <Download size={14} aria-hidden="true" />
              CSV 다운로드
            </button>
          </Tooltip>
          {activeSemester && (
            <CohortSelect
              value={activeSemester.cohort}
              cohorts={cohortOptions}
              labels={cohortLabels}
              onChange={(cohort) => {
                setChosenCohort(cohort);
                writeStorage('boaz_att_scores_cohort', String(cohort), 'session');
                setChosenTerm('');
                writeStorage('boaz_att_scores_term', '', 'session');
              }}
            />
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
          <FilterDropdown<'ALL' | Track>
            ariaLabel="부문 필터"
            title="전체 부문"
            value={trackFilter}
            options={[
              { value: 'ALL', label: '전체 부문' },
              ...(['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const).map((track) => ({
                value: track,
                label: getTrackFilterLabel(track),
              })),
            ]}
            onChange={setTrackFilter}
          />
          <FilterDropdown<string>
            ariaLabel="활동 기수 필터"
            title="전체 활동 기수"
            value={termFilter}
            options={[
              { value: 'ALL', label: '전체 활동 기수' },
              { value: 'BASE', label: 'BASE' },
              { value: 'ADV', label: 'ADV' },
            ]}
            onChange={(term) => {
              setChosenTerm(term);
              writeStorage('boaz_att_scores_term', term, 'session');
            }}
          />
          <SearchInput
            ariaLabel="이름 검색"
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="이름 검색"
          />
        </FadeScrollRow>
      </div>

      <ScoreTable
        key={period}
        period={period}
        weeks={weeks}
        records={records}
        ruleNotes={ruleNotes}
        failure={toLoadFailure(failedReads[0]?.error)}
        onRetry={() => failedReads.forEach((read) => read.reload())}
        isLoading={!overview.data && overview.isLoading}
        hasSheet={overview.data !== null}
      />
    </div>
  );
}

const weekLabelOf = (week: OverviewColumn): string => `${week.week_no}주차`;

/** 그 기간의 주차 열. BASE 열과 ADV 열이 같은 주차를 가리키므로 주차마다 하나만 남긴다. */
function scoreWeeks(overview: AttendanceOverview | null, period: ScorePeriod): OverviewColumn[] {
  const seen = new Set<number>();
  return (overview?.columns ?? []).filter((column) => {
    if (
      (column.activity_type !== 'BASE' && column.activity_type !== 'ADV') ||
      column.period_type !== PERIOD_TYPE[period] ||
      column.week_id === null ||
      seen.has(column.week_id)
    )
      return false;
    seen.add(column.week_id);
    return true;
  });
}

/** 화면에 보이는 상태 글자의 색. 무단지각은 지각, 무단결석은 결석으로 보이므로 그 색을 따른다. */
const STATUS_KEY: Readonly<Record<DisplayStatus, AttendanceStatus>> = {
  출석: 'present',
  비대면: 'remote',
  지각: 'late',
  조퇴: 'earlyLeave',
  결석: 'absent',
  인정결석: 'excusedAbsent',
  미정: 'unmarked',
};

/** 앞쪽 네 열(왼쪽부터). 열 이름이 너비를 기억하는 id다. */
const LEAD_COLUMNS = [
  { id: '#', width: INDEX_WIDTH },
  { id: '기수', width: TERM_WIDTH },
  { id: '이름', width: NAME_WIDTH },
  { id: '부문', width: TRACK_WIDTH },
];

// border-separate 표에서는 줄(tr)의 테두리가 그려지지 않아 아래 선은 칸마다 준다.
const HEAD_LINE =
  'bg-slate-100 text-sm divide-x divide-slate-200 [&>th]:border-b [&>th]:border-slate-200';
const BODY_LINE = '[&>td]:border-b [&>td]:border-slate-200';

function ScoreTable({
  period,
  weeks,
  records,
  ruleNotes,
  failure,
  onRetry,
  isLoading,
  hasSheet,
}: {
  period: ScorePeriod;
  weeks: readonly OverviewColumn[];
  records: readonly MemberFullRecord[];
  ruleNotes: RuleNotes;
  failure: LoadFailure | null;
  onRetry: () => void;
  isLoading: boolean;
  hasSheet: boolean;
}) {
  // 표마다 열 너비를 따로 기억한다. 머리가 두 줄인 표(중간 집계)는 아래 줄 칸이 열이고 너비는 colgroup에 준다.
  const weekColumnIds = weeks.map((w) => `week-${w.week_no}`);
  const columnIds = [
    ...LEAD_COLUMNS.map((column) => column.id),
    ...weekColumnIds,
    ...SCORE_COLUMNS.map((column) => column.id),
  ];
  const resize = useColumnResize({
    columnIds: columnIds,
    storageKey:
      period === 'MID' ? 'boaz_table_columns:scores-base-mid' : 'boaz_table_columns:scores-term',
  });

  return (
    <section className="space-y-2">
      <div className="rounded-md border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        {/* 줄이 적으면 표 높이에서 끝나고, 많으면 화면 높이 안에서 넘겨 가로 막대가 늘 보이며 머리 줄이 고정된다. */}
        <ScrollTableBox reservedPx={SCORE_TABLE_RESERVED_PX}>
          {failure ? (
            <div className="px-3 py-3">
              <InlineLoadFailure
                failure={failure}
                title="점수표를 불러오지 못했습니다."
                onRetry={onRetry}
              />
            </div>
          ) : (
            isLoading && (
              <div role="status" className="px-5 py-3 text-sm text-slate-500">
                점수표를 불러오는 중입니다.
              </div>
            )
          )}
          {hasSheet && (
            <table
              // 가장 좁은 너비는 머리 칸의 min-w 합으로 정해지므로 표에는 따로 두지 않는다.
              // 머리가 두 줄인 표는 border-collapse로 두면 고정된 머리 줄 사이로 본문이 비쳐 보여, 칸마다 테두리를 준다.
              className="w-full border-separate border-spacing-0 text-sm whitespace-nowrap"
              style={resize.tableStyle}
            >
              <colgroup>
                {columnIds.map((id) => (
                  <col key={id} style={{ width: resize.widthOf(id) }} />
                ))}
              </colgroup>
              <thead>
                {/* 1행: 대분류 및 상단 컬럼명 */}
                <tr className={HEAD_LINE}>
                  {LEAD_COLUMNS.map(({ id, width }) => (
                    <ResizableTh
                      key={id}
                      resize={resize}
                      columnId={id}
                      label={id}
                      rowSpan={2}
                      className={HEAD_CELL}
                      style={{ minWidth: width }}
                    >
                      {id}
                    </ResizableTh>
                  ))}

                  {weeks.length > 0 && (
                    <th colSpan={weeks.length} className={`${NOTE_HEAD_CELL} px-2 py-2`}>
                      {period === 'MID' ? '방학' : '학기'} 세션 출결
                    </th>
                  )}

                  {SCORE_COLUMNS.map((column, i) => {
                    const { group } = column;
                    if (group && SCORE_COLUMNS[i - 1]?.group === group) return null;
                    return column.detailOf ? (
                      <th
                        key={column.id}
                        colSpan={group ? SCORE_COLUMNS.filter((c) => c.group === group).length : 1}
                        className={`${NOTE_HEAD_CELL} px-2 py-2`}
                      >
                        {group ?? column.label}
                      </th>
                    ) : (
                      <ResizableTh
                        key={column.id}
                        resize={resize}
                        columnId={column.id}
                        label={column.label}
                        rowSpan={2}
                        className={`${HEAD_CELL} ${SCORE_COLUMN_CLASS[column.field].width}`}
                      />
                    );
                  })}
                </tr>

                {/* 2행: 주차(API가 내려준 주차) 및 각 컬럼 감점/안내 */}
                <tr className={HEAD_LINE}>
                  {weeks.map((w) => (
                    <ResizableTh
                      resize={resize}
                      columnId={`week-${w.week_no}`}
                      label={weekLabelOf(w)}
                      key={w.week_no}
                      className={`${NOTE_HEAD_CELL} px-1.5 py-2`}
                      style={{ minWidth: WEEK_WIDTH }}
                    >
                      {weekLabelOf(w)}
                    </ResizableTh>
                  ))}

                  {SCORE_COLUMNS.map(
                    (column) =>
                      column.detailOf && (
                        <ResizableTh
                          key={column.id}
                          resize={resize}
                          columnId={column.id}
                          label={column.label}
                          className={`${NOTE_HEAD_CELL} ${SCORE_COLUMN_CLASS[column.field].width}`}
                        >
                          <div
                            className={`px-1 py-2 text-xs leading-tight font-normal ${TEXT_MUTED}`}
                          >
                            {column.detailOf(ruleNotes).map((line, lineIndex) => (
                              <Fragment key={lineIndex}>
                                {lineIndex > 0 && <br />}
                                {line}
                              </Fragment>
                            ))}
                          </div>
                        </ResizableTh>
                      ),
                  )}
                </tr>
              </thead>
              <tbody>
                {records.map((m, index) => {
                  // 병행 회원은 본래 부문(윗줄)과 병행 부문(아랫줄) 두 줄로 보이고, 기수, 이름, 점수 칸은 합친다.
                  const span = m.parallelWeeks ? 2 : 1;
                  const weekCells = (statuses: readonly DisplayStatus[]) =>
                    statuses.map((st, i) => (
                      <td key={weeks[i]?.week_no ?? i} className={STATUS_CELL}>
                        <span className={ATTEND_STATUS_TEXT[STATUS_KEY[st]]}>{st}</span>
                      </td>
                    ));
                  const trackCell = (track: string) => (
                    <td className={BODY_CELL}>{trackLabelOf(track, m.term)}</td>
                  );
                  return (
                    <Fragment key={m.id}>
                      <tr className={`${pairRowClass(0, span)} ${BODY_LINE}`}>
                        <td rowSpan={span} className={BODY_CELL}>
                          {index + 1}
                        </td>
                        <td rowSpan={span} className={BODY_CELL}>
                          {m.term}기
                        </td>
                        <td rowSpan={span} className={NAME_CELL}>
                          {m.name}
                        </td>
                        {trackCell(m.track)}
                        {weekCells(m.sessionWeeks)}

                        {SCORE_COLUMNS.map((column) => (
                          <td
                            key={column.id}
                            rowSpan={column.isPerTrack ? 1 : span}
                            className={`${NUMBER_CELL} ${SCORE_COLUMN_CLASS[column.field].cell ?? ''}`}
                          >
                            <ScoreValue
                              score={
                                column.isPerTrack
                                  ? m.trackScores[column.field]
                                  : m.scores[column.field]
                              }
                            />
                          </td>
                        ))}
                      </tr>
                      {m.parallelWeeks && m.parallelTrack && (
                        // 이 줄의 마지막 칸 오른쪽에는 윗줄에서 합친 칸이 있어 구분선을 따로 긋는다.
                        <tr
                          className={`${pairRowClass(1, span)} ${BODY_LINE} [&>td:last-child]:border-r`}
                        >
                          {trackCell(m.parallelTrack)}
                          {weekCells(m.parallelWeeks)}
                          {SCORE_COLUMNS.map(
                            (column) =>
                              column.isPerTrack && (
                                <td
                                  key={column.id}
                                  className={`${NUMBER_CELL} ${SCORE_COLUMN_CLASS[column.field].cell ?? ''}`}
                                >
                                  <ScoreValue score={m.parallelScores?.[column.field] ?? null} />
                                </td>
                              ),
                          )}
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </ScrollTableBox>
      </div>
    </section>
  );
}
