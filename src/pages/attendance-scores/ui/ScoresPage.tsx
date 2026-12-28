import { readStorage, writeStorage } from '@/shared/lib/storage';
import { downloadCsv } from '@/shared/lib/csv';
import { Fragment, useMemo, useState } from 'react';
import { Download } from 'lucide-react';

import { fetchAttendanceOverview } from '@/entities/attendance/api/attendanceOverviewApi';
import { fetchSeasonScores } from '@/entities/attendance/api/seasonScoreApi';
import type {
  AttendanceOverview,
  OverviewColumn,
  OverviewStatus,
} from '@/entities/attendance/model/attendanceOverviewDto';
import type {
  SeasonScoreKind,
  SeasonScoreRow,
  SeasonScores,
  SeasonScoreUnit,
} from '@/entities/attendance/model/seasonScoreDto';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { toLoadFailure, type LoadFailure } from '@/shared/lib/formatApiError';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { Tooltip } from '@/shared/ui/Tooltip';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';
import { cohortsOf } from '@/entities/cohort/model/lib';
import type { SemesterDto } from '@/entities/cohort/model/dto';
import { CohortSelect } from '@/entities/cohort/ui/CohortSelect';
import { useLoaded } from '@/shared/lib/useLoaded';
import { getTrackFilterLabel, trackLabelOf, type Track } from '@/entities/track/model/track';
import { parallelDeductions, parallelPointsOf } from '../model/parallelDeductions';
import { buildScoreCsv } from '../model/scoreCsv';

/** CSV 저장을 아직 할 수 없는 이유. 저장 버튼에 마우스를 올리면 보인다. */
const CSV_BLOCKED_REASON = '활동 점수가 아직 연결되지 않아 저장할 수 없습니다';

const SCORE_PERIOD_ITEMS = [
  { id: 'MID', label: '방학' },
  { id: 'FINAL', label: '학기' },
] as const;

type ScorePeriod = (typeof SCORE_PERIOD_ITEMS)[number]['id'];

const PERIOD_TYPE = { MID: 'VACATION', FINAL: 'SEMESTER' } as const;

export type DisplayStatus = '출석' | '비대면' | '지각' | '조퇴' | '결석' | '인정결석' | '미정';

/**
 * 점수표 한 행. 주차 칸은 출결 종합(ATT-79), 점수는 반기 점수 집계(ATT-72)가 계산해 내려주고,
 * 화면은 출결 상태를 표시용 글자로 바꾸기만 한다.
 */
interface MemberFullRecord {
  /** 등록 id */
  id: number;
  term: number;
  name: string;
  track: string;
  parallelTrack: string | null;
  sessionWeeks: DisplayStatus[];
  /** 병행 부문의 주차 칸. 병행하지 않으면 null. */
  parallelWeeks: DisplayStatus[] | null;
  /** 지각, 조퇴, 결석, 세션 점수, 스터디 점수, 행사 점수, 총 점수 순서. 값이 없으면 `-`. */
  scores: (number | string)[];
  /** 병행 부문 줄의 지각, 조퇴, 결석, 세션 점수. 병행하지 않으면 null. `scores`의 앞 네 칸은 이 값을 뺀 본래 부문 몫이다. */
  parallelScores: (number | string)[] | null;
}

function toDisplayStatus(status: OverviewStatus | null): DisplayStatus {
  if (status === 'PRESENT') return '출석';
  if (status === 'REMOTE') return '비대면';
  if (status === 'LATE' || status === 'UNEXCUSED_LATE') return '지각';
  if (status === 'EARLY_LEAVE') return '조퇴';
  if (status === 'APPROVED_ABSENCE') return '인정결석';
  if (status === 'EXCUSED_ABSENCE' || status === 'UNEXCUSED_ABSENCE') return '결석';
  return '미정';
}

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
        // CSV 열은 지각, 조퇴, 결석, 출석점수, 스터디 점수, 총 점수다.
        scores: [0, 1, 2, 3, 4, 6].map((index) => {
          const value = m.scores[index];
          return typeof value === 'number' ? value : null;
        }),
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
        <div className="flex flex-wrap items-center gap-3.5">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">출결 점수 집계</h2>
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
              aria-label={`CSV 저장 (${CSV_BLOCKED_REASON})`}
              // 쓸 수 없는 버튼은 마우스 동작을 감싼 칸(말풍선)에 넘긴다.
              className="pointer-events-none inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-500"
            >
              <Download size={14} aria-hidden="true" />
              CSV 저장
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

      <div className="flex flex-wrap items-center justify-end gap-2">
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
      </div>

      <ScoreTable
        key={period}
        period={period}
        weeks={weeks}
        records={records}
        failure={toLoadFailure(failedReads[0]?.error)}
        onRetry={() => failedReads.forEach((read) => read.reload())}
        isLoading={!overview.data && overview.isLoading}
        hasSheet={overview.data !== null}
      />
    </div>
  );
}

/** 병행 부문 줄의 지각, 조퇴, 결석, 세션 점수 칸 색. 본래 부문 줄과 같다. */
const PARALLEL_SCORE_CELLS = [
  { id: '지각', className: 'text-amber-600' },
  { id: '조퇴', className: 'text-amber-600' },
  { id: '결석', className: 'text-rose-600' },
  { id: '세션 점수', className: 'text-[#4b4d52] bg-slate-50/50' },
];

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

/** 지각, 조퇴, 결석, 세션 점수, 스터디 점수, 행사 점수, 총 점수 순서. 점수가 없으면 모두 `-`. */
function displayScores(row: SeasonScoreRow | undefined): (number | string)[] {
  if (!row) return Array.from({ length: 7 }, () => '-');
  const session = row.scores.find((score) => score.kind === 'SESSION')?.details ?? [];
  const deduction = (...ruleKeys: string[]) =>
    session
      .filter((detail) => ruleKeys.includes(detail.rule_key))
      .reduce((sum, detail) => sum + detail.subtotal, 0);
  const subtotalOf = (kind: SeasonScoreKind) =>
    row.scores.find((score) => score.kind === kind)?.subtotal ?? 0;
  return [
    deduction('LATE', 'UNEXCUSED_LATE', 'UNEXCUSED_LATE_BUNDLE'),
    deduction('EARLY_LEAVE'),
    deduction('EXCUSED_ABSENCE', 'APPROVED_ABSENCE', 'UNEXCUSED_ABSENCE'),
    subtotalOf('SESSION'),
    // 스터디 점수는 스터디장, 친바 가점을 포함한 소계다. 세 소계의 합이 총 점수다.
    subtotalOf('STUDY'),
    subtotalOf('EVENT'),
    row.total_score,
  ];
}

function scoreRecords(
  overview: AttendanceOverview | null,
  scores: SeasonScores | null,
  seasonScores: SeasonScores | null,
  weeks: readonly OverviewColumn[],
  searchQuery: string,
  termFilter: string,
  trackFilter: 'ALL' | Track,
): MemberFullRecord[] {
  const query = searchQuery.trim();
  const scoreOf = new Map((scores?.rows ?? []).map((row) => [row.enrollment_id, row]));
  const seasonScoreOf = new Map((seasonScores?.rows ?? []).map((row) => [row.enrollment_id, row]));
  return (overview?.rows ?? []).flatMap((row) => {
    const name = displayNameOf(row.name, row.name_suffix);
    if (
      !name.includes(query) ||
      (termFilter !== 'ALL' && row.season_role !== termFilter) ||
      // 부문 필터는 그 부문을 병행하는 회원도 포함한다(ATT-79).
      (trackFilter !== 'ALL' && row.track !== trackFilter && row.parallel_track !== trackFilter)
    )
      return [];
    const cellOf = new Map(row.cells.map((cell) => [cell.column_key, cell]));
    const cells = weeks.map((week) => cellOf.get(`${row.season_role}:${week.week_id}`));
    const scoreRow = scoreOf.get(row.enrollment_id);
    const parallelPoints = parallelPointsOf(seasonScoreOf.get(row.enrollment_id));
    // 병행 점수는 세션 점수(3번째)와 총 점수(마지막)에 더한다.
    const scores = displayScores(scoreRow).map((score, i, all) =>
      typeof score === 'number' && (i === 3 || i === all.length - 1)
        ? score + parallelPoints
        : score,
    );
    const parallel =
      row.parallel_track && scoreRow
        ? parallelDeductions(
            scoreRow,
            // 휴강 주차 기록은 점수에 들어가지 않는다.
            cells.map((cell, i) => (weeks[i].is_void ? null : (cell?.parallel?.status ?? null))),
            parallelPoints,
          )
        : null;
    return [
      {
        id: row.enrollment_id,
        term: row.term,
        name,
        track: row.track,
        parallelTrack: row.parallel_track,
        sessionWeeks: cells.map((cell) => toDisplayStatus(cell?.status ?? null)),
        parallelWeeks: row.parallel_track
          ? cells.map((cell) => toDisplayStatus(cell?.parallel?.status ?? null))
          : null,
        scores: scores.map((score, i) =>
          parallel && i < parallel.length && typeof score === 'number'
            ? score - parallel[i]
            : score,
        ),
        parallelScores: row.parallel_track ? (parallel ?? ['-', '-', '-', '-']) : null,
      },
    ];
  });
}

function ScoreTable({
  period,
  weeks,
  records,
  failure,
  onRetry,
  isLoading,
  hasSheet,
}: {
  period: ScorePeriod;
  weeks: readonly OverviewColumn[];
  records: readonly MemberFullRecord[];
  failure: LoadFailure | null;
  onRetry: () => void;
  isLoading: boolean;
  hasSheet: boolean;
}) {
  // 표마다 열 너비를 따로 기억한다. 머리가 두 줄인 표(중간 집계)는 아래 줄 칸이 열이고 너비는 colgroup에 준다.
  const weekColumnIds = weeks.map((w) => `week-${w.week_no}`);
  const columnIds = [
    '#',
    '기수',
    '이름',
    '부문',
    ...weekColumnIds,
    '지각',
    '조퇴',
    '결석',
    '출석점수',
    '스터디 점수',
    '행사 점수',
    '중간점수',
  ];
  const resize = useColumnResize({
    columnIds: columnIds,
    storageKey:
      period === 'MID' ? 'boaz_table_columns:scores-base-mid' : 'boaz_table_columns:scores-term',
  });

  // 출결 상태 텍스트 렌더링 (상태로 보기 모드 고정)
  const renderStatus = (st: DisplayStatus) => {
    switch (st) {
      case '출석':
        return <span className="text-emerald-600 font-normal">출석</span>;
      case '비대면':
        return <span className="text-indigo-600 font-semibold">비대면</span>;
      case '지각':
        return <span className="text-amber-600 font-semibold">지각</span>;
      case '조퇴':
        return <span className="text-amber-600 font-semibold">조퇴</span>;
      case '결석':
        return <span className="text-rose-600 font-semibold">결석</span>;
      case '인정결석':
        return <span className="text-blue-600 font-normal">인정결석</span>;
      case '미정':
      default:
        return <span className="text-slate-500 font-normal">미정</span>;
    }
  };

  return (
    <section className="space-y-2">
      <div
        className="rounded-md border border-slate-200/90 bg-white shadow-xs overflow-hidden"
        style={{
          height: `max(224px, calc(100dvh - ${SCORE_TABLE_RESERVED_PX}px))`,
        }}
      >
        {/* 표를 화면 높이에 맞춰 가로 막대가 늘 화면 안에 보이게 하고, 머리 줄은 위에 고정한다. */}
        <ScrollTableBox className="h-full">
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
              // 머리가 두 줄인 표는 border-collapse로 두면 고정된 머리 줄 사이로 본문이 비쳐 보여, 칸마다 테두리를 준다.
              className="w-full border-separate border-spacing-0 text-sm whitespace-nowrap min-w-[1213px]"
              style={resize.tableStyle}
            >
              <colgroup>
                {columnIds.map((id) => (
                  <col key={id} style={{ width: resize.widthOf(id) }} />
                ))}
              </colgroup>
              <thead>
                {/* 1행: 대분류 및 상단 컬럼명 */}
                <tr className="bg-slate-100 text-[#4b4d52] text-sm [&>th]:border-b [&>th]:border-slate-200">
                  <ResizableTh
                    resize={resize}
                    columnId="#"
                    label="#"
                    rowSpan={2}
                    className="min-w-[48px] py-2 px-2 text-center font-normal text-xs text-slate-500 border-r border-slate-200 align-middle bg-slate-100"
                  >
                    #
                  </ResizableTh>
                  <ResizableTh
                    resize={resize}
                    columnId="기수"
                    label="기수"
                    rowSpan={2}
                    className="min-w-[72px] py-2 px-3 text-center font-semibold border-r border-slate-200 align-middle bg-slate-100 whitespace-nowrap"
                  >
                    기수
                  </ResizableTh>
                  <ResizableTh
                    resize={resize}
                    columnId="이름"
                    label="이름"
                    rowSpan={2}
                    className="min-w-[95px] py-2 px-3 text-center font-semibold border-r border-slate-200 align-middle bg-slate-100 whitespace-nowrap"
                  >
                    이름
                  </ResizableTh>
                  <ResizableTh
                    resize={resize}
                    columnId="부문"
                    label="부문"
                    rowSpan={2}
                    className="min-w-[105px] py-2 px-3 text-center font-semibold border-r border-slate-200 align-middle bg-slate-100 whitespace-nowrap"
                  >
                    부문
                  </ResizableTh>

                  {weeks.length > 0 && (
                    <th
                      colSpan={weeks.length}
                      className="py-2 px-2 text-center font-semibold text-[#4b4d52] bg-slate-100 border-r border-slate-200 border-b border-slate-200"
                    >
                      {period === 'MID' ? '방학' : '학기'} 세션 출결
                    </th>
                  )}

                  <th className="min-w-[84px] py-2 px-2 text-center font-semibold text-[#4b4d52] border-r border-slate-200 bg-slate-100">
                    지각
                  </th>
                  <th className="min-w-[70px] py-2 px-2 text-center font-semibold text-[#4b4d52] border-r border-slate-200 bg-slate-100">
                    조퇴
                  </th>
                  <th className="min-w-[84px] py-2 px-2 text-center font-semibold text-[#4b4d52] border-r border-slate-200 bg-slate-100">
                    결석
                  </th>
                  <ResizableTh
                    resize={resize}
                    columnId="출석점수"
                    label="세션 점수"
                    rowSpan={2}
                    className="min-w-[84px] py-2 px-2 text-center font-semibold border-r border-slate-200 bg-slate-100 text-[#4b4d52] align-middle"
                  />

                  <ResizableTh
                    resize={resize}
                    columnId="스터디 점수"
                    label="스터디 점수"
                    rowSpan={2}
                    className="min-w-[80px] py-2 px-2 text-center font-semibold border-r border-slate-200 bg-slate-100 text-[#4b4d52] align-middle"
                  />
                  <ResizableTh
                    resize={resize}
                    columnId="행사 점수"
                    label="행사 점수"
                    rowSpan={2}
                    className="min-w-[80px] py-2 px-2 text-center font-semibold border-r border-slate-200 bg-slate-100 text-[#4b4d52] align-middle"
                  />
                  <th className="min-w-[110px] py-2 px-2 text-center font-semibold text-[#4b4d52] bg-slate-100">
                    총 점수
                  </th>
                </tr>

                {/* 2행: 주차(API가 내려준 주차) 및 각 컬럼 감점/안내 */}
                <tr className="bg-slate-100 text-sm [&>th]:border-b [&>th]:border-slate-200">
                  {weeks.map((w) => (
                    <ResizableTh
                      resize={resize}
                      columnId={`week-${w.week_no}`}
                      label={weekLabelOf(w)}
                      key={w.week_no}
                      className="min-w-[70px] py-2 px-1 text-center border-r border-slate-200 bg-slate-100 font-semibold text-[#4b4d52] text-sm"
                    >
                      {weekLabelOf(w)}
                    </ResizableTh>
                  ))}

                  <ResizableTh
                    resize={resize}
                    columnId="지각"
                    label="지각"
                    className="py-2 px-1 text-center border-r border-slate-200 text-xs text-[#73757b] font-normal leading-tight"
                  >
                    기본 -1
                    <br />
                    (3회 -4)
                  </ResizableTh>
                  <ResizableTh
                    resize={resize}
                    columnId="조퇴"
                    label="조퇴"
                    className="py-2 px-1 text-center border-r border-slate-200 text-xs text-[#73757b] font-normal"
                  >
                    기본 -1
                  </ResizableTh>
                  <ResizableTh
                    resize={resize}
                    columnId="결석"
                    label="결석"
                    className="py-2 px-1 text-center border-r border-slate-200 text-xs text-[#73757b] font-normal leading-tight"
                  >
                    기본 -3
                    <br />
                    무단 -4
                  </ResizableTh>

                  <ResizableTh
                    resize={resize}
                    columnId="중간점수"
                    label="총 점수"
                    className="py-2 px-1 text-center text-xs text-[#73757b] font-normal"
                  >
                    세션 + 스터디 + 행사
                  </ResizableTh>
                </tr>
              </thead>
              <tbody>
                {records.map((m, index) => {
                  const [late, early, absent, attendance, study, event, total] = m.scores;
                  // 병행 회원은 본래 부문(윗줄)과 병행 부문(아랫줄) 두 줄로 보이고, 기수, 이름, 점수 칸은 합친다.
                  const span = m.parallelWeeks ? 2 : 1;
                  const weekCells = (statuses: readonly DisplayStatus[]) =>
                    statuses.map((st, i) => (
                      <td
                        key={weeks[i]?.week_no ?? i}
                        className="py-4 px-2 text-center border-r border-slate-200 font-sans"
                      >
                        {renderStatus(st)}
                      </td>
                    ));
                  const trackCell = (track: string) => (
                    <td className="py-4 px-3 text-center text-[#4b4d52] font-normal border-r border-slate-200 whitespace-nowrap">
                      {trackLabelOf(track, m.term)}
                    </td>
                  );
                  return (
                    <Fragment key={m.id}>
                      <tr className="hover:bg-slate-50/70 transition-colors text-sm [&>td]:border-b [&>td]:border-slate-200">
                        <td
                          rowSpan={span}
                          className="py-4 px-2 text-center font-mono text-xs text-slate-500 border-r border-slate-200"
                        >
                          {index + 1}
                        </td>
                        <td
                          rowSpan={span}
                          className="py-4 px-3 text-center text-[#4b4d52] font-normal border-r border-slate-200 whitespace-nowrap"
                        >
                          {m.term}기
                        </td>
                        <td
                          rowSpan={span}
                          className="py-4 px-3 text-center font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap"
                        >
                          {m.name}
                        </td>
                        {trackCell(m.track)}
                        {weekCells(m.sessionWeeks)}

                        <td className="py-4 px-2 text-center font-mono font-semibold text-amber-600 border-r border-slate-200">
                          {late}
                        </td>
                        <td className="py-4 px-2 text-center font-mono font-semibold text-amber-600 border-r border-slate-200">
                          {early}
                        </td>
                        <td className="py-4 px-2 text-center font-mono font-semibold text-rose-600 border-r border-slate-200">
                          {absent}
                        </td>
                        <td className="py-4 px-2 text-center font-mono font-semibold text-[#4b4d52] bg-slate-50/50 border-r border-slate-200">
                          {attendance}
                        </td>
                        <td
                          rowSpan={span}
                          className="py-4 px-2 text-center font-mono text-[#4b4d52] border-r border-slate-200"
                        >
                          {study}
                        </td>
                        <td
                          rowSpan={span}
                          className="py-4 px-2 text-center font-mono text-[#4b4d52] border-r border-slate-200"
                        >
                          {event}
                        </td>
                        <td
                          rowSpan={span}
                          className="py-4 px-2 text-center font-mono font-semibold text-blue-700 bg-blue-50/30"
                        >
                          {total}
                        </td>
                      </tr>
                      {m.parallelWeeks && m.parallelTrack && (
                        <tr className="hover:bg-slate-50/70 transition-colors text-sm [&>td]:border-b [&>td]:border-slate-200">
                          {trackCell(m.parallelTrack)}
                          {weekCells(m.parallelWeeks)}
                          {m.parallelScores?.map((score, i) => (
                            <td
                              key={PARALLEL_SCORE_CELLS[i].id}
                              className={`py-4 px-2 text-center font-mono font-semibold border-r border-slate-200 ${PARALLEL_SCORE_CELLS[i].className}`}
                            >
                              {score}
                            </td>
                          ))}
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
