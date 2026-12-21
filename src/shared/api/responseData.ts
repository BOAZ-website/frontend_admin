import { ApiError } from './apiError';

export function invalidApiResponse(): ApiError {
  return new ApiError(
    200,
    'HTTP_ERROR',
    '처리 결과를 확인하지 못했습니다. 다시 누르기 전에 화면에서 반영됐는지 확인해 주세요. 계속되면 서비스운영팀에 문의해 주세요.',
  );
}

/** 백엔드 성공 응답의 data를 읽는다. 잘못된 응답을 빈 데이터로 바꾸지 않는다. */
export function responseData<T>(response: unknown): T {
  if (
    typeof response !== 'object' ||
    response === null ||
    !('status' in response) ||
    typeof response.status !== 'number' ||
    response.status < 200 ||
    response.status >= 300 ||
    !('data' in response)
  ) {
    throw invalidApiResponse();
  }
  return response.data as T;
}
