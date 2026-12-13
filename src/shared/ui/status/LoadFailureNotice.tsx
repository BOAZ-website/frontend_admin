import { CircleAlert } from 'lucide-react';

import { isApiError } from '@/shared/api/apiError';
import { formatApiError } from '@/shared/lib/formatApiError';

interface LoadFailureNoticeProps {
  /** 읽기에 실패한 오류. 403이면 권한 안내를 보이고 다시 시도 버튼을 숨긴다. */
  error: unknown;
  /** 해당 데이터 훅의 다시 읽기. 페이지를 새로고침하지 않는다. */
  onRetry: () => void;
  /** 무엇을 못 읽었는지. 예: '출결 정보를 불러오지 못했습니다.' */
  title?: string;
  /** 다시 시도한 요청이 아직 끝나지 않았으면 true. 실패 안내 대신 읽는 중 안내를 보여 다시 누르지 않게 한다. */
  isRetrying?: boolean;
}

/**
 * 데이터를 불러오지 못했을 때 보이는 안내. 빈 상태와 구분되도록 오류색으로 그리고,
 * 오류 코드·상태는 formatApiError로 보인다(R10-5, R10-11).
 */
export function LoadFailureNotice({
  error,
  onRetry,
  title = '데이터를 불러오지 못했습니다.',
  isRetrying = false,
}: LoadFailureNoticeProps) {
  if (isRetrying) {
    return (
      <p
        role="status"
        className="mb-4 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500"
      >
        다시 불러오는 중입니다.
      </p>
    );
  }
  const isForbidden = isApiError(error, { status: 403 });
  return (
    <div
      role="alert"
      className="mb-4 flex items-start gap-3 rounded-md border border-[#f8b4bc] bg-[#fce4e6] px-4 py-3 text-[#8a1c32]"
    >
      <CircleAlert size={20} strokeWidth={1.6} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{isForbidden ? '권한이 없습니다' : title}</p>
        <p className="text-xs whitespace-pre-line">{formatApiError(error)}</p>
      </div>
      {!isForbidden && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 cursor-pointer rounded-sm border border-[#f8b4bc] bg-white px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-[#fce4e6]"
        >
          다시 시도
        </button>
      )}
    </div>
  );
}
