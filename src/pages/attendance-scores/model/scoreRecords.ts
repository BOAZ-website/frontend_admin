import type {
  AttendanceOverview,
  OverviewColumn,
  OverviewStatus,
} from '@/entities/attendance/model/attendanceOverviewDto';
import type {
  SeasonScoreKind,
  SeasonScoreRow,
  SeasonScores,
} from '@/entities/attendance/model/seasonScoreDto';
import { displayNameOf } from '@/entities/club-member/model/nameSuffix';
import type { Track } from '@/entities/track/model/track';

import { parallelDeductions, parallelPointsOf } from './parallelDeductions';
import type { ScoreValues, TrackScoreValues } from './scoreColumns';

export type DisplayStatus = '출석' | '비대면' | '지각' | '조퇴' | '결석' | '인정결석' | '미정';

/**
 * 점수표 한 행. 주차 칸은 출결 종합(ATT-79), 점수는 반기 점수 집계(ATT-72)가 계산해 내려주고,
 * 화면은 출결 상태를 표시용 글자로 바꾸기만 한다.
 */
export interface MemberFullRecord {
  /** 등록 id */
  id: number;
  term: number;
  name: string;
  track: string;
  parallelTrack: string | null;
  sessionWeeks: DisplayStatus[];
  /** 병행 부문의 주차 칸. 병행하지 않으면 null. */
  parallelWeeks: DisplayStatus[] | null;
  /** 회원 전체 점수. 세션 출석 점수 + 병행 점수 + 스터디 점수 + 행사 점수 = 총 점수. CSV는 이 값을 쓴다. */
  scores: ScoreValues;
  /** 본래 부문 줄의 점수. 병행 회원은 `scores`에서 병행 부문 몫(`parallelScores`)을 뺀 값이다. */
  trackScores: TrackScoreValues;
  /** 병행 부문 줄의 점수. 병행하지 않거나 점수가 없으면 null. */
  parallelScores: TrackScoreValues | null;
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

const EMPTY_SCORES: ScoreValues = {
  late: null,
  earlyLeave: null,
  absent: null,
  attendance: null,
  parallel: null,
  study: null,
  event: null,
  total: null,
};

/** 회원 한 명의 점수. 병행 점수는 세션 출석 점수에 넣지 않고 따로 두며 총 점수에만 더한다. 병행 점수가 없으면 0이다. */
function scoreValuesOf(row: SeasonScoreRow, parallelPoints: number): ScoreValues {
  const session = row.scores.find((score) => score.kind === 'SESSION')?.details ?? [];
  const deduction = (...ruleKeys: string[]) =>
    session
      .filter((detail) => ruleKeys.includes(detail.rule_key))
      .reduce((sum, detail) => sum + detail.subtotal, 0);
  const subtotalOf = (kind: SeasonScoreKind) =>
    row.scores.find((score) => score.kind === kind)?.subtotal ?? 0;
  return {
    late: deduction('LATE', 'UNEXCUSED_LATE', 'UNEXCUSED_LATE_BUNDLE'),
    earlyLeave: deduction('EARLY_LEAVE'),
    absent: deduction('EXCUSED_ABSENCE', 'APPROVED_ABSENCE', 'UNEXCUSED_ABSENCE'),
    attendance: subtotalOf('SESSION'),
    parallel: parallelPoints,
    // 스터디장, 친바 가점을 포함한 소계다.
    study: subtotalOf('STUDY'),
    event: subtotalOf('EVENT'),
    total: row.total_score + parallelPoints,
  };
}

const minus = (value: number | null, share: number): number | null =>
  value === null ? null : value - share;

/** 점수표의 줄. 검색어와 필터에 맞는 회원만 남긴다. 점수를 못 읽은 회원은 점수가 모두 null이다. */
export function scoreRecords(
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
    // 병행 부문이 비어 있어도 점수 응답에 병행 항목이 있으면 더한다.
    const parallelPoints = parallelPointsOf(seasonScoreOf.get(row.enrollment_id));
    const values = scoreRow ? scoreValuesOf(scoreRow, parallelPoints) : EMPTY_SCORES;
    const parallel =
      row.parallel_track && scoreRow
        ? parallelDeductions(
            scoreRow,
            // 휴강 주차 기록은 점수에 들어가지 않는다.
            cells.map((cell, i) => (weeks[i].is_void ? null : (cell?.parallel?.status ?? null))),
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
        scores: values,
        trackScores: parallel
          ? {
              late: minus(values.late, parallel.late),
              earlyLeave: minus(values.earlyLeave, parallel.earlyLeave),
              absent: minus(values.absent, parallel.absent),
              attendance: minus(values.attendance, parallel.attendance),
            }
          : values,
        parallelScores: parallel,
      },
    ];
  });
}
