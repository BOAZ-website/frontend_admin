import type { LoadFailure } from '@/shared/lib/formatApiError';
import { RETRY_BTN } from '@/shared/ui/systemStyles';

interface LoadFailureNoticeProps {
  /** 읽기에 실패한 요약. null이면 제목과 다시 시도 버튼만 보인다. */
  failure: LoadFailure | null;
  /** 해당 데이터 훅의 다시 읽기. 페이지를 새로고침하지 않는다. */
  onRetry: () => void;
  /** 무엇을 못 읽었는지. 예: '출결 정보를 불러오지 못했습니다.' */
  title?: string;
  /** 다시 시도한 요청이 아직 끝나지 않았으면 true. 실패 안내 대신 읽는 중 안내를 보여 다시 누르지 않게 한다. */
  isRetrying?: boolean;
  /** 다시 시도 옆에 두는 보조 버튼. 예: 복구하지 못한 세션에서 로그인 화면으로 나가기. */
  secondaryAction?: { label: string; onClick: () => void };
}

/** 서류 평가 탭의 오류 안내와 같은 자리: 안내가 들어가는 본문 영역 가운데에 세로로 놓는다. */
const NOTICE_BOX =
  'flex min-h-[240px] flex-col items-center justify-center gap-3 px-4 text-center text-sm text-slate-800';

/**
 * 데이터를 불러오지 못했을 때 보이는 안내. 제목, 오류 코드·HTTP 상태, 다시 시도 버튼을 차례로 보인다(R10-5).
 * 서버 문구와 "오류:" 접두어는 빼고 코드·상태만 보인다(failure.codeLine). 서버 문구가 필요한 곳은 formatApiError를 쓴다.
 */
export function LoadFailureNotice({
  failure,
  onRetry,
  title = '데이터를 불러오지 못했습니다.',
  isRetrying = false,
  secondaryAction,
}: LoadFailureNoticeProps) {
  if (isRetrying) {
    return (
      <div role="status" className={NOTICE_BOX}>
        <p className="text-slate-500">다시 불러오는 중입니다.</p>
      </div>
    );
  }
  const isForbidden = failure?.isForbidden ?? false;
  const codeLine = failure?.codeLine ?? null;
  return (
    <div role="alert" className={NOTICE_BOX}>
      <div className="flex max-w-full flex-col items-center gap-1">
        <p>{isForbidden ? '권한이 없습니다.' : title}</p>
        {codeLine && <p className="max-w-full break-all text-xs text-slate-500">{codeLine}</p>}
      </div>
      {!isForbidden && (
        <div className="flex gap-2">
          <button type="button" onClick={onRetry} data-keep-color className={RETRY_BTN}>
            다시 시도
          </button>
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              data-keep-color
              className={RETRY_BTN}
            >
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
