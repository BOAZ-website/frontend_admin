import { Eye } from 'lucide-react';

interface PasswordVisibilityButtonProps {
  /** 지금 비밀번호가 글자로 보이는지. */
  isVisible: boolean;
  onToggle: () => void;
  /** 보이고 가릴 입력칸의 id. */
  controls: string;
  /** 칸 이름. 비밀번호 칸이 여러 개인 창에서 버튼 이름을 나눈다(예: "새 비밀번호 보기"). */
  label?: string;
}

/**
 * 비밀번호 칸 오른쪽 끝의 보기·숨기기 버튼. 로그인 창과 내 계정 창이 함께 쓴다.
 * 네이버처럼 가려져 있을 때 눈 위에 사선을 긋는다. lucide의 EyeOff는 눈 모양이 끊겨 보여 쓰지 않는다.
 */
export function PasswordVisibilityButton({
  isVisible,
  onToggle,
  controls,
  label = '비밀번호',
}: PasswordVisibilityButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`${label} ${isVisible ? '숨기기' : '보기'}`}
      aria-controls={controls}
      className="cursor-pointer rounded-sm p-1.5 text-slate-500 transition-colors hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
    >
      <span aria-hidden="true" className="relative block">
        <Eye size={16} strokeWidth={1.5} />
        {!isVisible && (
          <span className="absolute top-1/2 left-1/2 h-px w-[19px] -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-full bg-current" />
        )}
      </span>
    </button>
  );
}
