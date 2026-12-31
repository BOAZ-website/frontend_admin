import type { AuthSession } from '@/entities/auth/model/types';
import boazLogo from '@/shared/assets/boaz-logo.png';

import { LoginForm } from './LoginForm';
import { LoginShowcase } from './LoginShowcase';

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSession) => Promise<void>;
  /** 로그인 화면으로 오게 된 사유(예: 다른 탭에서 다른 계정으로 로그인). */
  notice?: string | null;
}

/**
 * 로그인 전·로그아웃 뒤의 첫 화면. 팝업이 아니라 화면 전체를 쓰므로 닫을 수 없다.
 * 넓은 화면(lg 이상)에서는 화면을 반으로 나눠 왼쪽에 홈페이지 슬로건과 캐릭터를 두고, 좁은 화면에서는 로그인 칸만 둔다.
 */
export function LoginScreen({ onLoginSuccess, notice }: LoginScreenProps) {
  return (
    <main className="appear-fade flex min-h-screen bg-white font-sans">
      <LoginShowcase />
      <div className="flex flex-1 items-start justify-center px-4 pt-[10vh] pb-12 lg:items-center lg:pt-12">
        <div className="w-full max-w-sm space-y-8 lg:-translate-y-6">
          <div className="flex flex-col items-center gap-2 text-center">
            {/* 화면 제목은 보이지 않게 두고 화면 읽기 프로그램에만 알린다. */}
            <h1 className="sr-only">BOAZ 관리자 콘솔 로그인</h1>
            {/* 로고 그림의 흰 바탕은 곱하기 섞기로 화면 바탕색에 녹이고, 가장자리의 옅은 원은 원 안쪽만 남겨 지운다. */}
            <img
              src={boazLogo}
              alt="BOAZ"
              width={160}
              height={160}
              className="size-40 mix-blend-multiply [clip-path:circle(46%)]"
            />
            <p className="-mt-1 text-lg font-semibold tracking-wide text-sky-950">
              Bigdata is Our A to Z{' '}
              {/* 관리자 페이지임을 문구 안에서 알린다. 색은 로그인 버튼과 같은 sky-700이다(흰 바탕 대비 4.5:1 이상). */}
              <span className="text-sky-700">Admin</span>
            </p>
          </div>
          <section
            aria-label="로그인"
            className="rounded-md border border-slate-200 bg-white px-6 py-8"
          >
            {notice && (
              <p role="status" className="mb-4 text-xs leading-5 break-keep text-slate-600">
                {notice}
              </p>
            )}
            <LoginForm onLoginSuccess={onLoginSuccess} />
          </section>
        </div>
      </div>
    </main>
  );
}
