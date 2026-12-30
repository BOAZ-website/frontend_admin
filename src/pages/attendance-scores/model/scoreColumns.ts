import type { regularRuleNotes } from '@/entities/score-rule/model/attendanceScore';

export type RuleNotes = ReturnType<typeof regularRuleNotes> | null;

interface ScoreColumnBase {
  /** 열 너비를 기억하는 id(useColumnResize). 바꾸면 저장된 너비를 잃는다. */
  id: string;
  /** 열 이름. 머리글 첫 줄(group이 없을 때)과 CSV 머리글(csvLabel이 없을 때)에도 쓴다. */
  label: string;
  /** CSV 머리글이 화면의 열 이름과 다를 때만 적는다. */
  csvLabel?: string;
  /** 여러 열을 묶는 머리글 첫 줄. 같은 묶음의 열은 붙여서 적는다. */
  group?: string;
  /** 머리글 둘째 줄에 줄바꿈으로 나눠 적을 글. 없으면 머리글 두 줄을 합친다. */
  detailOf?: (ruleNotes: RuleNotes) => readonly (string | undefined)[];
}

/**
 * 점수 열(왼쪽부터). 표의 열 너비 목록, 머리글, 본문 칸과 CSV가 모두 이 목록에서 나온다.
 * 열을 더하면 ScoreValues에 field가 생겨, 값을 채우지 않은 곳은 타입 검사에서 걸린다.
 * 폭과 바탕 같은 모양은 ui/scoreColumnClass.ts에 있다.
 * isPerTrack이 true인 열은 병행 회원의 본래 부문 줄과 병행 부문 줄에 값을 나눠 적고, false면 두 줄을 합친다.
 */
const COLUMNS = [
  {
    field: 'late',
    isPerTrack: true,
    id: '지각',
    label: '지각',
    detailOf: (ruleNotes) => [ruleNotes?.late ?? '-', ruleNotes?.lateBundle],
  },
  {
    field: 'earlyLeave',
    isPerTrack: true,
    id: '조퇴',
    label: '조퇴',
    detailOf: (ruleNotes) => [ruleNotes?.earlyLeave ?? '-'],
  },
  {
    field: 'absent',
    isPerTrack: true,
    id: '결석',
    label: '결석',
    detailOf: (ruleNotes) => [ruleNotes?.absent ?? '-', ruleNotes?.unexcusedAbsent],
  },
  {
    field: 'attendance',
    isPerTrack: true,
    id: '출석점수',
    label: '출석 점수',
    csvLabel: '출석점수',
    group: '세션 점수',
    detailOf: () => ['출석 점수'],
  },
  {
    field: 'parallel',
    isPerTrack: false,
    id: '병행점수',
    label: '병행 점수',
    group: '세션 점수',
    detailOf: () => ['병행 점수'],
  },
  {
    field: 'study',
    isPerTrack: false,
    id: '스터디 점수',
    label: '스터디 점수',
  },
  {
    field: 'event',
    isPerTrack: false,
    id: '행사 점수',
    label: '행사 점수',
  },
  {
    field: 'total',
    isPerTrack: false,
    id: '중간점수',
    label: '총 점수',
    detailOf: () => ['세션 출석 + 세션 병행', '+ 스터디 + 행사'],
  },
] as const satisfies readonly (ScoreColumnBase & { field: string; isPerTrack: boolean })[];

export type ScoreField = (typeof COLUMNS)[number]['field'];
type TrackScoreField = Extract<(typeof COLUMNS)[number], { isPerTrack: true }>['field'];

/** 회원 한 명의 점수. 값이 없으면 null(화면과 CSV에는 `-`). */
export type ScoreValues = Record<ScoreField, number | null>;
/** 부문 줄마다 따로 적는 점수(isPerTrack 열). */
export type TrackScoreValues = Record<TrackScoreField, number | null>;

type ScoreColumn = ScoreColumnBase &
  (
    | { isPerTrack: true; field: TrackScoreField }
    | { isPerTrack: false; field: Exclude<ScoreField, TrackScoreField> }
  );

/** 점수 열 목록. 표와 CSV는 이 목록을 돌며 그린다. */
export const SCORE_COLUMNS: readonly ScoreColumn[] = COLUMNS;
