import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import type { ErrorInfo, ReactNode } from 'react';

import { shouldUseMockApi } from '@/shared/api/client';
import { isMixedMode } from '@/shared/api/mixedMode';
import { FloatingScrollbars } from '@/shared/ui/scrollbar/FloatingScrollbars';

import App from './App.tsx';
import { boundaryAlertText } from './errorBoundaryMessage.ts';
import { recordErrorReload } from './errorReload.ts';
import MockApiStartupFailure from './MockApiStartupFailure.tsx';
import { waitForStartup } from './startup.ts';

import './styles/index.css';

// 포커스 표시는 Tab으로 옮겼을 때만 보인다. 브라우저 :focus-visible은 마우스로 누른 뒤 Esc 같은 다른 키를 눌러도 켜지기 때문이다.
// 마우스·터치로 누르면 다시 끈다(index.css, review-design.css의 [data-keyboard-focus] 규칙).
window.addEventListener(
  'keydown',
  (event) => {
    if (event.key === 'Tab') document.documentElement.dataset.keyboardFocus = '';
  },
  true,
);
window.addEventListener(
  'pointerdown',
  () => {
    delete document.documentElement.dataset.keyboardFocus;
  },
  true,
);

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  /** 자동 새로고침을 멈춘 뒤 보일 안내. 멈추지 않았으면 null. */
  stoppedText: string | null;
}

/**
 * 화면에서 처리하지 못한 오류를 브라우저 기본 알림창으로(오류 이름만, 메시지는 보이지 않음) 알리고, 화면 복원용 저장값을 지운 뒤 새로고침한다.
 * 짧은 시간에 오류가 되풀이되면(errorReload.ts의 상한) 저절로 새로고침하지 않고, 알림창을 띄운 뒤 안내와 새로고침 버튼을 남긴다.
 */
class GlobalErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, stoppedText: null };

  public static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught React Error:', error, errorInfo);
    if (!recordErrorReload()) {
      const stoppedText = boundaryAlertText(error, true);
      this.setState({ stoppedText });
      // 확인을 눌러도 자동 새로고침하지 않는다. 브라우저가 반복 알림창을 막으면 끝없이 새로고침될 수 있다.
      window.alert(stoppedText);
      return;
    }
    window.alert(boundaryAlertText(error, false));
    void this.clearCachesAndReload();
  }

  /** 캐시를 지우고 새로고침한다. 화면 복원용 저장값은 recordErrorReload가 지운다(상한에 걸리면 남긴다). */
  private async clearCachesAndReload() {
    try {
      if ('caches' in window) {
        const cacheNames = await window.caches.keys();
        await Promise.all(cacheNames.map((cacheName) => window.caches.delete(cacheName)));
      }
    } catch {
      // 캐시를 지우지 못해도 새로고침은 한다.
    }
    window.location.reload();
  }

  public render() {
    if (!this.state.hasError) return this.props.children;
    if (this.state.stoppedText === null) return null;
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 text-center">
        <p role="alert" className="text-sm whitespace-pre-line text-slate-700">
          {this.state.stoppedText}
        </p>
        <button
          type="button"
          onClick={() => void this.clearCachesAndReload()}
          className="h-10 cursor-pointer rounded-sm bg-sky-700 px-4 text-sm font-bold text-white transition-colors hover:bg-sky-800 active:bg-sky-900"
        >
          새로고침
        </button>
      </div>
    );
  }
}

async function prepareApi() {
  if (import.meta.env?.DEV && (shouldUseMockApi() || isMixedMode())) {
    const { startMockApi } = await import('@/shared/api/mock/browser');
    await startMockApi();
    // 패널을 못 불러와도 앱 시작은 막지 않는다(waitForStartup 밖에서 따로 처리).
    void import('@/shared/api/mock/DevClockPanel')
      .then(({ default: DevClockPanel }) => {
        const host = document.createElement('div');
        document.body.append(host);
        createRoot(host).render(<DevClockPanel />);
      })
      .catch((error: unknown) =>
        console.error('개발 기준 날짜 패널을 불러오지 못했습니다:', error),
      );
  }
}

const root = createRoot(document.getElementById('root')!);

// 임시 API가 준비되기 전에 App을 그리면 세션 복원 요청이 개발 서버로 가서 저장한 로그인 정보가 지워진다.
void waitForStartup(prepareApi).then(
  () =>
    root.render(
      <GlobalErrorBoundary>
        <App />
        <FloatingScrollbars />
      </GlobalErrorBoundary>,
    ),
  (error: unknown) => {
    console.error(
      '임시 API를 시작하지 못했습니다:',
      error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    );
    root.render(<MockApiStartupFailure />);
  },
);
