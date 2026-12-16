import { Search } from 'lucide-react';

type EmptyStateProps = { title: string; description?: string } & (
  | { variant: 'first'; action?: { label: string; onClick: () => void } }
  | { variant: 'filtered'; onReset: () => void }
  | { variant: 'group' | 'table' }
);

const BUTTON =
  'mt-4 cursor-pointer rounded-sm border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50';

/**
 * 보일 항목이 없을 때의 안내. 경우에 따라 variant를 고른다(docs/05-design-system.md 6-5절 "빈 상태").
 * first: 처음부터 항목이 없음(점선 상자, 다음 행동 버튼은 선택). filtered: 검색·필터 결과가 없음(조건 초기화 버튼).
 * group: 목록 안 작은 묶음이 빔(한 줄, 왼쪽 정렬: 바로 위 묶음 제목과 줄을 맞춘다). table: 표 칸이나 테두리 상자 안(가운데 정렬 내용만. 칸은 DataTable이나 쓰는 쪽의 td가 소유한다).
 * 오류 색을 쓰지 않는다. 불러오기 실패는 LoadFailureNotice(status/)가 맡는다.
 */
export function EmptyState(props: EmptyStateProps) {
  const { title, description } = props;
  switch (props.variant) {
    case 'first':
      return (
        <div className="rounded-md border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-700">{title}</p>
          {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
          {props.action && (
            <button type="button" onClick={props.action.onClick} className={BUTTON}>
              {props.action.label}
            </button>
          )}
        </div>
      );
    case 'filtered':
      return (
        <div className="flex flex-col items-center py-14 text-center">
          <Search size={28} className="text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-700">{title}</p>
          {description && <p className="mt-1 text-xs text-slate-500">{description}</p>}
          <button type="button" onClick={props.onReset} className={BUTTON}>
            조건 초기화
          </button>
        </div>
      );
    case 'group':
      return (
        <div className="px-1 py-1 text-xs text-slate-500">
          <p>{title}</p>
          {description && <p className="mt-0.5">{description}</p>}
        </div>
      );
    case 'table':
      return (
        <div className="py-6 text-center text-sm text-slate-500">
          <p>{title}</p>
          {description && <p className="mt-1 text-xs">{description}</p>}
        </div>
      );
  }
}
