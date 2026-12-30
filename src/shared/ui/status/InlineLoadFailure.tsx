import type { LoadFailure } from '@/shared/lib/formatApiError';

/** 표는 그대로 두고 그 위에 한 줄로 보이는 읽기 실패 안내. 화면 전체를 못 읽었으면 LoadFailureNotice를 쓴다. */
export function InlineLoadFailure({
  failure,
  title,
  onRetry,
}: {
  failure: LoadFailure;
  title: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="px-2 text-sm text-rose-700">
      {title} {failure.isForbidden && '권한이 없습니다. '}
      {failure.codeLine && <span className="text-xs">{failure.codeLine} </span>}
      {!failure.isForbidden && (
        <button type="button" onClick={onRetry} className="underline">
          다시 불러오기
        </button>
      )}
    </div>
  );
}
