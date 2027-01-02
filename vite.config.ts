import path from 'path';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite';
import { resolveDevApiProxyTarget } from './scripts/dev-api-proxy.ts';

function mockServiceWorker(): Plugin {
  return {
    name: 'mock-service-worker',
    apply: 'serve',
    configureServer(server) {
      const workerPath = createRequire(import.meta.url).resolve('msw/mockServiceWorker.js');
      server.middlewares.use('/mockServiceWorker.js', (_request, response, next) => {
        void readFile(workerPath)
          .then((source) => {
            response.setHeader('Content-Type', 'application/javascript');
            response.setHeader('Service-Worker-Allowed', '/');
            response.setHeader('Cache-Control', 'no-store');
            response.end(source);
          })
          .catch(next);
      });
    },
  };
}

/**
 * DEV_API_PROXY_TARGET이 있으면 `/api`를 그 서버로 넘긴다. 같은 출처가 되어야 Refresh Token 쿠키
 * (SameSite=Strict)가 전달된다. VITE_API_BASE_URL을 '/'로 덮어 임시 API(MSW)를 끈다.
 */
function devApiProxy(mode: string): Record<string, ProxyOptions> | undefined {
  // 설정을 고쳐 개발 서버가 다시 시작해도 process.env는 남으므로, 앞에서 덮은 값을 먼저 되돌린다.
  if (process.env.DEV_API_PROXY_APPLIED) {
    const original = process.env.DEV_API_PROXY_ORIGINAL_BASE_URL;
    if (original === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = original;
    delete process.env.DEV_API_PROXY_ORIGINAL_BASE_URL;
    delete process.env.DEV_API_PROXY_APPLIED;
  }
  const env = loadEnv(mode, __dirname, 'DEV_API_PROXY_TARGET');
  const target = resolveDevApiProxyTarget(env.DEV_API_PROXY_TARGET);
  if (!target) return undefined;
  const original = process.env.VITE_API_BASE_URL;
  if (original !== undefined) process.env.DEV_API_PROXY_ORIGINAL_BASE_URL = original;
  process.env.VITE_API_BASE_URL = '/';
  process.env.DEV_API_PROXY_APPLIED = 'true';
  return {
    '/api': {
      target,
      changeOrigin: true,
      // 브라우저에는 같은 출처 요청이다. 백엔드 CORS 목록에 없는 로컬 포트에서 403이 나지 않게 지운다.
      configure: (proxy) => {
        proxy.on('proxyReq', (proxyRequest) => proxyRequest.removeHeader('origin'));
      },
    },
  };
}

/** 프록시 대상이 있고 DEV_API_MIXED=true면 섞는 모드(src/shared/api/mixedMode.ts)를 켠다. */
function mixedModeDefine(mode: string): Record<string, string> | undefined {
  const env = loadEnv(mode, __dirname, 'DEV_API_');
  if (!env.DEV_API_PROXY_TARGET?.trim() || env.DEV_API_MIXED !== 'true') return undefined;
  return { 'import.meta.env.DEV_API_MIXED': JSON.stringify('true') };
}

export default defineConfig(({ command, isPreview, mode }) => ({
  server: { proxy: command === 'serve' && !isPreview ? devApiProxy(mode) : undefined },
  define: command === 'serve' && !isPreview ? mixedModeDefine(mode) : undefined,
  plugins: [react(), tailwindcss(), mockServiceWorker()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@/app': path.resolve(__dirname, './src/app'),
      '@/pages': path.resolve(__dirname, './src/pages'),
      '@/widgets': path.resolve(__dirname, './src/widgets'),
      '@/entities': path.resolve(__dirname, './src/entities'),
      '@/features': path.resolve(__dirname, './src/features'),
      '@/shared': path.resolve(__dirname, './src/shared'),
    },
  },
}));
