/**
 * 스터디 점수 현황 표 3개(전체, 멘멘 전체, 일반 전체). 점수는 API(ATT-72)가 계산하고 여기서는 표시만 한다.
 * 열과 묶는 순서는 이슈 #174와 팀 Notion "스터디 관련 문의 (2가지)"를 따른다.
 */
import { downloadCsv } from '@/shared/lib/csv';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import { useEffect, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';

import { fetchSeasonScores } from '@/entities/attendance/api/seasonScoreApi';
import { fetchStudySheet } from '@/entities/attendance/api/studyAttendanceApi';
import type { StudyScoreGroupDto, StudyScoreRowDto } from '@/entities/attendance/model/dto';
import { fetchSeasonIdOfTerm } from '@/entities/cohort/api/seasonApi';
import { fetchGroups } from '@/entities/study-team/api/groupApi';
import type { StudyPeriod } from '@/entities/study-team/model/dto';
import { TRACKS } from '@/entities/track/model/track';
import { Tooltip } from '@/shared/ui/Tooltip';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { nameColumnWidth } from '@/shared/ui/table/nameColumn';
import type { ColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  buildStudyScoreCsv,
  generalTable,
  mentoringTable,
  overallTable,
  studyScoreTableCells,
  type MemberLine,
  type ScoreColumn,
  type StudyLine,
} from '../model/studyScoreTable';
import { STUDY_SCORE_VIEW_TITLES, type StudyScoreView } from '../model/studyScoreView';
import { ATTEND_STATUS_TEXT } from '@/entities/attendance/ui/attendStatusTextClass';
import { CountValue } from '@/entities/attendance/ui/CountValue';
import {
  BODY_CELL,
  COUNT_BG,
  ROW_CLASS,
  HEAD_CELL,
  NAME_CELL,
  NOTE_HEAD_CELL,
  NUMBER_CELL,
  STATUS_CELL,
  SUMMARY_HEAD_ROW,
  TOTAL_BG,
} from '@/shared/ui/table/tableStyles';
import { NoteHeading } from '@/entities/attendance/ui/NoteHeading';
import { ScoreValue } from '@/entities/attendance/ui/ScoreValue';
import { useFillColumnResize } from './useFillColumnResize';

interface StudyScoreSummaryProps {
  view: StudyScoreView;
  semester: string | undefined;
  period: StudyPeriod;
  cohort: number;
  /** 바뀌면 다시 읽는다(출결 저장 뒤 점수 반영). */
  refreshKey: unknown;
  headerAction: ReactNode;
}

// 줄·칸 모양과 열 너비 규칙은 ADV 총점수 집계 표와 같다.
const TD = `${NUMBER_CELL} whitespace-nowrap`;
/** 같은 묶음(부문·조·스터디명)을 합친 칸. */
const MERGED_TD = `${NAME_CELL} bg-white align-middle whitespace-nowrap`;

type ScoreHeading = Pick<ScoreColumn<never>, 'id' | 'label' | 'width' | 'note'>;

/** 머리 칸 목록에 맞춘 열 너비 조정. 표마다 한 번 부른다. */
function useScoreColumns(
  columns: readonly ScoreHeading[],
  table: string,
  lines: readonly MemberLine[],
): ColumnResize {
  const defaults = Object.fromEntries(
    columns.map(({ id, width }) => [
      id,
      id === 'name' ? nameColumnWidth(lines.map(({ row }) => row.name)).width : width,
    ]),
  );
  const { colWidths, widthOf, handleProps, tableStyleOf } = useFillColumnResize({
    layoutKey: columns.map((column) => column.id).join('|'),
    defaults,
    fillKey: 'total',
    // 반기 요약 표처럼 끌어 정한 너비를 브라우저 탭을 닫을 때까지 기억한다.
    storageKey: `boaz_table_columns:study-score-fill-${table}`,
  });
  const minWidth = columns.reduce((sum, column) => sum + colWidths[column.id], 0);
  return { widthOf, handleProps, tableStyle: tableStyleOf(minWidth) };
}

/** 끌어서 너비를 바꾸는 머리 칸. 열보다 긴 이름은 끝을 흐리게 지운다(마우스를 올리면 전체 이름). */
function ScoreHeaderRow({
  columns,
  resize,
}: {
  columns: readonly ScoreHeading[];
  resize: ColumnResize;
}) {
  return (
    <tr className={SUMMARY_HEAD_ROW}>
      {columns.map((column) => (
        <ResizableTh
          key={column.id}
          resize={resize}
          columnId={column.id}
          label={column.label}
          className={`${column.note ? NOTE_HEAD_CELL : HEAD_CELL} text-sm`}
        >
          {column.note && <NoteHeading label={column.label} lines={column.note} />}
        </ResizableTh>
      ))}
    </tr>
  );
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
const roleNameClass = ({ group }: StudyLine) =>
  `relative px-2 py-4 text-center text-sm whitespace-nowrap text-slate-900 ${
    group.isMentor ? 'bg-yellow-100' : ''
  } ${group.isLeader ? 'font-bold' : ''}`;

function ScoreTable<Line extends MemberLine>({
  table,
  lines,
  columns,
  keyOf,
  nameClassOf,
}: {
  /** 너비를 기억하는 이름. 표마다 다르게 준다. */
  table: string;
  lines: readonly Line[];
  columns: readonly ScoreColumn<Line>[];
  keyOf: (line: Line) => string | number;
  nameClassOf: (line: Line) => string;
}) {
  const resize = useScoreColumns(columns, table, lines);
  const cellOf = (column: ScoreColumn<Line>, line: Line, index: number) => {
    switch (column.kind) {
      case 'index':
        return (
          <td key={column.id} className={BODY_CELL}>
            {index + 1}
          </td>
        );
      case 'merged': {
        const span = spanAt(lines, index, column.mergeKeyOf);
        return (
          span > 0 && (
            <td key={column.id} rowSpan={span} className={MERGED_TD}>
              <FadeOverflowText text={column.valueOf(line)} />
            </td>
          )
        );
      }
      case 'name':
        return (
          <td key={column.id} className={nameClassOf(line)}>
            <FadeOverflowText text={column.valueOf(line) ?? ''} />
          </td>
        );
      case 'text':
        return (
          <td key={column.id} className={TD}>
            {column.valueOf(line)}
          </td>
        );
      case 'round': {
        const text = column.valueOf(line);
        return text === null ? (
          <td key={column.id} className={TD}>
            <ScoreValue score={null} />
          </td>
        ) : (
          <td key={column.id} className={`${STATUS_CELL} whitespace-nowrap`}>
            <span
              className={`text-sm ${ATTEND_STATUS_TEXT[text === '출석' ? 'present' : 'absent']}`}
            >
              {text}
            </span>
          </td>
        );
      }
      case 'count':
      case 'absence':
        return (
          <td
            key={column.id}
            className={column.kind === 'absence' ? `${TD} ${COUNT_BG.absence}` : TD}
          >
            <CountValue count={column.valueOf(line)} />
          </td>
        );
      case 'score':
      case 'total':
        return (
          <td key={column.id} className={column.kind === 'total' ? `${TD} ${TOTAL_BG}` : TD}>
            <ScoreValue score={column.valueOf(line)} />
          </td>
        );
    }
  };
  return (
    <table className="w-full table-fixed text-sm border-collapse" style={resize.tableStyle}>
      <thead className="bg-slate-100 select-none">
        <ScoreHeaderRow columns={columns} resize={resize} />
      </thead>
      <tbody className="divide-y divide-slate-200 font-mono">
        {lines.map((line, index) => (
          <tr key={keyOf(line)} className={ROW_CLASS}>
            {columns.map((column) => cellOf(column, line, index))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface StudyScores {
  rows: StudyScoreRowDto[];
  /** 서버가 준 스터디 목록 순서. 표와 CSV의 스터디 순서다. */
  groupIds: string[];
}

const studyLineKey = ({ row, group }: StudyLine) => `${group.groupId}-${row.userId}`;

async function loadScores(
  cohort: number,
  period: StudyPeriod,
  view: StudyScoreView,
): Promise<StudyScores> {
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
  const rows = scores.rows.map<StudyScoreRowDto>((row) => {
    const study = row.scores.find((score) => score.kind === 'STUDY');
    const studyGroups = row.study_groups.map<StudyScoreGroupDto>((score) => {
      const group = activeGroups.find((item) => Number(item.group_id) === score.group_id);
      const isLeader = group?.leader?.enrollment_id === row.enrollment_id;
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
        failPenalty: score.fail_penalty,
        chinbaPresentCount: score.chinba_present_count,
        chinbaPoints: score.chinba_points,
        isLeader,
        // 팀장 가점은 스터디마다 준다(회원 합계 study_leader_bonus가 아님).
        leaderBonus: score.leader_points,
        rounds,
        totalScore: score.subtotal,
      };
    });
    return {
      userId: row.member_id,
      name: displayNameOf(row.name, row.name_suffix),
      term: row.term,
      track: row.track,
      studyStatus: row.study_status,
      studyGroups,
      studyKindSubtotals: {
        MENMEN:
          row.study_kind_subtotals.find((item) => item.study_kind === 'MENMEN')?.subtotal ?? 0,
        GENERAL:
          row.study_kind_subtotals.find((item) => item.study_kind === 'GENERAL')?.subtotal ?? 0,
      },
      totalScore: study?.subtotal ?? 0,
      noneCompletedPenalty:
        study?.details.find((detail) => detail.rule_key === 'STUDY_NONE_COMPLETED')?.subtotal ?? 0,
    };
  });
  return { rows, groupIds: activeGroups.map((group) => String(group.group_id)) };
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
  const [visited, setVisited] = useState<ReadonlyMap<string, StudyScores>>(new Map());
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const data = visited.get(key);
  const error = failure?.key === key ? failure.message : null;

  useEffect(() => {
    let isCancelled = false;
    loadScores(cohort, period, view)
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

  const groupIds = data?.groupIds ?? [];
  const rows = (data?.rows ?? []).filter(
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
            <Tooltip label="CSV 다운로드">
              <button
                type="button"
                aria-label="CSV 다운로드"
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                onClick={() =>
                  downloadCsv(
                    buildStudyScoreCsv(studyScoreTableCells(view, rows, groupIds, period, cohort)),
                    `BOAZ_${semester ?? cohort}_${period}_${title}.csv`,
                  )
                }
              >
                <Download size={15} aria-hidden="true" />
              </button>
            </Tooltip>
          )}
        </div>
        {headerAction}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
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
                <ScoreTable
                  key="mentoring"
                  table="mentoring"
                  {...mentoringTable(rows, groupIds, cohort)}
                  keyOf={studyLineKey}
                  nameClassOf={roleNameClass}
                />
              ) : view === 'GENERAL' ? (
                <ScoreTable
                  key="general"
                  table="general"
                  {...generalTable(rows, groupIds)}
                  keyOf={studyLineKey}
                  nameClassOf={roleNameClass}
                />
              ) : (
                <ScoreTable
                  key="overall"
                  table="overall"
                  {...overallTable(rows, groupIds, period, cohort)}
                  keyOf={({ row }) => row.userId}
                  nameClassOf={() => `${NAME_CELL} whitespace-nowrap`}
                />
              )}
            </ScrollTableBox>
          </div>
        )}
      </div>
    </>
  );
}
