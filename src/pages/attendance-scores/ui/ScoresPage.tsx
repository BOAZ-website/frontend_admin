import { readStorage, writeStorage } from '@/shared/lib/storage';
import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';

import { fetchScoreSheet } from '@/entities/attendance/api/attendanceApi';
import type { ScoreSheetMemberDto, ScoreSheetResponse } from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { Tooltip } from '@/shared/ui/Tooltip';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';
import { cohortsOf } from '@/entities/cohort/model/lib';
import { fetchSemesterWeeks } from '@/entities/cohort/api/semesterApi';
import type { SemesterDto, SemesterWeekDto } from '@/entities/cohort/model/dto';
import { CohortSelect } from '@/entities/cohort/ui/CohortSelect';
import { useLoaded } from '@/shared/lib/useLoaded';
import { getTrackFilterLabel, trackLabelOf, type Track } from '@/entities/track/model/track';

/** CSV 저장을 아직 할 수 없는 이유. 저장 버튼에 마우스를 올리면 보인다. */
const CSV_BLOCKED_REASON = '활동 점수가 아직 연결되지 않아 저장할 수 없습니다';

const SCORE_PERIOD_ITEMS = [
  { id: 'MID', label: '방학' },
  { id: 'FINAL', label: '학기' },
] as const;

export type DisplayStatus = '출석' | '비대면' | '지각' | '조퇴' | '결석' | '인정결석' | '미정';

/**
 * 점수표 한 행. 주차·감점·점수는 모두 API(GET /api/v1/attendance/score-sheet)가 계산해 내려주고,
 * 화면은 출결 상태를 표시용 글자로 바꾸기만 한다.
 */
type MemberFullRecord = Omit<ScoreSheetMemberDto, 'statuses'> & { sessionWeeks: DisplayStatus[] };

function toDisplayStatus(status: AttendanceStatus | null): DisplayStatus {
  if (status === 'present') return '출석';
  if (status === 'remote') return '비대면';
  if (status === 'late' || status === 'unexcusedLate') return '지각';
  if (status === 'earlyLeave') return '조퇴';
  if (status === 'excusedAbsent') return '인정결석';
  if (status === 'absent' || status === 'unexcusedAbsent') return '결석';
  return '미정';
}

type SheetGroup = ScoreSheetResponse['group'];

const fetchSheet = (key: string): Promise<ScoreSheetResponse> => {
  const group: SheetGroup = key.startsWith('BASE:') ? 'BASE' : 'ADV';
  return fetchScoreSheet({ group, semester: key.slice(group.length + 1) });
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
  const savedTab = readStorage('boaz_att_scores_tab', 'session');
  const [period, setPeriod] = useState<'MID' | 'FINAL'>(() =>
    savedTab?.endsWith('_FINAL') ? 'FINAL' : 'MID',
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
  const termsList = (activeSemester?.memberTerms ?? []).map(String);

  const advTerm = String(activeSemester?.advTerm ?? '');
  const termFilter =
    chosenTerm === 'ALL' || termsList.includes(chosenTerm)
      ? chosenTerm
      : (termsList.find((term) => (term === advTerm) === Boolean(savedTab?.startsWith('ADV'))) ??
        termsList[0] ??
        '');
  const group: SheetGroup = termFilter && termFilter === advTerm ? 'ADV' : 'BASE';
  const showAllTerms = termFilter === 'ALL';
  const showBase = showAllTerms ? termsList.some((term) => term !== advTerm) : group === 'BASE';
  const showAdv = showAllTerms ? termsList.includes(advTerm) : group === 'ADV';
  const base = useLoaded(
    showBase && activeSemester ? `BASE:${activeSemester.semester}` : null,
    fetchSheet,
    true,
  );
  const adv = useLoaded(
    showAdv && activeSemester ? `ADV:${activeSemester.semester}` : null,
    fetchSheet,
    true,
  );
  const allTermsSheet = useMemo(
    () => mergeScoreSheets(base.data, adv.data, activeSemester),
    [base.data, adv.data, activeSemester],
  );

  const selectedSheet = showAllTerms ? allTermsSheet : group === 'BASE' ? base.data : adv.data;
  const { data: scheduledWeeks } = useLoaded(
    period === 'FINAL' ? (activeSemester?.semester ?? null) : null,
    fetchSemesterWeeks,
    true,
  );
  const handleDownloadCsv = () => {
    if (!selectedSheet) return;
    const weekEntries = scoreWeekEntries(selectedSheet, period, scheduledWeeks);
    const columns = [
      '기수',
      '부문',
      '이름',
      ...weekEntries.map(({ week }) => week.label),
      '지각',
      '조퇴',
      '결석',
      '출석점수',
      '스터디 점수',
      '총 점수',
    ];
    const rows = scoreRecords(selectedSheet, weekEntries, searchQuery, termFilter, trackFilter).map(
      (m) => [
        `${m.term}기`,
        trackLabelOf(m.track, m.term) ?? '',
        m.name,
        ...m.sessionWeeks,
        ...displayScores(m, selectedSheet.group, period),
      ],
    );
    const csvCell = (value: string | number) => {
      if (typeof value === 'number') return String(value);
      return `"${value.replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`;
    };
    const csv = '\uFEFF' + [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `BOAZ_${activeSemester?.semester ?? ''}_${showAllTerms ? 'ALL' : group}_${period}_점수집계표_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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
              writeStorage('boaz_att_scores_tab', `${group}_${nextPeriod}`, 'session');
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
          ariaLabel="기수 필터"
          title="전체 기수"
          value={termFilter}
          options={[
            { value: 'ALL', label: '전체 기수' },
            ...termsList.map((term) => ({ value: term, label: `${term}기` })),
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
        result={
          showAllTerms
            ? {
                data: allTermsSheet,
                error: base.error ?? adv.error,
                isLoading: base.isLoading || adv.isLoading,
              }
            : group === 'BASE'
              ? base
              : adv
        }
        searchQuery={searchQuery}
        termFilter={termFilter}
        trackFilter={trackFilter}
        scheduledWeeks={scheduledWeeks}
      />
    </div>
  );
}

function mergeScoreSheets(
  base: ScoreSheetResponse | null,
  adv: ScoreSheetResponse | null,
  semester: SemesterDto | undefined,
): ScoreSheetResponse | null {
  if ((!base && !adv) || !semester) return null;
  const weeksByNumber = new Map(
    [...(base?.weeks ?? []), ...(adv?.weeks ?? [])].map((week) => [week.weekNum, week]),
  );
  const weeks = [...weeksByNumber.values()].sort((a, b) => a.weekNum - b.weekNum);
  const members = [base, adv].flatMap((sheet) => {
    if (!sheet) return [];
    const isBase = sheet.group === 'BASE';
    const weekIndexes = new Map(sheet.weeks.map((week, index) => [week.weekNum, index]));
    return sheet.members
      .filter(
        (row) =>
          semester.memberTerms.includes(row.term) && (row.term === semester.advTerm) !== isBase,
      )
      .map((row) => ({
        ...row,
        statuses: weeks.map((week) => row.statuses[weekIndexes.get(week.weekNum) ?? -1] ?? null),
        advStudyScore: isBase ? row.baseStudyScore : row.advStudyScore,
        advMidScore: isBase ? row.baseMidScore : row.advMidScore,
        advFinalScore: isBase ? row.baseFinalScore : row.advFinalScore,
        isTop5: !isBase && row.isTop5,
      }));
  });
  members.sort((a, b) => a.term - b.term || a.name.localeCompare(b.name, 'ko'));
  return { semester, group: 'ADV', weeks, members };
}

function scoreWeekEntries(
  sheet: ScoreSheetResponse | null,
  period: 'MID' | 'FINAL',
  scheduledWeeks: readonly SemesterWeekDto[] | null,
) {
  const weeks = sheet?.weeks ?? [];
  return (scheduledWeeks ?? weeks)
    .filter((week) => week.period === (period === 'MID' ? '방학' : '학기'))
    .map((week) => ({ week, index: weeks.findIndex((entry) => entry.weekNum === week.weekNum) }));
}

function displayScores(row: MemberFullRecord, group: SheetGroup, period: 'MID' | 'FINAL') {
  if (period === 'FINAL') {
    const attendance = row.termAttendance;
    return [
      attendance?.lateDeduction ?? '-',
      attendance?.earlyLeaveDeduction ?? '-',
      attendance?.absentDeduction ?? '-',
      row.termSessionScore,
      row.termStudyScore,
      group === 'BASE' ? row.baseFinalScore : row.advFinalScore,
    ];
  }
  return [
    row.lateDeduction,
    row.earlyLeaveDeduction,
    row.absentDeduction,
    row.attendanceScore,
    group === 'BASE' ? row.baseStudyScore : row.advStudyScore,
    group === 'BASE' ? row.baseMidScore : row.advMidScore,
  ];
}

function scoreRecords(
  sheet: ScoreSheetResponse | null,
  weekEntries: ReturnType<typeof scoreWeekEntries>,
  searchQuery: string,
  termFilter: string,
  trackFilter: 'ALL' | Track,
): MemberFullRecord[] {
  const query = searchQuery.trim();
  return (sheet?.members ?? [])
    .filter(
      (row) =>
        row.name.includes(query) &&
        (!termFilter || termFilter === 'ALL' || String(row.term) === termFilter) &&
        (trackFilter === 'ALL' || row.track === trackFilter),
    )
    .map(({ statuses, ...row }) => ({
      ...row,
      sessionWeeks: weekEntries.map(({ index }) => toDisplayStatus(statuses[index] ?? null)),
    }));
}

function ScoreTable({
  period,
  result,
  searchQuery,
  termFilter,
  trackFilter,
  scheduledWeeks,
}: {
  period: 'MID' | 'FINAL';
  result: Pick<ReturnType<typeof useLoaded<ScoreSheetResponse>>, 'data' | 'error' | 'isLoading'>;
  searchQuery: string;
  termFilter: string;
  trackFilter: 'ALL' | Track;
  scheduledWeeks: readonly SemesterWeekDto[] | null;
}) {
  const { data: sheet, error: sheetError, isLoading: isLoadingSheet } = result;
  const weekEntries = useMemo(
    () => scoreWeekEntries(sheet, period, scheduledWeeks),
    [sheet, period, scheduledWeeks],
  );
  const weeks = weekEntries.map(({ week }) => week);
  // 표마다 열 너비를 따로 기억한다. 머리가 두 줄인 표(중간 집계)는 아래 줄 칸이 열이고 너비는 colgroup에 준다.
  const weekColumnIds = weeks.map((w) => `week-${w.weekNum}`);
  const columnIds = [
    '기수',
    '부문',
    '이름',
    ...weekColumnIds,
    '지각',
    '조퇴',
    '결석',
    '출석점수',
    '스터디 점수',
    '중간점수',
  ];
  const resize = useColumnResize({
    columnIds: columnIds,
    storageKey:
      period === 'MID' ? 'boaz_table_columns:scores-base-mid' : 'boaz_table_columns:scores-term',
  });
  const filteredRecords = useMemo(
    () => scoreRecords(sheet, weekEntries, searchQuery, termFilter, trackFilter),
    [sheet, weekEntries, searchQuery, termFilter, trackFilter],
  );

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
          {(sheetError || (!sheet && isLoadingSheet)) && (
            <div role="status" className="px-5 py-3 text-sm text-slate-500">
              {sheetError
                ? `점수표를 불러오지 못했습니다. (${sheetError.message})`
                : '점수표를 불러오는 중입니다.'}
            </div>
          )}
          {sheet && (
            <table
              className="w-full border-collapse text-sm whitespace-nowrap min-w-[1085px]"
              style={resize.tableStyle}
            >
              <colgroup>
                {columnIds.map((id) => (
                  <col key={id} style={{ width: resize.widthOf(id) }} />
                ))}
              </colgroup>
              <thead>
                {/* 1행: 대분류 및 상단 컬럼명 */}
                <tr className="bg-slate-100 border-b border-slate-200 text-[#4b4d52] text-sm">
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
                    columnId="부문"
                    label="부문"
                    rowSpan={2}
                    className="min-w-[105px] py-2 px-3 text-center font-semibold border-r border-slate-200 align-middle bg-slate-100 whitespace-nowrap"
                  >
                    부문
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
                  <th className="min-w-[84px] py-2 px-2 text-center font-semibold text-[#4b4d52] border-r border-slate-200 bg-slate-100">
                    출석점수
                  </th>

                  <th className="min-w-[80px] py-2 px-2 text-center font-semibold border-r border-slate-200 bg-slate-100">
                    스터디 점수
                  </th>
                  <ResizableTh
                    resize={resize}
                    columnId="중간점수"
                    label="총 점수"
                    rowSpan={2}
                    className="min-w-[88px] py-2 px-2 text-center font-semibold bg-slate-100 text-[#4b4d52] align-middle"
                  >
                    총 점수
                  </ResizableTh>
                </tr>

                {/* 2행: 주차(API가 내려준 주차) 및 각 컬럼 감점/안내 */}
                <tr className="bg-slate-100 border-b border-slate-200 text-sm">
                  {weeks.map((w) => (
                    <ResizableTh
                      resize={resize}
                      columnId={`week-${w.weekNum}`}
                      label={w.label}
                      key={w.weekNum}
                      className="min-w-[70px] py-2 px-1 text-center border-r border-slate-200 bg-slate-100 font-semibold text-[#4b4d52] text-sm"
                    >
                      {w.label}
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
                    columnId="출석점수"
                    label="출석점수"
                    className="py-2 px-1 text-center border-r border-slate-200 text-xs text-[#73757b] font-normal bg-slate-100"
                  >
                    지각+조퇴+결석
                  </ResizableTh>

                  <ResizableTh
                    resize={resize}
                    columnId="스터디 점수"
                    label="스터디 점수"
                    className="py-2 px-1 text-center border-r border-slate-200 text-xs text-[#73757b] font-normal"
                  >
                    결석 횟수 기준
                  </ResizableTh>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((m) => {
                  const [late, early, absent, attendance, study, total] = displayScores(
                    m,
                    sheet.group,
                    period,
                  );
                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-slate-50/70 transition-colors border-b border-slate-200 text-sm"
                    >
                      <td className="py-4 px-3 text-center text-[#4b4d52] font-normal border-r border-slate-200 whitespace-nowrap">
                        {m.term}기
                      </td>
                      <td className="py-4 px-3 text-center text-[#4b4d52] font-normal border-r border-slate-200 whitespace-nowrap">
                        {trackLabelOf(m.track, m.term)}
                      </td>
                      <td className="py-4 px-3 text-center font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                        {m.name}
                      </td>

                      {m.sessionWeeks.map((st, i) => (
                        <td
                          key={i}
                          className="py-4 px-2 text-center border-r border-slate-200 font-sans"
                        >
                          {renderStatus(st)}
                        </td>
                      ))}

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

                      <td className="py-4 px-2 text-center font-mono text-[#4b4d52] border-r border-slate-200">
                        {study}
                      </td>

                      <td className="py-4 px-2 text-center font-mono font-semibold text-blue-700 bg-blue-50/30">
                        {total}
                      </td>
                    </tr>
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
