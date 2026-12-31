import { Check, Pencil } from 'lucide-react';

import { Tooltip } from '@/shared/ui/Tooltip';

interface EditToggleButtonProps {
  isEditing: boolean;
  /** 수정을 끝내는 이름. 칸을 고를 때마다 저장하면 '수정 종료', 모아 두었다가 이 버튼으로 저장하면 '저장'. */
  doneLabel: '수정 종료' | '저장';
  /** 표 머리 칸의 오른쪽 끝에 띄운다. */
  isInHeadCell?: boolean;
  /** 있으면 버튼을 흐리게 막고, 마우스를 올리면 금지 표시와 이 이유가 뜬다. */
  blockedReason?: string | null;
  onClick?: () => void;
}

/** 출결 수정에 들어가고(연필) 나오는(체크) 아이콘 버튼. 출결 관리·입력·행사 화면이 함께 쓴다. */
export function EditToggleButton({
  isEditing,
  doneLabel,
  isInHeadCell = false,
  blockedReason = null,
  onClick,
}: EditToggleButtonProps) {
  const label = isEditing ? doneLabel : '출결 수정';
  const isBlocked = blockedReason !== null;
  const button = (
    <Tooltip
      label={blockedReason ?? label}
      align={isInHeadCell ? 'end' : 'center'}
      isBlocked={isBlocked}
    >
      <button
        type="button"
        onClick={onClick}
        disabled={isBlocked}
        aria-pressed={isEditing}
        aria-label={isBlocked ? `${label} (${blockedReason})` : label}
        className={`inline-flex size-8 items-center justify-center rounded-sm transition-colors ${
          isBlocked
            ? // 쓸 수 없는 버튼은 마우스 동작을 감싼 칸(말풍선)에 넘긴다.
              'pointer-events-none text-slate-300'
            : isEditing
              ? 'cursor-pointer bg-slate-100 text-slate-800 hover:bg-slate-200/70'
              : 'cursor-pointer text-slate-400 hover:bg-slate-100 hover:text-slate-800'
        }`}
      >
        {isEditing ? (
          <Check size={15} strokeWidth={2} aria-hidden="true" />
        ) : (
          <Pencil size={14} aria-hidden="true" />
        )}
      </button>
    </Tooltip>
  );
  return isInHeadCell ? (
    <span className="absolute right-2 top-1/2 z-10 -translate-y-1/2">{button}</span>
  ) : (
    button
  );
}
