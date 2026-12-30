/**
 * 아카이빙 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 * 경로는 백엔드 ArchiveController(조회)·ArchiveAdminController(등록·수정·삭제)와 같고, 응답의 { status, data }를 벗긴다.
 */
import { api, withQuery } from '@/shared/api/client';
import type { ApiEnvelope } from '@/shared/api/responseData';

import type { ArchiveCreateRequest, ArchiveListQuery, ArchiveUpdateRequest } from '../model/dto';
import type {
  ArchiveCategory,
  ArchivePage,
  ArchiveTerm,
  ArchiveTermsResponse,
} from '../model/types';

const PUBLIC_BASE = '/api/v1/archiving';
const ADMIN_BASE = '/api/v1/admin/archiving';

const dataOf = async <T>(request: Promise<ApiEnvelope<T>>): Promise<T> => (await request).data;

/** 등록·수정 본문. data는 JSON 파트, image는 파일 파트다. 둘 다 없는 파트는 넣지 않는다. */
function multipartOf(data: object | null, image: File | null): FormData {
  const form = new FormData();
  if (data) form.append('data', new Blob([JSON.stringify(data)], { type: 'application/json' }));
  if (image) form.append('image', image);
  return form;
}

/** 한 종류의 목록 한 쪽. 날짜가 늦은 순, 같으면 제목 순이다. */
export function fetchArchives(
  category: ArchiveCategory,
  query: ArchiveListQuery,
): Promise<ArchivePage> {
  return dataOf(api.get(withQuery(`${PUBLIC_BASE}/${category}`, { ...query })));
}

/** 자료가 있는 기수 목록(세 종류 합쳐서). 큰 기수부터, 7기 이전(0)은 맨 뒤다. */
export async function fetchArchiveTerms(): Promise<ArchiveTerm[]> {
  const { terms } = await dataOf(
    api.get<ApiEnvelope<ArchiveTermsResponse>>(`${PUBLIC_BASE}/terms`),
  );
  return terms;
}

/** 이미지는 필수다. JPG·JPEG·PNG·WEBP, 5MB 이하만 받는다. */
export async function createArchive(
  category: ArchiveCategory,
  request: ArchiveCreateRequest,
  image: File,
): Promise<void> {
  await api.post(`${ADMIN_BASE}/${category}`, multipartOf(request, image));
}

/** data와 image 중 하나는 있어야 한다. image만 보내면 이미지만 바뀐다. */
export async function updateArchive(
  category: ArchiveCategory,
  id: number,
  request: ArchiveUpdateRequest | null,
  image: File | null,
): Promise<void> {
  await api.patch(`${ADMIN_BASE}/${category}/${id}`, multipartOf(request, image));
}

/** 없는 항목은 404 ARCHIVE_NOT_FOUND, 다른 종류의 항목은 400 UNSUPPORTED_ARCHIVE_CATEGORY다. */
export async function deleteArchive(category: ArchiveCategory, id: number): Promise<void> {
  await api.delete(`${ADMIN_BASE}/${category}/${id}`);
}
