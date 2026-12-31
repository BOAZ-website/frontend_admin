import { createPortal } from 'react-dom';
import { useState } from 'react';

import { fetchMembers } from '@/entities/club-member/api/memberApi';
import { CLUB_MEMBER_STATUS_LABELS } from '@/entities/club-member/model/types';
import type { MemberSummary } from '@/entities/club-member/model/types';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { getTrackFilterLabel, getTrackLabel, TRACKS } from '@/entities/track/model/track';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { PILL_BTN, PILL_OUTLINE } from '@/shared/ui/systemStyles';
import { TABLE_BOX } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import { rosterCandidates, withCheckedRange } from '../model/roster';

interface RosterPickerProps {
  /** 이미 명단에 있는 사람. 후보에서 뺀다. */
  inRosterIds: ReadonlySet<number>;
  /** 저장하는 중. 그동안 추가를 막는다. */
  isSaving: boolean;
  /** 체크한 사람들을 명단에 한 번에 저장한다. 실패하면 걸린 회원 id를 준다. */
  onAdd: (members: MemberSummary[]) => Promise<{ isSaved: boolean; failedIds: number[] }>;
  /** 추가 버튼을 그릴 자리(탭 줄 오른쪽, 명단 탭의 편집 버튼 자리). */
  actionSlot: HTMLElement | null;
}

// 반기를 확정할 때 활동 기수(BASE·ADV)가 먼저 들어가고, 여기서는 그 밖에 스터디에 참여할 사람(수료 기수 등)을 더한다.
// 후보는 동아리원 명단(MEM-01) 중 등록할 수 있는 상태 전부다. 탈동·제명은 등록 API(ATT-19)가 거부해 받지 않는다.
const loadMembers = () => fetchMembers(['ACTIVE', 'COMPLETED', 'NOT_COMPLETED']);

/** 표의 열 id(왼쪽부터). 첫 열은 고르기 칸이다. */
const ALL = 'ALL';
const TRACK_FILTER_OPTIONS = [
  { value: ALL, label: '전체 부문' },
  ...TRACKS.map((track) => ({ value: track, label: getTrackFilterLabel(track) })),
];

const COLUMN_IDS = ['check', 'name', 'term', 'track', 'status'] as const;

/**
 * 명단 추가 탭: 동아리원 명단에서 이번 반기 명단에 없는 사람을 체크해 「N명 추가」로 바로 저장한다(부문·기수·이름으로 거른다).
 * 이번 반기 BASE·ADV 기수면 그 구분으로, 아니면 수료 기수(COMPLETED)로 등록된다.
 * 탭을 열 때만 그려서 그때만 회원 목록을 읽는다.
 */
export function RosterPicker({ inRosterIds, isSaving, onAdd, actionSlot }: RosterPickerProps) {
  const { data, error, isLoading, reload } = useLoaded('members', loadMembers);
  // 다시 읽다 실패하면 앞서 받은 목록을 지운다. 실패 안내와 낡은 표가 함께 보이지 않게 표 자리에 안내만 둔다.
  const members = error ? null : data;
  const [query, setQuery] = useState('');
  const [isPicking, setIsPicking] = useState(false);
  const [checkedIds, setCheckedIds] = useState<ReadonlySet<number>>(new Set());
  /** 마지막 저장에서 등록을 거부당한 사람(ATT-19 data.member_ids). 이름을 빨갛게 보인다. */
  const [failedIds, setFailedIds] = useState<ReadonlySet<number>>(new Set());
  const resize = useColumnResize({
    columnIds: COLUMN_IDS,
    storageKey: 'boaz_table_columns:roster-picker',
  });
  /** 마지막으로 누른 줄. Shift를 누른 채 다른 줄을 누르면 그 사이를 한꺼번에 고른다. */
  const [lastIndex, setLastIndex] = useState<number | null>(null);
  const [trackFilter, setTrackFilter] = useState<string>(ALL);
  const [termFilter, setTermFilter] = useState<string>(ALL);
  const all = members ? rosterCandidates(members, inRosterIds, { term: 'ALL', query: '' }) : [];
  const termOptions = [
    { value: ALL, label: '전체 기수' },
    ...[...new Set(all.map((c) => c.term))].map((term) => ({
      value: String(term),
      label: `${term}기`,
    })),
  ];
  // 명단 탭과 같은 부문·기수·이름 필터. 화면에서만 거른다.
  const candidates = all.filter(
    (c) =>
      (trackFilter === ALL || c.track === trackFilter) &&
      (termFilter === ALL || String(c.term) === termFilter) &&
      c.name.includes(query.trim()),
  );
  // 거르는 조건을 바꿔도 앞서 체크한 사람은 그대로 더한다(보이지 않아도 빠지지 않게).
  const picked = all.filter((c) => checkedIds.has(c.id));
  const candidateIds = candidates.map((c) => c.id);
  // 저장하는 동안은 고르기를 막는다. 저장이 끝나면 고른 것을 모두 지우므로 그사이 고른 사람이 사라진다.
  const toggleRow = (index: number, isRange: boolean) => {
    if (isSaving) return;
    setCheckedIds(withCheckedRange(checkedIds, candidateIds, isRange ? lastIndex : null, index));
    setLastIndex(index);
  };

  const stopPicking = () => {
    setIsPicking(false);
    setCheckedIds(new Set());
    setFailedIds(new Set());
    setLastIndex(null);
  };
  // 명단 탭의 편집과 같이: 「추가」를 누르면 체크 칸이 열리고, 「저장」을 누르면 체크한 사람을 한꺼번에 보낸다.
  const actions = isPicking ? (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className={`${PILL_BTN} text-slate-500 hover:bg-slate-100 hover:text-slate-900`}
        disabled={isSaving}
        onClick={stopPicking}
      >
        취소
      </button>
      <button
        type="button"
        className={PILL_OUTLINE}
        disabled={isSaving || picked.length === 0}
        onClick={() => {
          // 고른 사람을 한 번에 보낸다(ATT-19). 실패하면 아무도 들어가지 않아 체크를 그대로 두고, 걸린 사람을 표시한다.
          void onAdd(picked).then(({ isSaved, failedIds: failed }) => {
            if (isSaved) stopPicking();
            else setFailedIds(new Set(failed));
          });
        }}
      >
        {isSaving ? '저장 중…' : '저장'}
      </button>
    </div>
  ) : (
    <button
      type="button"
      className={PILL_OUTLINE}
      disabled={isSaving || candidates.length === 0}
      onClick={() => setIsPicking(true)}
    >
      추가
    </button>
  );

  return (
    <div className="space-y-2">
      {actionSlot && createPortal(actions, actionSlot)}
      <div className="flex justify-end">
        <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
          <FilterDropdown<string>
            ariaLabel="부문 필터"
            title="전체 부문"
            value={trackFilter}
            options={TRACK_FILTER_OPTIONS}
            onChange={(value) => {
              setTrackFilter(value);
              setLastIndex(null);
            }}
          />
          <FilterDropdown<string>
            ariaLabel="기수 필터"
            title="전체 기수"
            value={termFilter}
            options={termOptions}
            onChange={(value) => {
              setTermFilter(value);
              setLastIndex(null);
            }}
          />
          <SearchInput
            ariaLabel="더할 사람 이름"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setLastIndex(null);
            }}
            placeholder="이름"
          />
        </FadeScrollRow>
      </div>
      {error && (
        <LoadFailureNotice
          failure={toLoadFailure(error)}
          title="동아리원 목록을 불러오지 못했습니다."
          isRetrying={isLoading}
          onRetry={reload}
        />
      )}
      {/* 더할 사람이 없어도 표 머리는 그대로 두고 빈 줄 문구를 보인다. 고르는 목록이라 세로 줄 없이 가볍게 그린다. */}
      {members && (
        // relative: 숨긴 표 제목(sr-only)이 이 상자 밖으로 나가 화면을 길게 만들지 않게 한다.
        <div className={`${TABLE_BOX} relative`}>
          <ScrollTableBox className="max-h-[max(16rem,calc(100dvh-24rem))] overscroll-contain">
            <table className="w-full table-fixed border-collapse text-sm" style={resize.tableStyle}>
              <caption className="sr-only">명단에 더할 사람</caption>
              {/* 고르기 칸만 좁게 두고 이름·기수·부문·활동 상태는 남은 폭을 똑같이 나눈다. 값은 모두 칸 가운데에 둔다. */}
              <colgroup>
                <col className="w-12" style={{ width: resize.widthOf('check') }} />
                <col style={{ width: resize.widthOf('name') }} />
                <col style={{ width: resize.widthOf('term') }} />
                <col style={{ width: resize.widthOf('track') }} />
                <col style={{ width: resize.widthOf('status') }} />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-slate-100 text-sm font-semibold text-[#4b4d52]">
                <tr className="h-12 divide-x divide-slate-200 border-b border-slate-200">
                  {/* 첫 칸은 평소 줄 번호(명단 탭 # 열과 같은 모양), 「추가」를 누른 동안 고르기 칸이다. */}
                  <ResizableTh
                    scope="col"
                    resize={resize}
                    columnId="check"
                    label={isPicking ? '고르기' : '번호'}
                    isFixedWidth
                    className="px-3 py-4"
                  >
                    {isPicking ? (
                      <span className="sr-only">고르기</span>
                    ) : (
                      <span className="text-xs font-normal text-slate-500">#</span>
                    )}
                  </ResizableTh>
                  <ResizableTh
                    scope="col"
                    resize={resize}
                    columnId="name"
                    label="이름"
                    className="px-2 py-4 text-center"
                  />
                  <ResizableTh
                    scope="col"
                    resize={resize}
                    columnId="term"
                    label="기수"
                    className="px-2 py-4 text-center"
                  />
                  <ResizableTh
                    scope="col"
                    resize={resize}
                    columnId="track"
                    label="부문"
                    className="px-2 py-4 text-center"
                  />
                  <ResizableTh
                    scope="col"
                    resize={resize}
                    columnId="status"
                    label="활동 상태"
                    className="px-2 py-4 text-center"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {candidates.length === 0 && (
                  <tr className="h-12">
                    <td
                      colSpan={COLUMN_IDS.length}
                      className="px-3 py-4 text-center text-sm text-[#4b4d52]"
                    >
                      더할 수 있는 사람이 없습니다.
                    </td>
                  </tr>
                )}
                {candidates.map((c, index) => (
                  // 고르는 중에는 줄 어디를 눌러도 고른다. Shift를 누른 채 누르면 앞서 누른 줄까지 한꺼번에 고른다.
                  <tr
                    key={c.id}
                    onClick={isPicking ? (event) => toggleRow(index, event.shiftKey) : undefined}
                    className={`h-12 divide-x divide-slate-200 transition-colors ${isPicking ? 'cursor-pointer select-none' : ''} ${checkedIds.has(c.id) ? 'bg-slate-100/70' : 'hover:bg-slate-50'}`}
                  >
                    <td className="px-3 py-4 text-center text-sm text-[#4b4d52]">
                      {isPicking ? (
                        <input
                          type="checkbox"
                          checked={checkedIds.has(c.id)}
                          disabled={isSaving}
                          // 줄의 onClick이 고르므로 체크박스 자체 클릭은 줄로만 넘긴다(두 번 뒤집히지 않게).
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleRow(index, event.shiftKey);
                          }}
                          onChange={() => undefined}
                          aria-label={`${c.name} 고르기`}
                          className="size-4 cursor-pointer align-middle accent-slate-500"
                        />
                      ) : (
                        <span className="text-xs tabular-nums text-slate-500">{index + 1}</span>
                      )}
                    </td>
                    {/* 마지막 저장에서 거부당한 사람은 이름을 빨갛게 보인다(이유는 알림창에 나온다). */}
                    <td
                      className={`px-2 py-4 text-center text-sm font-semibold ${failedIds.has(c.id) ? 'text-red-600' : 'text-slate-900'}`}
                    >
                      <FadeOverflowText text={c.name} />
                      {failedIds.has(c.id) && <span className="sr-only">(등록 안 됨)</span>}
                    </td>
                    <td className="px-2 py-4 text-center text-sm tabular-nums text-[#4b4d52]">
                      {c.term}기
                    </td>
                    <td className="px-2 py-4 text-center text-sm text-[#4b4d52]">
                      {getTrackLabel(c.track, c.term)}
                    </td>
                    <td className="px-2 py-4 text-center text-sm text-[#4b4d52]">
                      {CLUB_MEMBER_STATUS_LABELS[c.status]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTableBox>
        </div>
      )}
    </div>
  );
}
