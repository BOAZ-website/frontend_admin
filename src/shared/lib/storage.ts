/**
 * 브라우저 저장소(localStorage·sessionStorage) 읽기·쓰기. localStorage는 이 파일을 거쳐서만 부른다(R10-14).
 *
 * 저장소를 쓸 수 없는 브라우저(사생활 보호 모드, 저장소 차단, 용량 초과)가 있다. 여기서 쓰는 값은
 * 화면 선택·임시 저장 같은 편의 값이라 저장하지 못해도 화면은 기본값으로 계속 동작해야 하므로,
 * 모든 실패를 이 파일에서 한 번만 삼키고 읽기는 `null`, 쓰기·삭제는 성공 여부(boolean)로 돌려준다.
 * 저장된 값을 해석하다 나는 오류(JSON 등)는 여기서 다루지 않고 읽는 화면이 처리한다.
 */
export type StorageArea = 'local' | 'session';

function areaOf(area: StorageArea): Storage {
  // 저장소 객체를 얻는 것부터 막힌 브라우저가 있다(접근만으로 SecurityError). 호출한 쪽의 try가 받는다.
  return area === 'local' ? localStorage : sessionStorage;
}

/** 저장된 값. 없거나 저장소를 읽을 수 없으면 `null`. */
export function readStorage(key: string, area: StorageArea = 'local'): string | null {
  try {
    return areaOf(area).getItem(key);
  } catch {
    return null;
  }
}

/** 저장한다. 저장소가 막혔거나 꽉 찼으면 `false`(오류는 던지지 않음). */
export function writeStorage(key: string, value: string, area: StorageArea = 'local'): boolean {
  try {
    areaOf(area).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** 지운다. 저장소를 쓸 수 없으면 `false`(오류는 던지지 않음). */
export function removeStorage(key: string, area: StorageArea = 'local'): boolean {
  try {
    areaOf(area).removeItem(key);
    return true;
  } catch {
    return false;
  }
}
