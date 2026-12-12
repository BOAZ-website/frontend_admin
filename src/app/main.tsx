import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import type { ErrorInfo, ReactNode } from 'react';

import { shouldUseMockApi } from '@/shared/api/client';

import App from './App.tsx';
import { boundaryAlertText } from './errorBoundaryMessage.ts';
import { recordErrorReload } from './errorReload.ts';
import MockApiStartupFailure from './MockApiStartupFailure.tsx';
import { waitForStartup } from './startup.ts';

import './styles/index.css';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * 화면에서 처리하지 못한 오류를 브라우저 기본 알림창으로(오류 이름만, 메시지는 보이지 않음) 알리고, 화면 복원용 저장값을 지운 뒤 새로고침한다.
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
      window.alert(boundaryAlertText(error, true));
      return;
    }
    window.alert(boundaryAlertText(error, false));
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
