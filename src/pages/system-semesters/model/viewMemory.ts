/**
 * 반기 관리 화면에서 고른 반기와 탭을 새로고침해도 그대로 열어 두기 위한 저장.
 * 브라우저 탭을 닫으면 지워지도록 sessionStorage에 둔다(새 탭은 진행 반기·일정 탭에서 시작한다).
 */
const SELECTED_SEASON_KEY = 'boaz_semester_selected_season';
const TAB_KEY = 'boaz_semester_tab';

const read = (key: string): string | null => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string | null) => {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없는 브라우저(사생활 보호 모드 등)에서는 기억하지 않을 뿐 화면은 그대로 동작한다.
  }
};

/** 마지막으로 연 반기 id. 없거나 숫자가 아니면 null. */
export const loadSelectedSeasonId = (): number | null => {
  const id = Number(read(SELECTED_SEASON_KEY));
  return Number.isInteger(id) && id > 0 ? id : null;
};

export const saveSelectedSeasonId = (id: number | null) =>
  write(SELECTED_SEASON_KEY, id === null ? null : String(id));

/** 마지막으로 연 탭 id. 그 반기에 없는 탭이면 화면이 일정 탭으로 돌린다. */
export const loadSemesterTab = (): string | null => read(TAB_KEY);

export const saveSemesterTab = (tab: string) => write(TAB_KEY, tab);
