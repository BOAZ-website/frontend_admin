/*
 * 직접 만든 <table>의 모양 클래스. 서류 평가 표와 같은 값이다(docs/05-design-system.md 6-6절).
 * Table·DataTable 조각을 쓰는 표는 그쪽이 같은 모양을 정하므로 이 클래스를 쓰지 않는다.
 * 넘치는 표는 TABLE_BOX 안에서 ScrollTableBox로 감싼다.
 */
/** 기본 글자색: 머리글과 본문 칸. */
export const TEXT_BODY = 'text-[#4b4d52]';
/** 보조 글자색: 머리글 아래 날짜·배점 안내. */
export const TEXT_MUTED = 'text-[#73757b]';

/** 표 바깥 상자: 테두리·모서리·흰 바탕. 모서리 밖으로 칸이 비어져 나오지 않게 자른다. */
export const TABLE_BOX = 'overflow-hidden rounded-md border border-slate-200 bg-white';

/** 표 머리 칸. 서류 평가 표와 같은 값이다(05-design-system 6-6절): slate-100 바탕, 14px semibold #4b4d52. */
export const TH_CLASS = `bg-slate-100 px-2 py-4 text-center text-sm font-semibold ${TEXT_BODY} truncate`;

/** 표 본문 칸. 서류 평가 표와 같은 값이다: 가운데 정렬 14px #4b4d52, 위아래 14px로 행 높이 48px. 열보다 긴 글자는 옆 칸으로 넘치지 않고 말줄임(…)된다. */
export const TD_CLASS = `px-2 py-4 text-center text-sm ${TEXT_BODY} overflow-hidden whitespace-nowrap`;

/** 목록 표의 한 줄: 높이 48px, 칸 사이 세로줄, 마우스를 올리면 연한 바탕. */
export const ROW_CLASS = 'h-12 divide-x divide-slate-200 transition-colors hover:bg-slate-50/70';

/**
 * 한 사람이 두 줄(멘멘·친바, 본래 부문·병행 부문)인 표의 줄. 어느 줄에 마우스를 올려도 두 줄이 함께 칠해진다.
 * 한 줄뿐인 사람은 ROW_CLASS와 같다.
 */
export function pairRowClass(rowIndex: number, rowCount: number): string {
  if (rowCount < 2) return ROW_CLASS;
  return rowIndex === 0
    ? `${ROW_CLASS} [@media(hover:hover)]:has-[+tr:hover]:bg-slate-50/70`
    : `${ROW_CLASS} [@media(hover:hover)]:[tr:hover+&]:bg-slate-50/70`;
}

/*
 * 열이 많은 출결·점수 표(주차별 출결, 점수 집계)의 줄·칸. 본문 줄은 위 ROW_CLASS를 함께 쓴다.
 */
const HEAD_ROW_BASE = `border-b border-slate-200 divide-x divide-slate-200 ${TEXT_BODY} font-semibold text-sm whitespace-nowrap`;

/** 머리 줄. */
export const HEAD_ROW = `${HEAD_ROW_BASE} h-12`;

/** 머리글 아래에 배점·포함 항목 안내가 붙는 표의 머리 줄. 두 칸으로 나뉜 머리글과 같은 높이다. */
export const SUMMARY_HEAD_ROW = `${HEAD_ROW_BASE} h-[80px]`;

/** 머리 칸. */
export const HEAD_CELL = `relative text-center px-2 py-4 ${TEXT_BODY} font-semibold bg-slate-100`;

/** 위아래로 나뉜 머리글이 들어가는 머리 칸. 여백은 머리글이 갖는다. */
export const NOTE_HEAD_CELL = `relative text-center p-0 ${TEXT_BODY} font-semibold bg-slate-100`;

/** 주차·회차 머리 칸. */
export const WEEK_HEAD_CELL = `relative text-center px-1.5 py-4 ${TEXT_BODY} font-semibold bg-slate-100`;

/** 일반 본문 칸. */
export const BODY_CELL = `relative px-2 py-4 text-center text-sm font-normal ${TEXT_BODY}`;

/** 좁은 열(기수, 부문)의 본문 칸. */
export const NARROW_BODY_CELL = `relative text-center px-1.5 py-4 text-sm font-normal ${TEXT_BODY}`;

/** 이름 칸. */
export const NAME_CELL =
  'relative px-2 py-4 text-center font-semibold text-slate-900 text-sm font-sans';

/** 횟수·점수 칸. */
export const NUMBER_CELL = `${NARROW_BODY_CELL} font-mono`;

/** 주차·회차별 출결 상태 칸. */
export const STATUS_CELL = 'relative text-center px-1 py-1.5 font-sans';

/** 횟수·병행 여부 칸의 바탕. */
export const COUNT_BG = {
  absence: 'bg-pink-50/80',
  unexcusedAbsence: 'bg-red-100/70',
  /** 지각조퇴 */
  late: 'bg-amber-50/80',
  remote: 'bg-indigo-50/80',
  concurrent: 'bg-indigo-50/60',
} as const;

/** 횟수 열 머리 칸의 진한 바탕(CSV 미리보기). 열 종류로 찾고, 없으면 기본 머리 바탕을 쓴다. */
export const COUNT_HEAD_BG: Readonly<Partial<Record<string, string>>> = {
  absence: 'bg-pink-100/90',
  unexcusedAbsence: 'bg-red-200/90',
  late: 'bg-amber-100',
  remote: 'bg-indigo-100',
};

/** 합계 점수 칸 바탕. */
export const TOTAL_BG = 'bg-slate-50/60';
