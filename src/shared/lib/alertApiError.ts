import { formatApiError } from '@/shared/lib/formatApiError';

/** API 요청이 실패했을 때 서버가 돌려준 사유와 오류 코드를 알림으로 보여준다. */
export function alertApiError(error: unknown): void {
  window.alert(formatApiError(error));
}
