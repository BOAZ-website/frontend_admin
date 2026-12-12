// 이름 변경 필요(shared로 옮김), 공통 스타일 정리 때 변경
/**
 * 시스템·계정 화면 공통 스타일. 출결 화면(그룹 계정 관리)·동아리원 관리와 같은 입력칸·표·팝업 모양이다.
 */
/** 분할 화면 왼쪽 목록의 묶음 제목. 출결 ADV 목록의 "분석 트랙" 제목과 같은 모양이다. */
export const LIST_SECTION_TITLE = 'px-1 text-xs font-semibold text-slate-500 select-none';
/** 표에서 "해당함"을 나타내는 글자 "O"(팀장, 권한 매트릭스의 기본 권한). 출결 스터디 표의 스터디장 칸과 같은 모양(고정폭 굵은 14px)이다. */
export const O_MARK = 'font-mono text-sm font-bold text-slate-900';
export const TABLE_BOX = 'overflow-hidden rounded-md border border-slate-200 bg-white';
/** 표 머리 칸. 서류 평가 표와 같은 값이다(05-design-system 6-6절): slate-100 바탕, 14px semibold #4b4d52. */
export const TH_CLASS =
  'bg-slate-100 px-2 py-4 text-center text-sm font-semibold text-[#4b4d52] truncate';
/** 표 본문 칸. 서류 평가 표와 같은 값이다: 가운데 정렬 14px #4b4d52, 위아래 14px로 행 높이 48px. 열보다 긴 글자는 옆 칸으로 넘치지 않고 말줄임(…)된다. */
export const TD_CLASS = 'px-2 py-4 text-center text-sm text-[#4b4d52] truncate';
/** 운영진·그룹 계정 표의 아이디 칸. 칩 없이 다른 칸과 같은 서체·크기(Pretendard 14px)로 둔다. */
export const ID_CHIP = 'text-sm text-[#4b4d52]';
/** 아이디 표시. 칩 없이 고정폭 글자로 둔다. */
export const USERNAME_CHIP = 'font-mono text-xs text-slate-700';
export const ROW_CLASS = 'h-12 divide-x divide-slate-200 transition-colors hover:bg-slate-50/70';
/** 표 행의 아이콘 버튼. 평소에는 연한 회색, 마우스를 올리면 진해지고 연한 배경이 깔린다. */
export const ICON_BTN =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800';
export const MODAL_BACKDROP =
  'fixed inset-0 z-60 flex items-center justify-center bg-slate-900/40 p-4';
export const MODAL_CLOSE_BTN =
  'p-1 rounded-sm text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer';
export const MODAL_CANCEL_BTN =
  'h-9 rounded-sm px-4 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer';
export const MODAL_CONFIRM_BTN =
  'h-9 rounded-sm border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40';
export const FIELD_LABEL = 'mb-2 block text-xs font-semibold text-slate-500';
export const FIELD_INPUT =
  'h-10 w-full rounded-sm border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-500 hover:border-slate-300';
/** 바꿀 수 없는 값을 입력칸 자리에 보여줄 때 쓰는 상자. */
export const FIELD_READONLY =
  'flex h-10 items-center rounded-sm border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500';
/** 입력칸 이름 옆의 작은 글자 버튼(임의 비밀번호 생성 등). */
export const FIELD_TEXT_BTN =
  'inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-900';
/** 실패 안내의 다시 시도 버튼(서류 평가 앱 RETRY_BTN, 글자는 E1에 따라 12px). */
export const RETRY_BTN =
  'cursor-pointer rounded-sm border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50';
/**
 * 수정 표시: iOS 사진 앱 위 버튼처럼 어두운 반투명 유리 원에 흰 연필.
 * 사진이 밝든 어둡든 흰 아이콘이 또렷하고, 평소엔 숨었다가 카드에 마우스를 올리면 나타난다.
 */
export const EDIT_BADGE =
  'pointer-events-none absolute right-2 top-2 inline-flex size-[30px] items-center justify-center rounded-full bg-black/35 text-white shadow-[0_2px_8px_rgb(0_0_0/0.18)] ring-1 ring-inset ring-white/20 backdrop-blur-xl backdrop-saturate-150 opacity-0 scale-[0.92] transition duration-200 ease-out group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100 motion-reduce:scale-100';

/** 콘텐츠 화면(아카이빙·FAQ·커리큘럼·수료자 후기)의 알약 버튼 바탕. 생성 버튼(CreateButton)과 같은 모양이다. 취소처럼 글자만 있는 버튼은 여기에 글자색을 붙여 쓴다. */
export const PILL_BTN =
  'inline-flex h-9 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-xs font-normal transition-colors disabled:cursor-not-allowed disabled:opacity-40';
/** 저장·등록·편집처럼 흰 바탕에 테두리가 있는 알약 버튼. */
export const PILL_OUTLINE = `${PILL_BTN} border border-slate-300 bg-white text-slate-900 hover:border-slate-400 hover:bg-slate-50`;
/** 삭제처럼 빨간 글자 알약 버튼. */
export const PILL_DANGER = `${PILL_BTN} text-red-600 hover:bg-red-50`;
/** 편집 창 칸 이름. 입력칸 글자와 같은 14px이다(공용 FIELD_LABEL은 12px). */
export const EDIT_FIELD_LABEL = `${FIELD_LABEL} text-sm!`;
/** 편집 창 드롭다운(SelectDropdown) 버튼. 입력칸과 같은 높이·글자다. 글자색·오류 테두리는 쓰는 곳에서 붙인다. */
export const EDIT_SELECT_BUTTON = 'h-10 w-full text-left text-sm! font-normal!';
