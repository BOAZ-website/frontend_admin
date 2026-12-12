/**
 * 아카이빙(프로젝트·기술블로그·활동사진) API의 응답 모양. 키 이름과 값은 백엔드 응답(snake_case) 그대로다.
 * 백엔드 `domain/archive/dto/response`가 기준이다.
 */

/** 경로의 종류 이름. 백엔드 Category PROJECT·BLOG·ACTIVITY와 하나씩 맞는다. */
export const ARCHIVE_CATEGORIES = ['projects', 'blogs', 'activities'] as const;
export type ArchiveCategory = (typeof ARCHIVE_CATEGORIES)[number];

/** ALL은 활동사진에만 쓴다. 프로젝트·기술블로그에 ALL을 보내면 400 INVALID_TRACK_SELECTION이다. */
export const ARCHIVE_TRACKS = ['ALL', 'ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const;
export type ArchiveTrack = (typeof ARCHIVE_TRACKS)[number];

/** 백엔드 ArchiveItemResponse. 응답에 half(활동 반기)는 없다. */
export interface ArchiveItem {
  id: number;
  /** 0은 7기 이전 자료다. */
  term: number;
  title: string;
  team_name: string | null;
  track: ArchiveTrack;
  image_url: string;
  /** { 키: 주소 }. 홈페이지는 프로젝트 slideshare, 기술블로그 medium, 활동사진 instagram 키를 읽는다. */
  links: Record<string, string> | null;
  /** 'YYYY-MM-DD'. */
  content_date: string | null;
}

/** 백엔드 ArchivePageResponse. 쪽 번호는 1부터다. */
export interface ArchivePage {
  current_page: number;
  total_pages: number;
  size: number;
  current_size: number;
  total_size: number;
  has_previous: boolean;
  has_next: boolean;
  posts: ArchiveItem[];
}

/** 기수 목록의 한 항목. label은 '21기', 0이면 '7기 이전'이다. */
export interface ArchiveTerm {
  value: number;
  label: string;
}

export interface ArchiveTermsResponse {
  terms: ArchiveTerm[];
}
