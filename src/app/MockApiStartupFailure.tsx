/** 개발 모드에서 임시 API를 시작하지 못했을 때 App 대신 보여 주는 안내 화면. */
export default function MockApiStartupFailure() {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4 text-center">
      <p className="text-sm text-slate-700">임시 API를 시작하지 못했습니다.</p>
      <p className="text-xs text-slate-500">브라우저 콘솔의 오류를 확인한 뒤 다시 시도해 주세요.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="h-10 cursor-pointer rounded-sm bg-sky-700 px-4 text-sm font-bold text-white transition-colors hover:bg-sky-800 active:bg-sky-900"
      >
        다시 시도
      </button>
    </div>
  );
}
