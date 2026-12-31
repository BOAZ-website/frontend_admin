import { useState } from 'react';

import { fetchArchives, fetchArchiveTerms } from '@/entities/archive/api/archiveApi';
import type { ArchiveListQuery } from '@/entities/archive/model/dto';
import type {
  ArchiveCategory,
  ArchiveItem,
  ArchivePage,
  ArchiveTrack,
} from '@/entities/archive/model/types';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { useLoaded } from '@/shared/lib/useLoaded';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { CreateButton } from '@/shared/ui/CreateButton';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { Pagination } from '@/shared/ui/Pagination';
import { TABLE_BOX } from '@/shared/ui/table/tableStyles';
import { useToast } from '@/shared/ui/useToast';

import { ARCHIVE_TYPES, TRACK_FILTER_OPTIONS, type ArchiveType } from '../model/archiveForm';
import { ArchiveCard } from './ArchiveCard';
import { ArchiveEditorDialog } from './ArchiveEditorDialog';

/** 한 쪽에 두 줄(4개씩). 백엔드 목록 API의 size로 넘긴다(기본값은 6). */
const PAGE_SIZE = 8;
const ALL_TERMS = 'ALL';

/** useLoaded에 넘기는 읽기 함수는 모듈 최상위에 둔다(그릴 때마다 새 함수면 계속 다시 읽는다). */
const loadArchives = (key: string) => {
  const { category, query } = JSON.parse(key) as {
    category: ArchiveCategory;
    query: ArchiveListQuery;
  };
  return fetchArchives(category, query);
};
const loadTerms = () => fetchArchiveTerms();

/** 수정 창 상태. item이 null이면 새로 등록한다. */
type EditorState = { item: ArchiveItem | null } | null;

interface ArchivingSectionProps {
  /** 사이드바에서 고른 아카이빙 종류. 바뀌면 거르는 조건을 처음으로 되돌린다. */
  type: ArchiveType;
}

export function ArchivingSection({ type }: ArchivingSectionProps) {
  const config = ARCHIVE_TYPES[type];
  const [track, setTrack] = useState<ArchiveTrack>('ALL');
  const [term, setTerm] = useState(ALL_TERMS);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<EditorState>(null);
  const { showToast, closeToast, toastNode } = useToast();
  const [shownType, setShownType] = useState(type);
  const [shown, setShown] = useState<ArchivePage | null>(null);

  const hasFilters = track !== 'ALL' || term !== ALL_TERMS || keyword.trim() !== '';
  function resetFilters() {
    setTrack('ALL');
    setTerm(ALL_TERMS);
    setKeyword('');
    setPage(1);
  }

  // 종류를 바꾸면 화면을 다시 만들지 않고 조건을 되돌리고 이전 종류의 목록을 비운다.
  if (type !== shownType) {
    setShownType(type);
    setTrack('ALL');
    setTerm(ALL_TERMS);
    setKeyword('');
    setPage(1);
    setEditor(null);
    setShown(null);
  }

  // 목록 API가 받는 조건만 보낸다: 프로젝트 track·term, 기술블로그 track, 활동사진 term.
  const query: ArchiveListQuery = {
    ...(config.hasTrackFilter && track !== 'ALL' ? { track } : {}),
    ...(config.hasTermFilter && term !== ALL_TERMS ? { term: Number(term) } : {}),
    ...(keyword.trim() ? { keyword: keyword.trim() } : {}),
    page,
    size: PAGE_SIZE,
  };
  const archives = useLoaded(JSON.stringify({ category: config.category, query }), loadArchives);
  const terms = useLoaded(config.hasTermFilter ? 'terms' : null, loadTerms);
  const termOptions = [
    { value: ALL_TERMS, label: '전체 기수' },
    ...(terms.data ?? []).map(({ value, label }) => ({ value: String(value), label })),
  ];
  // 같은 종류에서 필터·쪽을 바꾸거나 다시 읽을 때는 새 목록이 올 때까지 이전 목록을 둔다(시스템 화면 표와 같다).
  if (archives.data && archives.data !== shown) setShown(archives.data);
  // 읽기에 실패했으면 이전 목록을 두지 않고 실패 안내만 보인다.
  const result = archives.error ? null : (archives.data ?? shown);
  const totalPages = Math.max(1, result?.total_pages ?? 1);

  // 마지막 쪽의 마지막 항목을 지워 쪽이 줄었으면 마지막 쪽으로 옮긴다.
  if (result && page > totalPages) setPage(totalPages);

  /** 거르는 조건을 바꾸면 첫 쪽부터 본다. */
  const filterBy =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  /** 다른 항목을 열면 앞 저장 알림을 지운다. 남아 있으면 지금 연 항목이 저장된 것처럼 읽힌다. */
  function openEditor(item: ArchiveItem | null) {
    closeToast();
    setEditor({ item });
  }

  function handleEditorDone(message: string) {
    setEditor(null);
    showToast(message);
    archives.reload();
    terms.reload();
  }

  function handleResultUnknown() {
    setEditor(null);
    archives.reload();
    terms.reload();
  }

  return (
    // 쪽 넘김(mt-auto)이 카드 수와 상관없이 화면 맨 아래에 오도록 본문 높이를 채운다.
    <div className="flex min-h-full flex-col space-y-4">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text={config.label} />
        </h2>
        {/* 화면 글자는 종류 이름만 두고, 화면 낭독기에는 무엇을 하는 버튼인지 읽어 준다. */}
        <CreateButton
          label={config.label}
          aria-label={`새 ${config.label} 등록`}
          onClick={() => openEditor(null)}
        />
      </div>

      <div className="flex justify-end">
        <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
          {config.hasTrackFilter && (
            <FilterDropdown<ArchiveTrack>
              ariaLabel="부문 필터"
              title="전체 부문"
              value={track}
              options={TRACK_FILTER_OPTIONS}
              onChange={filterBy(setTrack)}
            />
          )}
          {config.hasTermFilter && (
            <FilterDropdown<string>
              ariaLabel="기수 필터"
              title="전체 기수"
              value={term}
              options={termOptions}
              onChange={filterBy(setTerm)}
            />
          )}
          <SearchInput
            ariaLabel={config.titleLabel}
            value={keyword}
            onChange={filterBy(setKeyword)}
            placeholder={config.titleLabel}
          />
        </FadeScrollRow>
      </div>

      {terms.error && (
        <p role="alert" className="text-xs text-slate-500">
          기수 목록을 불러오지 못해 기수로 거를 수 없습니다.{' '}
          <button
            type="button"
            onClick={terms.reload}
            className="cursor-pointer font-semibold text-slate-700 underline underline-offset-2"
          >
            다시 불러오기
          </button>
        </p>
      )}
      {archives.error && (
        <LoadFailureNotice
          failure={toLoadFailure(archives.error)}
          onRetry={archives.reload}
          isRetrying={archives.isLoading}
          title="자료를 불러오지 못했습니다."
        />
      )}
      {!result && !archives.error && (
        <p
          role="status"
          className="appear-fade py-20 text-center text-sm text-slate-500 [animation-delay:400ms]"
        >
          자료를 불러오는 중입니다.
        </p>
      )}

      {result?.posts.length === 0 ? (
        <div className={TABLE_BOX}>
          {hasFilters ? (
            <EmptyState
              variant="filtered"
              title="조건에 맞는 아카이빙 항목이 없습니다."
              onReset={resetFilters}
            />
          ) : (
            <EmptyState variant="table" title="등록된 아카이빙 항목이 없습니다." />
          )}
        </div>
      ) : (
        <ul
          aria-busy={archives.isLoading}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {result?.posts.map((item) => (
            <ArchiveCard
              key={item.id}
              item={item}
              showTrack={config.hasTrackFilter}
              onOpen={openEditor}
            />
          ))}
        </ul>
      )}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />

      {editor && (
        <ArchiveEditorDialog
          type={type}
          item={editor.item}
          onClose={() => setEditor(null)}
          onDone={handleEditorDone}
          onResultUnknown={handleResultUnknown}
        />
      )}

      {toastNode}
    </div>
  );
}
