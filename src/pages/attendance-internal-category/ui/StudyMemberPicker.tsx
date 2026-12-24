import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

import {
  addMembers,
  filterUsers,
  toggleMember,
  type MemberSelection,
} from '@/entities/user/model/lib';
import type { UserProfile } from '@/entities/user/model/types';
import {
  type Track,
  trackLabelOf,
  getTrackFilterLabel,
  getTrackLabel,
} from '@/entities/track/model/track';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';

interface StudyMemberPickerProps {
  value: MemberSelection;
  onChange: (next: MemberSelection) => void;
  /** 거를 때 쓰는 부문 목록(반기 API 응답). */
  trackOptions: readonly Track[];
  /** 고를 수 있는 회원: 이 반기 명단(ATT-18). 읽는 중이면 null. */
  candidates: readonly UserProfile[] | null;
  /** 명단을 읽지 못했는지. */
  hasLoadError: boolean;
  /** 표 위 제목. 없으면 '스터디원 *'. */
  label?: string;
  selectTermMembers?: boolean;
  showSelectAll?: boolean;
  /** 저장된 팀원을 필터 결과의 맨 위에 둔다. */
  savedMemberIds?: ReadonlySet<number>;
  /** 후보 표 높이 클래스. 기본 h-96. */
  tableHeightClass?: string;
}

const ALL = 'all';
const FILTER_BUTTON = 'h-[30px] min-w-[6.5rem] whitespace-nowrap text-left';
// 반기 명단 표와 같은 모양: 칸마다 세로 줄로 나누고 글자를 가운데에 둔다.
const ROW_GRID =
  'grid grid-cols-[2.5rem_3.5rem_repeat(2,minmax(0,1fr))] items-stretch divide-x divide-slate-200 text-center [&>*]:flex [&>*]:min-w-0 [&>*]:items-center [&>*]:justify-center [&>*]:px-2 [&>*]:py-2';

/**
 * 기수·부문 드롭다운과 이름으로 반기 명단을 걸러 스터디원을 고른다.
 * 고른 사람과 스터디장은 SelectedStudyMembers 표에서 본다.
 */
export function StudyMemberPicker({
  value,
  onChange,
  trackOptions,
  candidates: rosterCandidates,
  hasLoadError,
  label,
  savedMemberIds,
  selectTermMembers = false,
  showSelectAll = false,
  tableHeightClass = 'h-96',
}: StudyMemberPickerProps) {
  const status = hasLoadError ? 'error' : rosterCandidates === null ? 'loading' : 'ready';
  const [term, setTerm] = useState<number | null>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [keyword, setKeyword] = useState('');

  const candidates = useMemo(() => rosterCandidates ?? [], [rosterCandidates]);
  const availableTerms = useMemo(
    () => [...new Set(candidates.map((user) => user.term))].sort((a, b) => b - a),
    [candidates],
  );
  const filtered = useMemo(
    () =>
      filterUsers(candidates, {
        terms: term === null ? [] : [term],
        tracks: track === null ? [] : [track],
        keyword,
      }).sort(
        (a, b) =>
          Number(savedMemberIds?.has(b.id) ?? false) - Number(savedMemberIds?.has(a.id) ?? false),
      ),
    [candidates, term, track, keyword, savedMemberIds],
  );
  const memberIds = useMemo(() => new Set(value.members.map((m) => m.id)), [value.members]);

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((user) => memberIds.has(user.id));

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-500">
          {label ?? (
            <>
              스터디원 <span className="text-slate-400">*</span>
            </>
          )}
        </span>
      </div>

      <div className="space-y-2">
        {/* 반기 명단 표의 필터 줄(부문·기수 드롭다운 + 이름 검색)을 줄인 모양이다. */}
        <div className="flex items-center justify-end gap-1.5">
          <SelectDropdown
            ariaLabel="부문 필터"
            value={track ?? ALL}
            options={[
              { value: ALL, label: '전체 부문' },
              ...trackOptions.map((option) => ({
                value: option,
                label: term === null ? getTrackFilterLabel(option) : getTrackLabel(option, term),
              })),
            ]}
            onChange={(next) => setTrack(next === ALL ? null : (next as Track))}
            isTextRegular
            buttonClassName={FILTER_BUTTON}
          />
          <SelectDropdown
            ariaLabel="기수 필터"
            value={term === null ? ALL : String(term)}
            options={[
              { value: ALL, label: '전체 기수' },
              ...availableTerms.map((option) => ({
                value: String(option),
                label: `${option}기`,
              })),
            ]}
            onChange={(next) => {
              const nextTerm = next === ALL ? null : Number(next);
              setTerm(nextTerm);
              if (selectTermMembers && nextTerm !== null) {
                onChange(
                  addMembers(
                    value,
                    filterUsers(candidates, {
                      terms: [nextTerm],
                      tracks: track === null ? [] : [track],
                      keyword: '',
                    }),
                  ),
                );
              }
            }}
            isTextRegular
            buttonClassName={FILTER_BUTTON}
          />
          <div className="relative w-40 min-w-0">
            <Search
              size={12}
              aria-hidden="true"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              aria-label="이름"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="이름"
              className="h-[30px] w-full rounded-sm border border-slate-200 bg-white pl-7 pr-2.5 text-xs font-normal text-slate-800 shadow-2xs outline-none transition-colors placeholder:text-slate-500 hover:border-slate-300 focus:border-slate-400"
            />
          </div>
        </div>

        <div
          role="table"
          aria-label="스터디원 후보"
          className={`${tableHeightClass} overflow-y-auto rounded-md border border-slate-200 bg-white`}
        >
          <div
            role="row"
            className={`${ROW_GRID} sticky top-0 z-[1] border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600`}
          >
            <span role="columnheader" aria-label="선택">
              {showSelectAll && (
                <input
                  type="checkbox"
                  aria-label="표에 보이는 회원 전체 선택"
                  checked={allVisibleSelected}
                  disabled={filtered.length === 0}
                  onChange={() =>
                    onChange(
                      allVisibleSelected
                        ? filtered.reduce((selection, user) => toggleMember(selection, user), value)
                        : addMembers(value, filtered),
                    )
                  }
                  className="size-4 accent-slate-500"
                />
              )}
            </span>
            <span role="columnheader">기수</span>
            <span role="columnheader">이름</span>
            <span role="columnheader">부문</span>
          </div>

          {status === 'loading' && (
            <p className="px-3 py-3 text-center text-slate-500">회원 목록을 불러오는 중...</p>
          )}
          {status === 'error' && (
            <p className="px-3 py-3 text-center text-red-600">회원 목록을 불러오지 못했습니다.</p>
          )}
          {status === 'ready' && filtered.length === 0 && (
            <p className="px-3 py-3 text-center text-slate-500">조건에 맞는 회원이 없습니다.</p>
          )}
          {filtered.map((user) => {
            const isMember = memberIds.has(user.id);
            return (
              <div
                key={user.id}
                role="row"
                onClick={() => onChange(toggleMember(value, user))}
                className={`${ROW_GRID} cursor-pointer border-b border-slate-200 text-slate-700 transition-colors last:border-b-0 ${
                  isMember ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <span role="cell">
                  <input
                    type="checkbox"
                    checked={isMember}
                    // 줄의 onClick이 고르므로 체크박스 자체 클릭은 줄로 넘기지 않는다(두 번 뒤집히지 않게).
                    onClick={(event) => {
                      event.stopPropagation();
                      onChange(toggleMember(value, user));
                    }}
                    onChange={() => undefined}
                    aria-label={`${user.name} 선택`}
                    className="size-4 cursor-pointer accent-slate-500 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
                  />
                </span>
                <span role="cell">{user.term}</span>
                <span role="cell" className="font-bold text-slate-800">
                  <FadeOverflowText text={user.name} />
                </span>
                <span role="cell">{trackLabelOf(user.track, user.term)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
