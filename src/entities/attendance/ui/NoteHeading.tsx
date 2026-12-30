import { TEXT_MUTED } from '@/shared/ui/table/tableStyles';

interface NoteHeadingProps {
  label: string;
  /** 아래 칸 안내. 두 줄까지 쓴다. */
  lines: readonly string[];
}

/** 위아래로 나뉜 머리글: 위에 열 이름, 아래에 배점이나 포함 항목 안내. 칸은 NOTE_HEAD_CELL을 쓴다. */
export function NoteHeading({ label, lines }: NoteHeadingProps) {
  return (
    <>
      <div className="px-2 py-2 whitespace-nowrap">{label}</div>
      {/* 안내가 한 줄인 열도 두 줄(15px씩) 높이로 두어 칸 사이 가로선이 이어지게 한다. */}
      <div
        className={`flex min-h-[45px] items-center justify-center border-t border-slate-200 px-1 py-2 text-xs leading-tight font-normal whitespace-nowrap ${TEXT_MUTED}`}
      >
        <div>
          {lines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      </div>
    </>
  );
}
