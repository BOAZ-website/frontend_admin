import type { ButtonHTMLAttributes } from 'react';
import { Plus } from 'lucide-react';

interface CreateButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'type' | 'children'
> {
  /** 버튼 글자. 짧게 쓴다. 예: '새 행사', '출결 생성'. */
  label: string;
}

/**
 * 새 항목을 만드는 버튼(출결 생성, 새 행사, 새 규칙 등). 모든 화면의 생성 버튼이 이 모양을 쓴다.
 * 흰 바탕에 slate-300 테두리를 두른 알약에 + 아이콘과 짧은 글자를 둔다. 글자는 서류 평가 화면 버튼처럼 보통 굵기(400)다.
 * 검색·필터 칸(흰 바탕)과 같은 계열이라 화면에 어울리고, 글자가 있어 버튼이 여럿 나란해도 구분된다.
 * 마우스를 올리면 바탕이 slate-50, 테두리가 slate-400으로 한 단계 진해진다. 알약 모양(rounded-full)은 R12-2의 예외다(2026-12-11 채택).
 */
export function CreateButton({ label, className = '', ...rest }: CreateButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full border border-slate-300 bg-white pl-3 pr-3.5 text-xs font-normal text-slate-900 transition-colors hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
