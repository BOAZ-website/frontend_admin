import { TEXT_BODY, TEXT_MUTED } from '@/shared/ui/table/tableStyles';

interface WeekHeadingProps {
  label: string;
  /** 진행 날짜나 '휴강' 같은 글자. 정하지 않았으면 이름만 보인다. 날짜만 고정폭 글꼴로 쓴다. */
  date: string | undefined;
  /** 머리 줄이 높은 표(SUMMARY_HEAD_ROW)에서 이름과 날짜 사이를 넓힌다. */
  isSpacious: boolean;
}

/** 주차·회차 머리글: 이름 아래에 날짜. */
export function WeekHeading({ label, date, isSpacious }: WeekHeadingProps) {
  const hasDate = Boolean(date && date !== '-');
  return (
    <div className="h-9 flex flex-col items-center justify-center">
      <div
        className={`font-semibold text-sm leading-none ${hasDate ? 'text-slate-900' : TEXT_BODY}`}
      >
        {label}
      </div>
      {hasDate && (
        <div
          className={`${/\d/.test(date ?? '') ? 'font-mono ' : ''}text-xs ${TEXT_MUTED} font-normal leading-tight ${isSpacious ? 'mt-2.5' : 'mt-1'}`}
        >
          {date}
        </div>
      )}
    </div>
  );
}
