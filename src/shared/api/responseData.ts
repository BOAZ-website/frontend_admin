/**
 * 성공 응답 { status, data }는 API 함수가 responseData로 벗긴다(client는 벗기지 않는다).
 * 백엔드에 경로가 없는 옛 임시 API(팀·행사·점수 규칙·반기 목록·감사 로그 등)는 봉투 없이 두고, 화면을 실제 경로로 옮길 때 함께 바꾼다.
 */
import { ApiError } from './apiError';

export function invalidApiResponse(operation: 'read' | 'write' = 'read'): ApiError {
  if (operation === 'read') {
    return new ApiError(200, 'INVALID_RESPONSE', '요청을 처리하지 못했습니다.');
  }
  return new ApiError(
    200,
    'HTTP_ERROR',
    '처리 결과를 확인하지 못했습니다. 다시 누르기 전에 화면에서 반영됐는지 확인해 주세요. 계속되면 서비스운영팀에 문의해 주세요.',
  );
}

/** 백엔드 성공 응답의 data를 읽는다. 잘못된 응답을 빈 데이터로 바꾸지 않는다. */
export function responseData<T>(response: unknown, operation: 'read' | 'write' = 'read'): T {
  if (
    typeof response !== 'object' ||
    response === null ||
    !('status' in response) ||
    typeof response.status !== 'number' ||
    response.status < 200 ||
    response.status >= 300 ||
    !('data' in response)
  ) {
    throw invalidApiResponse(operation);
  }
  return response.data as T;
}
