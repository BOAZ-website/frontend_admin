import { isApiError } from '@/shared/api/apiError';
import { errorCodeLine } from '@/shared/lib/formatApiError';
import { RETRY_BTN } from '@/shared/ui/systemStyles';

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

/** 서류 평가 탭의 오류 안내와 같은 자리: 안내가 들어가는 본문 영역 가운데에 세로로 놓는다. */
const NOTICE_BOX =
  'flex min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center text-sm text-slate-800';

/**
 * 데이터를 불러오지 못했을 때 보이는 안내. 제목, 오류 코드·HTTP 상태, 다시 시도 버튼을 차례로 보인다(R10-5).
 * 서버 문구와 "오류:" 접두어는 빼고 코드·상태만 보인다(errorCodeLine). 서버 문구가 필요한 곳은 formatApiError를 쓴다.
 */
export function LoadFailureNotice({
  error,
  onRetry,
  title = '데이터를 불러오지 못했습니다.',
  isRetrying = false,
}: LoadFailureNoticeProps) {
  if (isRetrying) {
    return (
      <div role="status" className={NOTICE_BOX}>
        <p className="text-slate-500">다시 불러오는 중입니다.</p>
      </div>
    );
  }
  const isForbidden = isApiError(error, { status: 403 });
  const codeLine = errorCodeLine(error);
  return (
    <div role="alert" className={NOTICE_BOX}>
      <div className="flex max-w-full flex-col items-center gap-1">
        <p>{isForbidden ? '권한이 없습니다.' : title}</p>
        {codeLine && <p className="max-w-full break-all text-xs text-slate-500">{codeLine}</p>}
      </div>
      {!isForbidden && (
        <button type="button" onClick={onRetry} data-keep-color className={RETRY_BTN}>
          다시 시도
        </button>
      )}
    </div>
  );
}
