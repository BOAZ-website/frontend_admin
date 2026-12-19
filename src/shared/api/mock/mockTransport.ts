/**
 * 임시 API 요청 처리. 개발 모드이고 서버 주소가 없을 때 browser.ts의 MSW 핸들러가 요청을 넘긴다.
 * 응답은 복사본을 돌려줘 화면이 응답 객체를 고쳐도 DB에 영향이 없게 한다(실제 네트워크 응답과 같다).
 */
import { getDatabase } from '@/shared/db/database';
import { persistDevDatabase } from '@/shared/db/devDatabase';

import { recordWrite } from './audit';
import { MOCK_ROUTES } from './mockRoutes';
import { createRouter, type HttpMethod } from './router';

// 쓰기 요청은 성공하면 감사 로그에 남긴다(audit.ts).
const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });

/** 파일을 data URL로 읽는다. 임시 API는 올린 이미지를 이 주소로 저장한다. */
const dataUrlOf = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });

/** multipart 파트 하나. JSON 파트는 읽은 값으로, 파일 파트는 { name, type, size, dataUrl }로 바꾼다. */
async function partOf(value: FormDataEntryValue): Promise<unknown> {
  if (typeof value === 'string') return value;
  if (value.type === 'application/json') return JSON.parse(await value.text()) as unknown;
  return { name: value.name, type: value.type, size: value.size, dataUrl: await dataUrlOf(value) };
}

/** multipart 본문(FormData)을 임시 API가 읽는 객체 { 파트 이름: 값 }으로 바꾼다. */
async function bodyOf(body: unknown): Promise<unknown> {
  if (!(body instanceof FormData)) return body;
  const parts = await Promise.all(
    [...body.entries()].map(async ([name, value]) => [name, await partOf(value)] as const),
  );
  return Object.fromEntries(parts);
}

export async function mockRequest<T>(method: HttpMethod, path: string, body: unknown): Promise<T> {
  const db = await getDatabase();
  const result = router.dispatch(db, method, path, await bodyOf(body));
  // 쓰기는 응답 전에 저장본에 남긴다. 바로 새로고침해도 방금 저장한 내용이 사라지지 않게 한다.
  if (method !== 'GET') await persistDevDatabase();
  return (result === undefined ? undefined : structuredClone(result)) as T;
}
