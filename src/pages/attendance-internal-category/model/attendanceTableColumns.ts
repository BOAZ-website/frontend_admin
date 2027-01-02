/**
 * 출결 관리 표 3개(전체 주차, 주차 하나, 스터디 팀)의 열 구성.
 * 머리글, 기본 너비, 표 최소 너비, 본문 칸 순서와 CSV 열이 모두 이 목록에서 나온다.
 */
import type { regularRuleNotes } from '@/entities/score-rule/model/attendanceScore';
import { INDEX_WIDTH, TERM_WIDTH, TRACK_WIDTH, WEEK_WIDTH } from '@/shared/ui/table/columnWidths';
import { NAME_WIDTH } from '@/shared/ui/table/nameColumn';

import { studyRoundColKey } from './studyRoundColumns';
import { STUDY_TEAM_SCORE_NOTE } from './studyScoreTable';
import {
  COUNT_WIDTH,
  defaultStatusColWidth,
  minStatusColWidth,
  SCORE_WIDTH,
  STUDY_ROUND_BUTTONS_WIDTH,
  STUDY_SCORE_COL_WIDTHS,
} from './tableColumnWidths';

interface TableColumnBase {
  /** 열 너비를 기억하는 id. 바꾸면 저장된 너비를 잃는다. */
  id: string;
  label: string;
  /** 기본 너비(px). */
  width: number;
  /** 버튼이 든 열이 지키는 최소 너비(px). */
  minWidth?: number;
  /** 머리글 아래 칸에 적는 안내. 화면에만 보이고 CSV에는 넣지 않는다. */
  note?: readonly string[];
  /** 주차 열은 아니지만 머리글에 이 주차의 날짜를 붙이는 열(주차 하나 표의 출결 열). */
  headingWeekNum?: number;
}

/** 주차·회차 열. 머리글에 날짜가 붙는다. */
export interface WeekTableColumn extends TableColumnBase {
  kind: 'week';
  weekNum: number;
}

/** 주차 열이 아닌 열. `kind`는 본문 칸과 CSV 값을 찾는 열 종류다. */
export interface FixedTableColumn<Kind extends string> extends TableColumnBase {
  kind: Kind;
}

export type TableColumn<Kind extends string> = FixedTableColumn<Kind> | WeekTableColumn;

export const isWeekColumn = (column: { kind: string }): column is WeekTableColumn =>
  column.kind === 'week';

interface WeekItem {
  weekNum: number;
  label: string;
}

/** BASE·ADV의 점수 열 이름(표 머리글, CSV). 병행 점수가 빠진 값이라 스터디의 '총점'과 뜻이 다르다. */
const SESSION_SCORE_LABEL = '세션 출석 점수';
/** 지각과 조퇴 배점이 달라 '지각 -1, 조퇴 -2'처럼 둘 다 적을 때 지각조퇴 열의 기본 너비. */
const LATE_SPLIT_WIDTH = 88;

export type MatrixColumnKind =
  | 'index'
  | 'term'
  | 'track'
  | 'name'
  | 'absence'
  | 'unexcusedAbsence'
  | 'late'
  | 'remote'
  | 'concurrent'
  | 'total';

/** BASE·ADV 전체 주차 표. */
export function matrixColumns({
  weeks,
  isAdv,
  isSummary,
  ruleNotes,
  nameWidth = NAME_WIDTH,
}: {
  weeks: readonly WeekItem[];
  isAdv: boolean;
  /** 총점수 집계: 머리글에 배점 안내가 붙고 병행 여부와 점수 열이 보인다. ADV 팀 하나는 횟수 열까지만 보인다. */
  isSummary: boolean;
  /** 적용 중인 점수 규칙의 배점 안내. 못 읽었으면 null이고 `-`로 적는다. */
  ruleNotes: ReturnType<typeof regularRuleNotes> | null;
  nameWidth?: number;
}): TableColumn<MatrixColumnKind>[] {
  const noteOf = (...lines: string[]) => (isSummary ? lines : undefined);
  const hasSplitLateNote = ruleNotes !== null && ruleNotes.lateOrEarlyLeave !== ruleNotes.late;
  return [
    { kind: 'index', id: 'matrix_index', label: '#', width: INDEX_WIDTH },
    { kind: 'term', id: 'matrix_term', label: '기수', width: TERM_WIDTH },
    { kind: 'track', id: 'matrix_track', label: '부문', width: TRACK_WIDTH },
    { kind: 'name', id: 'matrix_name', label: '이름', width: nameWidth },
    ...weeks.map(({ weekNum, label }) => ({
      kind: 'week' as const,
      id: `matrix_w_${weekNum}`,
      label,
      width: WEEK_WIDTH,
      weekNum,
    })),
    {
      kind: 'absence',
      id: 'matrix_absence',
      label: '결석',
      width: 55,
      note: noteOf(ruleNotes?.absent ?? '-'),
    },
    {
      kind: 'unexcusedAbsence',
      id: 'matrix_unexcusedAbsence',
      label: '무단결석',
      width: 68,
      note: noteOf(ruleNotes?.unexcusedAbsent ?? '-'),
    },
    {
      kind: 'late',
      id: 'matrix_late',
      label: '지각조퇴',
      width: hasSplitLateNote ? LATE_SPLIT_WIDTH : 68,
      note: noteOf(ruleNotes?.lateOrEarlyLeave ?? '-', ruleNotes?.lateBundle ?? ''),
    },
    ...(isAdv
      ? [{ kind: 'remote' as const, id: 'matrix_remote', label: '비대면 횟수', width: COUNT_WIDTH }]
      : []),
    ...(isSummary
      ? [
          { kind: 'concurrent' as const, id: 'matrix_concurrent', label: '병행 여부', width: 82 },
          {
            kind: 'total' as const,
            id: 'matrix_total',
            label: SESSION_SCORE_LABEL,
            width: SCORE_WIDTH,
            note: ['병행 점수 미포함'],
          },
        ]
      : []),
  ];
}

export type WeekRosterColumnKind = 'index' | 'name' | 'term' | 'track' | 'status' | 'reason';

/** BASE·ADV 팀 표와 ADV 부문별 출석 현황 표(주차 하나). */
export function weekRosterColumns({
  isAdv,
  isAdvTrackView = false,
  statusButtonCount,
  week,
}: {
  isAdv: boolean;
  /** ADV 부문별 출석 현황 표인지. 정정 사유 열이 없다. */
  isAdvTrackView?: boolean;
  /** 출결 칸에 놓이는 상태 버튼 수. 글자만 보이면 0이다. */
  statusButtonCount: number;
  /** 고른 주차. 있으면 출결 열의 머리글이 주차 이름과 진행일이 된다. */
  week?: WeekItem;
}): FixedTableColumn<WeekRosterColumnKind>[] {
  return [
    { kind: 'index', id: 'index', label: '#', width: INDEX_WIDTH },
    { kind: 'name', id: 'name', label: '이름', width: 100 },
    { kind: 'term', id: 'term', label: '기수', width: 70 },
    ...(isAdv ? [{ kind: 'track' as const, id: 'track', label: '부문', width: 80 }] : []),
    {
      kind: 'status',
      id: 'status',
      label: week?.label ?? '출결',
      headingWeekNum: week?.weekNum,
      width: defaultStatusColWidth(isAdv, statusButtonCount),
      minWidth: minStatusColWidth(statusButtonCount),
    },
    ...(isAdvTrackView
      ? []
      : [{ kind: 'reason' as const, id: 'reason', label: '정정 사유', width: 160 }]),
  ];
}

export type StudyTeamColumnKind =
  'index' | 'term' | 'name' | 'type' | 'reason' | 'attended' | 'leader' | 'total';

/** 스터디 팀 표(전체 회차, 개별 회차). */
export function studyTeamColumns({
  rounds,
  isMentoring,
  isSingleRound,
  isEditing,
  nameWidth = NAME_WIDTH,
}: {
  rounds: readonly WeekItem[];
  isMentoring: boolean;
  isSingleRound: boolean;
  isEditing: boolean;
  nameWidth?: number;
}): TableColumn<StudyTeamColumnKind>[] {
  return [
    { kind: 'index', id: 'study_team_index', label: '#', width: INDEX_WIDTH },
    { kind: 'term', id: 'study_team_term', label: '기수', width: TERM_WIDTH },
    { kind: 'name', id: 'study_team_name', label: '이름', width: nameWidth },
    ...(isMentoring
      ? [{ kind: 'type' as const, id: 'study_team_type', label: '유형', width: 56 }]
      : []),
    ...rounds.map(({ weekNum, label }) => ({
      kind: 'week' as const,
      id: studyRoundColKey(weekNum, isSingleRound),
      label,
      width: isSingleRound ? STUDY_ROUND_BUTTONS_WIDTH : WEEK_WIDTH,
      // 수정 버튼이 든 회차 열은 버튼 묶음보다 좁아지지 않는다.
      minWidth: isSingleRound && isEditing ? STUDY_ROUND_BUTTONS_WIDTH : undefined,
      weekNum,
    })),
    ...(isSingleRound
      ? [{ kind: 'reason' as const, id: 'study_team_memo', label: '사유', width: 120 }]
      : [
          {
            kind: 'attended' as const,
            id: 'study_team_attended',
            label: '참여 횟수',
            width: COUNT_WIDTH,
          },
          {
            kind: 'leader' as const,
            id: 'study_team_leader',
            label: '스터디장',
            width: COUNT_WIDTH,
          },
          {
            kind: 'total' as const,
            id: 'study_team_score',
            label: '점수',
            width: STUDY_SCORE_COL_WIDTHS.studyTotal,
            note: STUDY_TEAM_SCORE_NOTE[isMentoring ? 'MENTORING' : 'GENERAL'],
          },
        ]),
  ];
}
