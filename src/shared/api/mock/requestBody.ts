import { ApiError } from '../apiError';

/**
 * MSW가 받은 요청 본문을 임시 API(mockRequest)에 넘길 값으로 읽는다.
 * multipart는 FormData 그대로 넘긴다(파트 변환은 mockTransport가 함). 그 밖의 본문은 JSON으로 읽는다.
 */
export async function readRequestBody(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
    return request.formData();
  }
  const text = await request.text();
  try {
    return text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    throw new ApiError(400, 'INVALID_REQUEST', '요청 형식이 올바르지 않습니다.');
  }
}
