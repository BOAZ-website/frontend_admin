/**
 * 아카이빙 API의 요청 본문과 조회 조건. 백엔드 `domain/archive/dto/request`와 ArchiveController가 기준이다.
 * 등록·수정은 multipart/form-data로 보내고, 이 본문은 그 안의 data 파트(application/json)다.
 */
import type { components } from '@/shared/api/schema';

import type { ArchiveTrack } from './types';

/** 목록 조회 조건. track은 프로젝트·기술블로그만, term은 프로젝트·활동사진만 받는다. size는 100까지다. */
export interface ArchiveListQuery {
  track?: ArchiveTrack;
  term?: number;
  /** 제목에서 찾는다(공백·대소문자 무시). */
  keyword?: string;
  page: number;
  size: number;
}

/**
 * 백엔드 ArchiveCreateRequest.
 * links는 { 키: 주소 } 객체를 JSON 문자열로 보내며 값마다 주소 형식을 검사한다(400 INVALID_URL_FORMAT).
 * half는 활동사진만 필수('26-1'처럼 연도 두 자리-반기)이고 이미지 저장 위치에만 쓰인다. 응답에는 없다.
 */
export type ArchiveCreateRequest = Omit<
  components['schemas']['ArchiveCreateRequest'],
  'team_name'
> & { team_name?: string | null };

/** 백엔드 ArchiveUpdateRequest. 보낸 값만 바뀐다. team_name·content_date는 null을 보내면 지운다. */
export type ArchiveUpdateRequest = Omit<
  components['schemas']['ArchiveUpdateRequest'],
  'team_name' | 'content_date'
> & { team_name?: string | null; content_date?: string | null };
