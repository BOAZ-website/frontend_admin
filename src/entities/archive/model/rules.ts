/**
 * 아카이빙 등록·수정 값의 규칙. 백엔드 ArchiveAdminService·ArchiveCreateRequest의 검증 값과 같다.
 * 화면(입력 검사)과 임시 API(거절)가 함께 쓴다.
 */

/** 이미지는 5MB 이하 JPG·JPEG·PNG·WEBP만 받는다. 형식은 파일 이름의 확장자로 본다. */
export const ARCHIVE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_NAME_PATTERN = /\.(jpe?g|png|webp)$/i;

export const isArchiveImageName = (name: string): boolean => IMAGE_NAME_PATTERN.test(name);

/** links 값마다 맞아야 하는 주소 형식. */
export const ARCHIVE_LINK_PATTERN =
  /^(https?:\/\/)([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/[^\s]*)?$/;

/** 활동 반기. 연도 두 자리-반기(1·2). 예: 26-1. */
export const ARCHIVE_HALF_PATTERN = /^\d{2}-[12]$/;

/**
 * 활동사진 이미지 주소에서 반기를 읽는다. 백엔드는 응답에 half를 주지 않고,
 * 이미지를 activities/{기수}기/{반기}/{부문}/... 에 저장한다. 임시 API는 활동사진의 data URL 뒤에 같은 모양의
 * 조각을 붙인다. 그 모양이 아니면(시드 주소 등) 빈 값이다.
 */
export function halfOfImageUrl(imageUrl: string): string {
  let path = imageUrl;
  try {
    path = decodeURIComponent(imageUrl);
  } catch {
    // 잘못된 % 표기가 있으면 원래 주소로 찾는다.
  }
  return /\/activities\/\d+기\/(\d{2}-[12])\//.exec(path)?.[1] ?? '';
}
