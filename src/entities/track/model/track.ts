/**
 * 부문 코드와 화면 이름을 정하는 한 곳. 백엔드 `Track` enum(ALL·ANALYSIS·VISUALIZATION·ENGINEERING)이 코드의 기준이고,
 * 기수별 화면 이름은 FE가 정한다(backend-docs `erd/attendance.md`). 함수 이름은 공식 웹사이트(`frontend`의 track-label.ts)와 같다.
 */

/** 사람·팀·문항이 속하는 세 부문 코드. 백엔드 Track에서 ALL을 뺀 값이다. */
export const TRACKS = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'] as const;
export type Track = (typeof TRACKS)[number];

/** 분석(`ANALYSIS`) 부문을 "AI"로 부르기 시작한 기수. 저장값·API 값은 `ANALYSIS` 그대로다. */
const AI_TRACK_START_TERM = 28;

/** 여러 기수의 자료를 함께 거르는 필터에서 분석 부문의 이름. 27기 이전 분석 회원도 함께 걸린다. */
const ANALYSIS_ALL_TERMS_LABEL = 'AI';

/** 운영진 계정 부문이 `ALL`일 때의 이름. */
const ALL_TRACKS_LABEL = '전부문';

const AI_TRACK_LABEL = 'AI';

const TRACK_LABEL: Record<Track, string> = {
  ANALYSIS: '분석',
  VISUALIZATION: '시각화',
  ENGINEERING: '엔지니어링',
};

const TRACK_FULL_LABEL: Record<Track, string> = {
  ANALYSIS: '데이터 분석',
  VISUALIZATION: '데이터 시각화',
  ENGINEERING: '데이터 엔지니어링',
};

/** 기수를 모르거나 0(7기 이전)이면 지난 자료로 보고 "분석"을 쓴다. */
const isAiTerm = (term: number | null | undefined): boolean =>
  term != null && term >= AI_TRACK_START_TERM;

/** 부문 코드를 그 기수의 짧은 이름으로 바꾼다. 예: 27기 ANALYSIS → 분석, 28기 → AI */
export const getTrackLabel = (track: Track, term: number | null | undefined): string =>
  track === 'ANALYSIS' && isAiTerm(term) ? AI_TRACK_LABEL : TRACK_LABEL[track];

/** 지원서·문항처럼 "데이터 ○○"로 쓰는 이름. 28기부터 분석은 "AI"다. */
export const getTrackFullLabel = (track: Track, term: number | null | undefined): string =>
  track === 'ANALYSIS' && isAiTerm(term) ? AI_TRACK_LABEL : TRACK_FULL_LABEL[track];

/**
 * 편집 창 부문 목록의 이름. 입력한 기수를 따라 바뀌고, 기수를 아직 넣지 않았으면(null) 지금 이름(AI)이다.
 * 0(7기 이전)은 입력한 기수라 "분석"이다. 아카이빙·수료자 후기 편집 창이 함께 쓴다.
 */
export const getTrackEditLabel = (track: Track, term: number | null): string =>
  getTrackLabel(track, term ?? AI_TRACK_START_TERM);

/** 기수를 고르지 않는 지금 화면(현재 커리큘럼, 서류 평가 메뉴)의 이름. */
export const getCurrentTrackLabel = (track: Track): string =>
  getTrackLabel(track, AI_TRACK_START_TERM);

/** 여러 기수를 함께 거르는 필터의 이름. 분석은 기수와 상관없이 "AI"다. */
export const getTrackFilterLabel = (track: Track): string =>
  track === 'ANALYSIS' ? ANALYSIS_ALL_TERMS_LABEL : TRACK_LABEL[track];

/** 세 부문 코드 중 하나인지. */
export const isTrack = (value: string): value is Track =>
  (TRACKS as readonly string[]).includes(value);

/** 부문 순서(분석, 시각화, 엔지니어링)대로 묶는다. 항목이 없는 부문도 빈 묶음으로 준다. */
export const groupByTrack = <T extends { track?: string | null }>(
  items: readonly T[],
): { track: Track; items: T[] }[] =>
  TRACKS.map((track) => ({ track, items: items.filter((item) => item.track === track) }));

/**
 * 문자열로 온 부문 값을 세 부문 코드로 좁힌다. 세 부문이 아니면(ALL·빈 값·모르는 값) null.
 */
export const toTrackCode = (value: string | null | undefined): Track | null =>
  value && isTrack(value) ? value : null;

/** 회원·운영진 계정의 부문 값을 그 사람 기수의 이름으로. ALL은 "전부문", 모르는 값은 그대로, 빈 값은 null. */
export const trackLabelOf = (
  track: string | null | undefined,
  term: number | null | undefined,
): string | null => {
  if (!track) return null;
  if (track === 'ALL') return ALL_TRACKS_LABEL;
  const code = toTrackCode(track);
  return code ? getTrackLabel(code, term) : track;
};
