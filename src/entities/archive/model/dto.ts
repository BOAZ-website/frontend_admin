/**
 * 아카이빙 API의 요청 본문과 조회 조건. 백엔드 `domain/archive/dto/request`와 ArchiveController가 기준이다.
 * 등록·수정은 multipart/form-data로 보내고, 이 본문은 그 안의 data 파트(application/json)다.
 */
import type { ArchiveTrack } from './types';

/** 성공 응답. 실패는 { status, data: null, error_code, message }다. */
export interface ApiEnvelope<T> {
  status: number;
  data: T;
}

/** 목록 조회 조건. track은 프로젝트·기술블로그만, term은 프로젝트·활동사진만 받는다. size는 100까지다. */
export interface ArchiveListQuery {
  track?: ArchiveTrack;
  term?: number;
  /** 제목에서 찾는다(공백·대소문자 무시). */
  keyword?: string;
  page: number;
  size: number;
}

export interface ArchiveCreateRequest {
  term: number;
  title: string;
  team_name?: string | null;
  track: ArchiveTrack;
  /** { 키: 주소 } 객체를 JSON 문자열로 보낸다. 값마다 주소 형식을 검사한다(400 INVALID_URL_FORMAT). */
  links: string;
  content_date: string;
  /** 활동사진만 필수('26-1'처럼 연도 두 자리-반기). 이미지 저장 위치에만 쓰이고 응답에는 없다. */
  half?: string;
}

/** 보낸 값만 바뀐다. team_name·content_date는 null을 보내면 지운다. */
export type ArchiveUpdateRequest = Partial<Omit<ArchiveCreateRequest, 'content_date'>> & {
  content_date?: string | null;
};
