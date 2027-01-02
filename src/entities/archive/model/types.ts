/**
 * 아카이빙(프로젝트·기술블로그·활동사진) API의 응답 모양. 키 이름과 값은 백엔드 응답(snake_case) 그대로다.
 * 백엔드 `domain/archive/dto/response`가 기준이다.
 */
import type { components } from '@/shared/api/schema';

type ItemSchema = components['schemas']['ArchiveItemResponse'];

/** 경로의 종류 이름. 백엔드 Category PROJECT·BLOG·ACTIVITY와 하나씩 맞는다. */
export const ARCHIVE_CATEGORIES = ['projects', 'blogs', 'activities'] as const;
export type ArchiveCategory = (typeof ARCHIVE_CATEGORIES)[number];

/** ALL은 활동사진에만 쓴다. 프로젝트·기술블로그에 ALL을 보내면 400 INVALID_TRACK_SELECTION이다. */
export const ARCHIVE_TRACKS = ['ALL', 'ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const;
export type ArchiveTrack = (typeof ARCHIVE_TRACKS)[number];

/**
 * 백엔드 ArchiveItemResponse. 응답에 half(활동 반기)는 없다.
 * 백엔드 코드에서 항상 값이 있는 것을 확인한 필드만 Required로 적는다.
 */
export interface ArchiveItem extends Required<
  Pick<ItemSchema, 'id' | 'term' | 'title' | 'track' | 'image_url'>
> {
  team_name: NonNullable<ItemSchema['team_name']> | null;
  /** { 키: 주소 }(생성 타입은 unknown). 홈페이지는 프로젝트 slideshare, 기술블로그 medium, 활동사진 instagram 키를 읽는다. */
  links: Record<string, string> | null;
  /** 'YYYY-MM-DD'. */
  content_date: NonNullable<ItemSchema['content_date']> | null;
}

/** 백엔드 ArchivePageResponse. 쪽 번호는 1부터다. */
export interface ArchivePage extends Required<
  Pick<
    components['schemas']['ArchivePageResponse'],
    | 'current_page'
    | 'total_pages'
    | 'size'
    | 'current_size'
    | 'total_size'
    | 'has_previous'
    | 'has_next'
  >
> {
  posts: ArchiveItem[];
}

/** 기수 목록의 한 항목. label은 '21기', 0이면 '7기 이전'이다. */
export type ArchiveTerm = Required<Pick<components['schemas']['TermItem'], 'value' | 'label'>>;

export interface ArchiveTermsResponse {
  terms: ArchiveTerm[];
}
