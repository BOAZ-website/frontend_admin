import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import type { ErrorInfo, ReactNode } from 'react';

import { shouldUseMockApi } from '@/shared/api/client';
import { FloatingScrollbars } from '@/shared/ui/scrollbar/FloatingScrollbars';

import App from './App.tsx';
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
}

/**
 * 화면에서 처리하지 못한 오류를 브라우저 기본 알림창으로 알리고, 화면 복원용 저장값을 지운 뒤 새로고침한다.
 * 짧은 시간에 오류가 되풀이되면(errorReload.ts의 상한) 새로고침하지 않고 알림창으로만 알린다(빈 화면이 남고, 사용자가 직접 새로고침한다).
 */
class GlobalErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false };

  public static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught React Error:', error, errorInfo);
    if (!recordErrorReload()) {
      window.alert(
        '화면을 열 수 없습니다.\n같은 오류가 되풀이되어 자동 새로고침을 멈췄습니다.\n잠시 뒤 새로고침하고, 문제가 계속되면 서비스운영팀에 문의해 주세요.',
      );
      return;
    }
    window.alert('오류가 발생했습니다.\n문제가 계속되면 서비스운영팀에 문의해 주세요.');
    void this.clearCachesAndReload();
  }

  /** 캐시를 지우고 새로고침한다. 화면 복원용 저장값은 recordErrorReload가 이미 지웠다. */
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
    return this.state.hasError ? null : this.props.children;
  }
}

async function prepareApi() {
  if (shouldUseMockApi()) {
    const { startMockApi } = await import('@/shared/api/mock/browser');
    await startMockApi();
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
