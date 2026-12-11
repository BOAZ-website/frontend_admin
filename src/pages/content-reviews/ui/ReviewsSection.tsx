import { useState } from 'react';
import { Pencil } from 'lucide-react';

import type { Review } from '@/entities/review/model/types';

import {
  getTrackEditLabel,
  getTrackFilterLabel,
  getTrackLabel,
  type Track,
} from '@/entities/track/model/track';

import { alertApiError } from '@/shared/lib/alertApiError';
import { CreateButton } from '@/shared/ui/CreateButton';
import { DataLoadFailedNotice } from '@/shared/ui/DataLoadFailedNotice';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { FormField } from '@/shared/ui/field/FormField';
import {
  EDIT_BADGE,
  EDIT_SELECT_BUTTON,
  FIELD_INPUT,
  PILL_BTN,
  PILL_DANGER,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';

import { CONTENT_MAX, nextContent, reviewText } from '../model/reviewForm';
import { useReviews } from '../model/useReviews';

export type ReviewTrack = Track;

/** 편집 창 값. 새 후기는 id가 0이고, 부문을 고르기 전이라 빈 값('')일 수 있다. */
type ReviewDraft = Omit<Review, 'track' | 'image_url'> & { track: ReviewTrack | '' };

/** 공식 사이트 후기 카드처럼 성만 보이고 나머지 글자는 *로 가린다. 예: 김민지 → 김** */
// shortcut: 백엔드에 글자 수 검사(@Size)가 없어 화면에서만 막는다. 백엔드·공식 사이트와 값을 정하면 맞춘다.
const NAME_MAX = 20;

const maskName = (name: string) => name.slice(0, 1) + '*'.repeat(Math.max(name.length - 1, 0));

const REVIEW_TRACKS = ['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const;

/** 여러 기수의 후기를 함께 거르므로 분석은 기수와 상관없이 "AI"다. */
const TRACK_FILTER_OPTIONS = [
  { value: 'ALL', label: '전체 트랙' },
  ...REVIEW_TRACKS.map((track) => ({ value: track, label: getTrackFilterLabel(track) })),
];

/** 수정 창의 트랙 선택지. 입력한 수료 기수로 이름을 고른다. */
/** 편집 창 부문 목록. 후기 기수는 1 이상이라 0은 아직 입력하지 않은 값이다. */
const trackSelectOptions = (term: number): { value: ReviewTrack; label: string }[] =>
  REVIEW_TRACKS.map((track) => ({
    value: track,
    label: getTrackEditLabel(track, term || null),
  }));

export function ReviewsSection() {
  const { reviews, error, reload, findDuplicate, create, update, remove } = useReviews();
  const [selectedTrack, setSelectedTrack] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingReview, setEditingReview] = useState<ReviewDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  // 요청이 끝날 때까지 버튼을 잠가 같은 등록·삭제가 두 번 가지 않게 한다(R7-8).
  const [isSaving, setIsSaving] = useState(false);

  const filteredReviews = reviews.filter((r) => {
    if (selectedTrack !== 'ALL' && r.track !== selectedTrack) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return r.name.toLowerCase().includes(q) || r.content.toLowerCase().includes(q);
    }
    return true;
  });

  function handleAddNew() {
    setIsNew(true);
    setEditingReview({
      id: 0,
      name: '',
      // 기수·부문은 비워 두고 시작한다. 기수가 비어 있으면 부문 목록은 지금 이름(AI)으로 보인다.
      track: '',
      term: 0,
      content: '',
    });
  }

  function handleEdit({ id, name, track, term, content }: Review) {
    setIsNew(false);
    setEditingReview({ id, name, track, term, content });
  }

  async function handleSave() {
    if (!editingReview) {
      return;
    }
    const { track } = editingReview;
    if (
      !editingReview.name.trim() ||
      !Number.isSafeInteger(editingReview.term) ||
      editingReview.term < 1 ||
      !track ||
      !editingReview.content.trim()
    ) {
      alert('이름, 기수, 부문, 후기 내용을 모두 입력해 주세요.');
      return;
    }
    if (editingReview.content.length > CONTENT_MAX) {
      alert(`후기 내용을 ${CONTENT_MAX}자 이하로 줄여 주세요.`);
      return;
    }
    const request = {
      name: editingReview.name.trim(),
      track,
      term: editingReview.term,
      content: editingReview.content,
    };
    setIsSaving(true);
    try {
      if (isNew) {
        const same = await findDuplicate(request.name, request.term);
        if (
          same &&
          !window.confirm(
            `같은 이름·기수의 후기가 이미 있습니다.\n\n${reviewText(same)}\n\n그래도 등록할까요?`,
          )
        ) {
          return;
        }
        await create(request);
      } else {
        await update(editingReview.id, request);
      }
      setEditingReview(null);
    } catch (error) {
      alertApiError(error);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(id: number) {
    const target = reviews.find((review) => review.id === id);
    if (
      !target ||
      !window.confirm(
        `이 수료자 후기를 삭제할까요? 삭제하면 되돌릴 수 없습니다.\n\n${reviewText(target)}`,
      )
    ) {
      return;
    }
    setIsSaving(true);
    try {
      await remove(id);
      setEditingReview(null);
    } catch (error) {
      alertApiError(error);
    } finally {
      setIsSaving(false);
    }
  }

  const contentLength = editingReview?.content.length ?? 0;

  return (
    <div className="space-y-4">
      {/* ─── Top Filter Bar ─── */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">수료자 후기</h2>
        <CreateButton label="후기 등록" onClick={handleAddNew} />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <FilterDropdown<string>
            ariaLabel="트랙 필터"
            title="전체 트랙"
            value={selectedTrack}
            options={TRACK_FILTER_OPTIONS}
            onChange={setSelectedTrack}
          />

          <SearchInput
            ariaLabel="작성자·후기 내용 검색"
            value={searchQuery}
            onChange={setSearchQuery}
          />
        </div>
      </div>

      {error && <DataLoadFailedNotice onRetry={reload} />}

      {/* ─── Review Cards Grid ─── */}
      <div className="grid auto-rows-fr grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filteredReviews.map((review) => (
          <button
            type="button"
            key={review.id}
            onClick={() => handleEdit(review)}
            aria-label={`${review.name} ${review.term}기 ${getTrackLabel(review.track, review.term)} 후기 수정`}
            aria-describedby={`review-content-${review.id}`}
            className="group relative flex cursor-pointer flex-col rounded-md border border-slate-200 bg-white p-4 text-left transition-all hover:border-slate-300"
          >
            <span aria-hidden="true" className={EDIT_BADGE}>
              <Pencil size={14} strokeWidth={2} />
            </span>
            {/* 버튼 안에는 글자 요소만 둘 수 있어 div·p 대신 block span을 쓴다. */}
            <span className="block space-y-2">
              <span className="flex items-baseline gap-2">
                <span className="text-base font-semibold text-slate-900">
                  {maskName(review.name)}
                </span>
                <span className="text-sm font-semibold text-slate-500">
                  {review.term}기 {getTrackLabel(review.track, review.term)}
                </span>
              </span>
              <span
                id={`review-content-${review.id}`}
                className="block whitespace-pre-line text-sm leading-relaxed text-slate-600"
              >
                {review.content}
              </span>
            </span>
          </button>
        ))}
      </div>

      {/* ─── Modal: Edit / Add Review ─── */}
      {editingReview && (
        <Dialog
          title={isNew ? '새 수료자 후기 등록' : '수료자 후기 수정'}
          // 저장 중에 닫고 다른 후기를 열면, 끝난 요청이 새로 연 창을 닫아 버린다(아카이빙과 같음).
          onClose={() => !isSaving && setEditingReview(null)}
          closeLabel="편집 창 닫기"
          width="lg"
          footer={
            <>
              {!isNew && (
                <button
                  type="button"
                  onClick={() => void handleDelete(editingReview.id)}
                  disabled={isSaving}
                  className={`mr-auto ${PILL_DANGER}`}
                >
                  삭제
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingReview(null)}
                disabled={isSaving}
                className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving}
                className={PILL_OUTLINE}
              >
                {isNew ? '등록' : '저장'}
              </button>
            </>
          }
        >
          <div className="space-y-1 text-xs">
            <div className="grid grid-cols-2 gap-x-3">
              <FormField label="이름" isRequired inputId="review-name">
                <input
                  id="review-name"
                  value={editingReview.name}
                  onChange={(e) =>
                    setEditingReview((prev) =>
                      // 한글 조합 중에는 브라우저가 maxLength를 지키지 않아 직접 자른다(FAQ와 같음).
                      prev ? { ...prev, name: e.target.value.slice(0, NAME_MAX) } : null,
                    )
                  }
                  maxLength={NAME_MAX}
                  placeholder="이름 입력"
                  className={FIELD_INPUT}
                />
              </FormField>
              <FormField label="기수" isRequired inputId="review-term">
                <input
                  id="review-term"
                  // type="number"의 위아래 화살표를 없애려고 글자 입력칸을 쓴다(아카이빙과 같음).
                  type="text"
                  inputMode="numeric"
                  value={editingReview.term || ''}
                  onChange={(e) =>
                    setEditingReview((prev) =>
                      prev ? { ...prev, term: Number(e.target.value.replace(/\D/g, '')) } : null,
                    )
                  }
                  placeholder="기수 입력"
                  className={FIELD_INPUT}
                />
              </FormField>
            </div>

            <FormField label="부문" isRequired>
              <SelectDropdown<ReviewTrack | ''>
                ariaLabel="부문"
                placeholder="부문 선택"
                value={editingReview.track}
                options={trackSelectOptions(editingReview.term)}
                onChange={(track) => setEditingReview((prev) => (prev ? { ...prev, track } : null))}
                buttonClassName={`${EDIT_SELECT_BUTTON} ${editingReview.track ? 'text-slate-900!' : 'text-slate-500!'}`}
              />
            </FormField>

            <FormField
              label="후기 내용"
              isRequired
              inputId="review-content"
              error={
                contentLength >= CONTENT_MAX
                  ? `후기 내용은 ${CONTENT_MAX}자까지 입력할 수 있습니다.${contentLength > CONTENT_MAX ? ` (지금 ${contentLength}자)` : ''}`
                  : undefined
              }
              errorId="review-content-error"
            >
              <textarea
                id="review-content"
                value={editingReview.content}
                onChange={(e) =>
                  setEditingReview((prev) =>
                    prev ? { ...prev, content: nextContent(prev.content, e.target.value) } : null,
                  )
                }
                maxLength={CONTENT_MAX}
                aria-describedby={contentLength >= CONTENT_MAX ? 'review-content-error' : undefined}
                placeholder="후기 입력"
                rows={5}
                // 200자를 넘게 저장된 글은 줄여야 저장할 수 있어 빨간 테두리로 알린다. 포커스 테두리(!important)보다 앞서도록 !를 붙인다.
                className={`block w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none transition-colors placeholder:text-slate-500 hover:border-slate-300 ${contentLength > CONTENT_MAX ? 'border-red-600!' : ''}`}
              />
            </FormField>
          </div>
        </Dialog>
      )}
    </div>
  );
}
