/**
 * 스터디 점수 현황 표 3개(전체, 멘멘 전체, 일반 전체). 점수는 API(ATT-72)가 계산하고 여기서는 표시만 한다.
 * 열과 묶는 순서는 이슈 #174와 팀 Notion "스터디 관련 문의 (2가지)"를 따른다.
 */
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';

import { fetchSeasonScores } from '@/entities/attendance/api/seasonScoreApi';
import { fetchStudySheet } from '@/entities/attendance/api/studyAttendanceApi';
import type { StudyScoreGroupDto, StudyScoreRowDto } from '@/entities/attendance/model/dto';
import type { AttendanceStatus } from '@/entities/attendance/model/types';
import { fetchSeasonIdOfTerm } from '@/entities/cohort/api/seasonApi';
import { fetchGroups } from '@/entities/study-team/api/groupApi';
import type { StudyPeriod } from '@/entities/study-team/model/dto';
import { getTrackLabel, TRACKS } from '@/entities/track/model/track';
import { Tooltip } from '@/shared/ui/Tooltip';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import type { ColumnResize } from '@/shared/ui/table/useColumnResize';

import { STUDY_SCORE_VIEW_TITLES, type StudyScoreView } from '../model/studyScoreView';

interface StudyScoreSummaryProps {
  view: StudyScoreView;
  semester: string | undefined;
  period: StudyPeriod;
  cohort: number;
  /** 바뀌면 다시 읽는다(출결 저장 뒤 점수 반영). */
  refreshKey: unknown;
  headerAction: ReactNode;
}

// 칸 크기·선·바탕은 스터디 팀 출결 표, 글자 색·굵기는 운영지원팀 점수 엑셀(멘멘·일반 스터디 탭, 스터디 집계)을 따른다.
const TH =
  'px-2 py-4 text-center text-sm font-semibold text-[#4b4d52] bg-slate-100 whitespace-nowrap min-w-[72px]';
const TD = 'px-2 py-4 leading-5 text-center text-sm text-[#4b4d52] whitespace-nowrap';
/** 총 점수 열: 엑셀처럼 머리글과 값을 파랑 굵게. */
const TOTAL_TH = TH.replace('text-[#4b4d52]', 'text-blue-600');
/** 같은 묶음(부문·조·스터디명·기수)을 합친 칸. */
const MERGED_TD = `${TD} bg-white align-middle font-bold text-slate-900`;
const ROW = 'hover:bg-slate-50/70 transition-colors divide-x divide-slate-200';
const EMPTY = <span className="text-slate-200">-</span>;

interface ScoreColumn {
  id: string;
  label: string;
  isTotal?: boolean;
}

/** 글자 칸 폭: 너비를 바꾸기 전에는 기본 폭(112px)에서 끊고, 바꾼 뒤에는 열 폭을 따른다. */
const fitClass = (resize: ColumnResize, id: string) =>
  resize.widthOf(id) === undefined ? 'mx-auto max-w-28' : '';

/** 한 줄 글자 칸 내용. 넘치면 끝을 흐리게 지운다(마우스를 올리면 전체). */
const FitText = ({ text, resize, id }: { text: string; resize: ColumnResize; id: string }) => (
  <FadeOverflowText text={text} className={fitClass(resize, id)} />
);

/** 머리 칸 목록에 맞춘 열 너비 조정. 표마다 한 번 부른다. */
const useScoreColumns = (columns: readonly ScoreColumn[], table: string) =>
  useColumnResize({
    columnIds: columns.map((column) => column.id),
    // 반기 요약 표처럼 끌어 정한 너비를 브라우저 탭을 닫을 때까지 기억한다.
    storageKey: `boaz_table_columns:study-score-${table}`,
  });

/**
 * 끌어서 너비를 바꾸는 머리 칸. 이름은 한 줄로 두고, 너비를 바꾸기 전에는 기본 폭(112px)을 넘는 끝을 흐리게 지운다.
 * 너비를 바꾼 뒤에는 그 폭에 맞춰 흐린다(마우스를 올리면 전체 이름).
 */
function ScoreHeaderRow({
  columns,
  resize,
}: {
  columns: readonly ScoreColumn[];
  resize: ColumnResize;
}) {
  return (
    <tr className="border-b border-slate-200 divide-x divide-slate-200">
      {columns.map((column) => (
        <ResizableTh
          key={column.id}
          resize={resize}
          columnId={column.id}
          label={column.label}
          className={column.isTotal ? TOTAL_TH : TH}
        >
          <FadeOverflowText text={column.label} className={fitClass(resize, column.id)} />
        </ResizableTh>
      ))}
    </tr>
  );
}

const formatScore = (value: number | null) =>
  value === null ? EMPTY : String(Math.round(value * 100) / 100);

function RoundCell({ status }: { status: AttendanceStatus | null }) {
  if (status === null) return <td className={TD}>{EMPTY}</td>;
  const isAttended = !['absent', 'excusedAbsent', 'unexcusedAbsent', 'unmarked'].includes(status);
  return (
    <td className={`${TD} ${isAttended ? '' : 'text-rose-600'}`}>{isAttended ? '출석' : '결석'}</td>
  );
}

function TotalCell({ value }: { value: number }) {
  return <td className={`${TD} font-bold text-blue-600`}>{formatScore(value)}</td>;
}

/** 같은 값이 이어지는 줄을 합칠 때 칸 수. 앞 줄과 이어지면 0(칸을 그리지 않음). */
function spanAt<T>(items: readonly T[], index: number, keyOf: (item: T) => string): number {
  const key = keyOf(items[index]!);
  if (index > 0 && keyOf(items[index - 1]!) === key) return 0;
  let span = 1;
  while (index + span < items.length && keyOf(items[index + span]!) === key) span += 1;
  return span;
}

/** 역할 표시: 멘토는 노란 바탕, 팀장은 굵은 글자. */
function NameCell({
  name,
  group,
  resize,
}: {
  name: string;
  group: StudyScoreGroupDto;
  resize: ColumnResize;
}) {
  return (
    <td
      className={`${TD} text-slate-900 ${group.isMentor ? 'bg-yellow-100' : ''} ${
        group.isLeader ? 'font-bold' : ''
      }`}
    >
      <FitText text={name} resize={resize} id="name" />
    </td>
  );
}

/** 판정 점수를 "스터디 점수"(가점)와 "미이수 감점"으로 나눠 보인다. */
const splitPoints = (points: number | null) => ({
  study: points === null ? null : Math.max(points, 0),
  penalty: points === null ? null : Math.min(points, 0),
});

const linesOf = (rows: readonly StudyScoreRowDto[], kind: StudyScoreGroupDto['study_kind']) =>
  rows.flatMap((row) =>
    row.studyGroups.filter((group) => group.study_kind === kind).map((group) => ({ row, group })),
  );

function MentoringTable({ rows, cohort }: { rows: StudyScoreRowDto[]; cohort: number }) {
  const lines = linesOf(rows, 'MENMEN').sort(
    (a, b) =>
      TRACKS.indexOf(a.group.track) - TRACKS.indexOf(b.group.track) ||
      a.group.name.localeCompare(b.group.name, 'ko'),
  );
  const roundCount = Math.max(7, ...lines.map((line) => line.group.plannedSessions));
  const columns: ScoreColumn[] = [
    { id: 'track', label: '부문' },
    { id: 'team', label: '조' },
    { id: 'name', label: '이름' },
    ...Array.from({ length: roundCount }, (_, index) => ({
      id: `round-${index + 1}`,
      label: `${index + 1}회차`,
    })),
    { id: 'chinbaCount', label: '친바 참여 횟수' },
    { id: 'chinbaScore', label: '친바 참여 점수' },
    { id: 'menmenCount', label: '멘멘 참여 횟수' },
    { id: 'study', label: '스터디 점수' },
    { id: 'penalty', label: '미이수 감점' },
    { id: 'leader', label: '팀장 가점' },
    { id: 'total', label: '총 점수', isTotal: true },
  ];
  const resize = useScoreColumns(columns, 'mentoring');
  return (
    <table className="w-full text-sm border-collapse" style={resize.tableStyle}>
      <thead>
        <ScoreHeaderRow columns={columns} resize={resize} />
      </thead>
      <tbody className="divide-y divide-slate-200 font-mono">
        {lines.map(({ row, group }, index) => {
          const trackSpan = spanAt(lines, index, (line) => line.group.track);
          const teamSpan = spanAt(lines, index, (line) => line.group.groupId);
          const { study, penalty } = splitPoints(group.points);
          return (
            <tr key={`${group.groupId}-${row.userId}`} className={ROW}>
              {trackSpan > 0 && (
                <td rowSpan={trackSpan} className={MERGED_TD}>
                  <FitText text={getTrackLabel(group.track, cohort)} resize={resize} id="track" />
                </td>
              )}
              {teamSpan > 0 && (
                <td rowSpan={teamSpan} className={MERGED_TD}>
                  <FitText text={group.name} resize={resize} id="team" />
                </td>
              )}
              <NameCell name={row.name} group={group} resize={resize} />
              {Array.from({ length: roundCount }, (_, round) => (
                <RoundCell key={round} status={group.rounds[round] ?? null} />
              ))}
              <td className={TD}>{group.chinbaPresentCount ?? EMPTY}</td>
              <td className={TD}>{formatScore(group.chinbaPoints)}</td>
              <td className={TD}>{group.presentCount}</td>
              <td className={TD}>{formatScore(study)}</td>
              <td className={TD}>{formatScore(penalty)}</td>
              <td className={TD}>{formatScore(group.leaderBonus)}</td>
              <TotalCell value={group.totalScore} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function GeneralTable({ rows }: { rows: StudyScoreRowDto[] }) {
  const lines = linesOf(rows, 'GENERAL').sort((a, b) =>
    a.group.name.localeCompare(b.group.name, 'ko'),
  );
  const roundCount = Math.max(8, ...lines.map((line) => line.group.plannedSessions));
  const columns: ScoreColumn[] = [
    { id: 'study-name', label: '스터디명' },
    { id: 'name', label: '이름' },
    { id: 'term', label: '기수' },
    ...Array.from({ length: roundCount }, (_, index) => ({
      id: `round-${index + 1}`,
      label: `${index + 1}회차`,
    })),
    { id: 'heldRounds', label: '진행 회차' },
    { id: 'absences', label: '결석 횟수' },
    { id: 'study', label: '스터디 점수' },
    { id: 'penalty', label: '미이수 감점' },
    { id: 'leader', label: '팀장 가점' },
    { id: 'total', label: '총 점수', isTotal: true },
  ];
  const resize = useScoreColumns(columns, 'general');
  return (
    <table className="w-full text-sm border-collapse" style={resize.tableStyle}>
      <thead>
        <ScoreHeaderRow columns={columns} resize={resize} />
      </thead>
      <tbody className="divide-y divide-slate-200 font-mono">
        {lines.map(({ row, group }, index) => {
          const teamSpan = spanAt(lines, index, (line) => line.group.groupId);
          const { study, penalty } = splitPoints(group.points);
          return (
            <tr key={`${group.groupId}-${row.userId}`} className={ROW}>
              {teamSpan > 0 && (
                <td rowSpan={teamSpan} className={MERGED_TD}>
                  <FitText text={group.name} resize={resize} id="study-name" />
                </td>
              )}
              <NameCell name={row.name} group={group} resize={resize} />
              <td className={TD}>{row.term}기</td>
              {Array.from({ length: roundCount }, (_, round) => (
                <RoundCell key={round} status={group.rounds[round] ?? null} />
              ))}
              <td className={TD}>{group.confirmedRoundCount}</td>
              <td className={TD}>{group.absentCount}</td>
              <td className={TD}>{formatScore(study)}</td>
              <td className={TD}>{formatScore(penalty)}</td>
              <td className={TD}>{formatScore(group.leaderBonus)}</td>
              <TotalCell value={group.totalScore} />
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function OverallTable({
  rows,
  period,
  cohort,
}: {
  rows: StudyScoreRowDto[];
  period: StudyPeriod;
  cohort: number;
}) {
  const hasMentoring = period === '방학';
  // 열은 스터디(groupId)마다 하나. 이름은 부문 안에서만 겹치지 않으므로, 겹치면 머리글에 부문을 붙인다.
  const generalStudies = [
    ...new Map(linesOf(rows, 'GENERAL').map(({ group }) => [group.groupId, group])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const labelOf = (study: StudyScoreGroupDto) =>
    generalStudies.filter((other) => other.name === study.name).length > 1
      ? `${study.name} (${getTrackLabel(study.track, cohort)})`
      : study.name;
  const totalOf = (row: StudyScoreRowDto, pick: (group: StudyScoreGroupDto) => boolean) => {
    const groups = row.studyGroups.filter(pick);
    return groups.length === 0 ? EMPTY : formatScore(groups.reduce((s, g) => s + g.totalScore, 0));
  };
  const columns: ScoreColumn[] = [
    { id: 'term', label: '기수' },
    { id: 'name', label: '이름' },
    ...(hasMentoring ? [{ id: 'menmen', label: '멘멘 스터디' }] : []),
    ...generalStudies.map((study) => ({ id: `study-${study.groupId}`, label: labelOf(study) })),
    { id: 'studyCount', label: '참여 스터디 수' },
    { id: 'total', label: '최종 스터디 점수', isTotal: true },
  ];
  const resize = useScoreColumns(columns, 'overall');
  return (
    <table className="w-full text-sm border-collapse" style={resize.tableStyle}>
      <thead>
        <ScoreHeaderRow columns={columns} resize={resize} />
      </thead>
      <tbody className="divide-y divide-slate-200 font-mono">
        {rows.map((row) => (
          <tr key={row.userId} className={ROW}>
            <td className={TD}>{row.term}기</td>
            <td className={`${TD} text-slate-900`}>
              <FitText text={row.name} resize={resize} id="name" />
            </td>
            {hasMentoring && (
              <td className={TD}>{totalOf(row, (group) => group.study_kind === 'MENMEN')}</td>
            )}
            {generalStudies.map((study) => (
              <td key={study.groupId} className={TD}>
                {totalOf(row, (group) => group.groupId === study.groupId)}
              </td>
            ))}
            <td className={TD}>{row.studyGroups.length}</td>
            <TotalCell value={row.totalScore} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

async function loadRows(cohort: number, period: StudyPeriod, view: StudyScoreView) {
  const unit = period === '방학' ? 'VACATION' : 'SEMESTER';
  const seasonId = await fetchSeasonIdOfTerm(cohort);
  const [scores, groups] = await Promise.all([
    fetchSeasonScores(seasonId, unit),
    fetchGroups(seasonId, 'STUDY'),
  ]);
  const activeGroups = groups.filter((group) => group.period_type === unit);
  const sheets =
    view === 'ALL'
      ? new Map<number, Awaited<ReturnType<typeof fetchStudySheet>>>()
      : new Map(
          await Promise.all(
            activeGroups
              .filter((group) => group.study_kind === (view === 'MENTORING' ? 'MENMEN' : 'GENERAL'))
              .map(
                async (group) =>
                  [Number(group.group_id), await fetchStudySheet(Number(group.group_id))] as const,
              ),
          ),
        );
  return scores.rows.map<StudyScoreRowDto>((row) => {
    const study = row.scores.find((score) => score.kind === 'STUDY');
    const studyGroups = row.study_groups.map<StudyScoreGroupDto>((score) => {
      const group = activeGroups.find((item) => Number(item.group_id) === score.group_id);
      const isLeader = group?.leader?.enrollment_id === row.enrollment_id;
      const leaderBonus = isLeader
        ? (study?.details.find((detail) => detail.rule_key === 'STUDY_LEADER')?.points ?? 0)
        : 0;
      const rounds = Array.from({ length: score.planned_sessions }, (_, index) => {
        const cell = sheets
          .get(score.group_id)
          ?.rounds.find((round) => round.round_no === index + 1)
          ?.cells.find(
            (item) =>
              item.enrollment_id === row.enrollment_id && item.study_row === score.study_kind,
          );
        return cell?.effective_status === 'PRESENT'
          ? 'present'
          : cell?.effective_status === 'ABSENT_STUDY'
            ? 'absent'
            : null;
      });
      return {
        groupId: String(score.group_id),
        name: score.name,
        study_kind: score.study_kind,
        track: TRACKS.find((track) => track === group?.track) ?? row.track,
        plannedSessions: score.planned_sessions,
        confirmedRoundCount: score.confirmed_round_count,
        presentCount: score.present_count,
        absentCount: score.absent_count,
        attendanceRate: score.attendance_rate ?? 0,
        studyResult: score.study_result,
        points: score.points,
        chinbaPresentCount: score.chinba_present_count,
        chinbaPoints: score.chinba_points,
        isLeader,
        leaderBonus,
        rounds,
        totalScore: (score.points ?? 0) + (score.chinba_points ?? 0) + leaderBonus,
      };
    });
    return {
      userId: String(row.member_id),
      name: displayNameOf(row.name, row.name_suffix),
      term: row.term,
      track: row.track,
      studyStatus: row.study_status === 'NOT_ASSIGNED' ? 'NOT_ASSIGNED' : 'ASSIGNED',
      studyGroups,
      totalScore: study?.subtotal ?? 0,
      noneCompletedPenalty:
        study?.details.find((detail) => detail.rule_key === 'STUDY_NONE_COMPLETED')?.subtotal ?? 0,
    };
  });
}

function downloadScoreTable(table: HTMLTableElement, filename: string) {
  const rows = Array.from(table.rows, () => [] as string[]);
  // Export merged cells as repeated values so each CSV row can be read on its own.
  Array.from(table.rows).forEach((row, rowIndex) => {
    let column = 0;
    for (const cell of row.cells) {
      while (rows[rowIndex][column] !== undefined) column += 1;
      const value = cell.textContent?.trim() ?? '';
      for (let offset = 0; offset < cell.rowSpan; offset += 1) {
        rows[rowIndex + offset][column] = value;
      }
      column += 1;
    }
  });
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const safe =
            /^[=+@-]/.test(value) && !/^[+-]?\d+(?:\.\d+)?$/.test(value) && value !== '-'
              ? `'${value}`
              : value;
          return `"${safe.replace(/"/g, '""')}"`;
        })
        .join(','),
    )
    .join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function StudyScoreSummary({
  view,
  semester,
  period,
  cohort,
  refreshKey,
  headerAction,
}: StudyScoreSummaryProps) {
  const key = `${cohort}:${period}:${view}`;
  const [visited, setVisited] = useState<ReadonlyMap<string, StudyScoreRowDto[]>>(new Map());
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const data = visited.get(key);
  const error = failure?.key === key ? failure.message : null;

  useEffect(() => {
    let isCancelled = false;
    loadRows(cohort, period, view)
      .then((response) => {
        if (isCancelled) return;
        setVisited((previous) => new Map(previous).set(key, response));
        setFailure(null);
      })
      .catch((cause: unknown) => {
        if (isCancelled) return;
        setFailure({
          key,
          message: cause instanceof Error ? cause.message : '점수를 불러오지 못했습니다.',
        });
      });
    return () => {
      isCancelled = true;
    };
  }, [cohort, key, period, refreshKey, view]);

  const tableRef = useRef<HTMLDivElement>(null);
  const rows = (data ?? []).filter(
    (row) =>
      view === 'ALL' ||
      row.studyGroups.some(
        (group) => group.study_kind === (view === 'MENTORING' ? 'MENMEN' : 'GENERAL'),
      ),
  );
  const title = STUDY_SCORE_VIEW_TITLES[view];

  return (
    <>
      <div className="flex items-center justify-between gap-4 shrink-0 pb-3 border-b border-slate-100">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="min-w-0 text-xl sm:text-2xl font-bold text-slate-950 tracking-tight leading-snug">
            <FadeOverflowText text={title} />
          </h3>
          {rows.length > 0 && (
            <Tooltip label="CSV 추출">
              <button
                type="button"
                aria-label="CSV 추출"
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                onClick={() => {
                  const table = tableRef.current?.querySelector('table');
                  if (table)
                    downloadScoreTable(table, `BOAZ_${semester ?? cohort}_${period}_${title}.csv`);
                }}
              >
                <Download size={15} aria-hidden="true" />
              </button>
            </Tooltip>
          )}
        </div>
        {headerAction}
      </div>
      <div ref={tableRef} className="flex min-h-0 flex-1 flex-col">
        {data && error && (
          <p role="alert" className="mb-2 text-sm text-rose-700">
            {error}
          </p>
        )}
        {!data ? (
          <div
            role="status"
            className="min-h-0 flex-1 rounded-md border border-slate-200 px-5 py-3 text-sm text-slate-500"
          >
            {error ?? '불러오는 중입니다'}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <p className="text-sm text-slate-500">등록된 스터디가 없습니다</p>
          </div>
        ) : (
          <div className="min-h-0 overflow-hidden rounded-md border border-slate-200 bg-white shadow-2xs">
            <ScrollTableBox className="h-full">
              {view === 'MENTORING' ? (
                <MentoringTable rows={rows} cohort={cohort} />
              ) : view === 'GENERAL' ? (
                <GeneralTable rows={rows} />
              ) : (
                <OverallTable rows={rows} period={period} cohort={cohort} />
              )}
            </ScrollTableBox>
          </div>
        )}
      </div>
    </>
  );
}
