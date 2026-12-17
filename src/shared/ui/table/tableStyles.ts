/*
 * 직접 만든 <table>의 모양 클래스. 서류 평가 표와 같은 값이다(docs/05-design-system.md 6-6절).
 * Table·DataTable 조각을 쓰는 표는 그쪽이 같은 모양을 정하므로 이 클래스를 쓰지 않는다.
 * 넘치는 표는 TABLE_BOX 안에서 ScrollTableBox로 감싼다.
 */
/** 표 바깥 상자: 테두리·모서리·흰 바탕. 모서리 밖으로 칸이 비어져 나오지 않게 자른다. */
export const TABLE_BOX = 'overflow-hidden rounded-md border border-slate-200 bg-white';

/** 표 머리 칸. 서류 평가 표와 같은 값이다(05-design-system 6-6절): slate-100 바탕, 14px semibold #4b4d52. */
export const TH_CLASS =
  'bg-slate-100 px-2 py-4 text-center text-sm font-semibold text-[#4b4d52] truncate';

/** 표 본문 칸. 서류 평가 표와 같은 값이다: 가운데 정렬 14px #4b4d52, 위아래 14px로 행 높이 48px. 열보다 긴 글자는 옆 칸으로 넘치지 않고 말줄임(…)된다. */
export const TD_CLASS =
  'px-2 py-4 text-center text-sm text-[#4b4d52] overflow-hidden whitespace-nowrap';

/** 목록 표의 한 줄: 높이 48px, 칸 사이 세로줄, 마우스를 올리면 연한 바탕. */
export const ROW_CLASS = 'h-12 divide-x divide-slate-200 transition-colors hover:bg-slate-50/70';
