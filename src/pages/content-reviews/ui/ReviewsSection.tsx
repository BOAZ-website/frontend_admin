import { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';

import type { Review } from '@/entities/review/model/types';

import {
  getTrackEditLabel,
  getTrackFilterLabel,
  getTrackLabel,
  type Track,
} from '@/entities/track/model/track';

import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { alertApiError } from '@/shared/lib/alertApiError';
import { DISCARD_INPUT_MESSAGE } from '@/shared/lib/leaveGuard';
import { CreateButton } from '@/shared/ui/CreateButton';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { Pagination } from '@/shared/ui/Pagination';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { FadeScrollRow } from '@/shared/ui/FadeScrollRow';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { validateCohort } from '@/shared/lib/inputFormat';
import { FormField } from '@/shared/ui/field/FormField';
import {
  EDIT_BADGE,
  EDIT_SELECT_BUTTON,
  FIELD_INPUT,
  PILL_BTN,
  PILL_DANGER,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';

import { CONTENT_MAX, reviewText } from '../model/reviewForm';
import { useReviews } from '../model/useReviews';

export type ReviewTrack = Track;

/** 저장할 때 검사하는 칸. 위에서 아래 순서이고, 틀린 첫 칸으로 포커스를 옮긴다(칸 id는 review-<이름>). */
const REVIEW_FIELDS = ['name', 'term', 'track', 'content'] as const;
type ReviewField = (typeof REVIEW_FIELDS)[number];
type ReviewErrors = Partial<Record<ReviewField, string>>;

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

/** 편집 창 부문 목록. 입력한 수료 기수로 이름을 고른다. 후기 기수는 1 이상이라 0은 아직 입력하지 않은 값이다. */
const trackSelectOptions = (term: number): { value: ReviewTrack; label: string }[] =>
  REVIEW_TRACKS.map((track) => ({
    value: track,
    label: getTrackEditLabel(track, term || null),
  }));

/**
 * 한 쪽에 보이는 후기 수(카드 3줄). 후기 API(REV-01)는 쪽 나누기 없이 전체를 주므로 화면에서 나눈다.
 */
const PAGE_SIZE = 9;

export function ReviewsSection() {
  const { reviews, error, isLoading, reload, findDuplicate, create, update, remove } = useReviews();
  const [selectedTrack, setSelectedTrack] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [editingReview, setEditingReview] = useState<ReviewDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  // 창을 열 때 넣은 값. 닫을 때 바뀐 내용이 있는지 비교한다.
  const openedDraft = useRef<ReviewDraft | null>(null);
  // 요청이 끝날 때까지 버튼을 잠가 같은 등록·삭제가 두 번 가지 않게 한다(R7-8).
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<ReviewErrors>({});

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
  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / PAGE_SIZE));
  // 마지막 쪽의 마지막 후기를 지워 쪽이 줄었으면 마지막 쪽으로 옮긴다(아카이빙과 같음).
  // 읽기에 실패하면 목록이 비어 쪽 수가 1이 되므로, 그때는 보던 쪽을 그대로 둔다(아카이빙과 같음).
  if (!error && page > totalPages) setPage(totalPages);
  const pageReviews = filteredReviews.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  /** 거르는 조건을 바꾸면 첫 쪽부터 본다. */
  const filterBy = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  /** 한 칸을 고치면 그 칸의 오류만 지운다. */
  const clearError = (field: ReviewField) => setErrors((prev) => ({ ...prev, [field]: undefined }));

  function openEditor(draft: ReviewDraft) {
    openedDraft.current = draft;
    setEditingReview(draft);
  }

  function handleClose() {
    // 저장 중에 닫고 다른 후기를 열면, 끝난 요청이 새로 연 창을 닫아 버린다(아카이빙과 같음).
    if (isSaving) return;
    const isChanged = JSON.stringify(editingReview) !== JSON.stringify(openedDraft.current);
    if (isChanged && !window.confirm(DISCARD_INPUT_MESSAGE)) return;
    setEditingReview(null);
  }

  function handleAddNew() {
    setErrors({});
    setIsNew(true);
    openEditor({
      id: 0,
      name: '',
      // 기수·부문은 비워 두고 시작한다. 기수가 비어 있으면 부문 목록은 지금 이름(AI)으로 보인다.
      track: '',
      term: 0,
      content: '',
    });
  }

  function handleEdit({ id, name, track, term, content }: Review) {
    setErrors({});
    setIsNew(false);
    // 200자를 넘게 저장된 글은 앞 200자만 보여 주고, 저장하면 그 뒤는 지워진다.
    openEditor({ id, name, track, term, content: content.slice(0, CONTENT_MAX) });
  }

  async function handleSave() {
    if (!editingReview) {
      return;
    }
    const { track } = editingReview;
    const found: ReviewErrors = {};
    if (!editingReview.name.trim()) found.name = '이름을 입력해 주세요.';
    const termError = validateCohort(String(editingReview.term));
    if (termError) found.term = termError;
    if (!track) found.track = '부문을 선택해 주세요.';
    if (!editingReview.content.trim()) found.content = '후기 내용을 입력해 주세요.';
    setErrors(found);
    const firstInvalid = REVIEW_FIELDS.find((field) => found[field]);
    if (firstInvalid || !track) {
      if (firstInvalid) document.getElementById(`review-${firstInvalid}`)?.focus();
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
    // 쪽 넘김(mt-auto)이 카드 수와 상관없이 화면 맨 아래에 오도록 본문 높이를 채운다(아카이빙과 같음).
    <div className="flex min-h-full flex-col space-y-4">
      {/* ─── Top Filter Bar ─── */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text="수료자 후기" />
        </h2>
        <CreateButton label="후기 등록" onClick={handleAddNew} />
      </div>

      <div className="flex justify-end">
        <FadeScrollRow label="목록 필터" className="flex items-center gap-2">
          <FilterDropdown<string>
            ariaLabel="트랙 필터"
            title="전체 트랙"
            value={selectedTrack}
            options={TRACK_FILTER_OPTIONS}
            onChange={filterBy(setSelectedTrack)}
          />

          <SearchInput
            ariaLabel="작성자·후기 내용 검색"
            value={searchQuery}
            onChange={filterBy(setSearchQuery)}
          />
        </FadeScrollRow>
      </div>

      {error && (
        <LoadFailureNotice
          failure={toLoadFailure(error)}
          onRetry={reload}
          isRetrying={isLoading}
          title="후기를 불러오지 못했습니다."
        />
      )}

      {/* ─── Review Cards Grid ─── */}
      <div className="grid auto-rows-fr grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {pageReviews.map((review) => (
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

      {/* 불러오는 중이거나 읽지 못하면 목록이 비어 있어 쪽 넘김을 보이지 않는다. */}
      {reviews.length > 0 && <Pagination page={page} totalPages={totalPages} onChange={setPage} />}

      {/* ─── Modal: Edit / Add Review ─── */}
      {editingReview && (
        <Dialog
          title={isNew ? '새 수료자 후기 등록' : '수료자 후기 수정'}
          onClose={handleClose}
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
                onClick={handleClose}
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
          <fieldset disabled={isSaving} className="min-w-0 space-y-1 border-0 p-0 text-xs">
            <div className="grid grid-cols-2 gap-x-3">
              <FormField
                label="이름"
                isRequired
                inputId="review-name"
                error={errors.name}
                errorId="review-name-error"
              >
                <input
                  id="review-name"
                  value={editingReview.name}
                  onChange={(e) => {
                    setEditingReview((prev) =>
                      // 한글 조합 중에는 브라우저가 maxLength를 지키지 않아 직접 자른다(FAQ와 같음).
                      prev ? { ...prev, name: e.target.value.slice(0, NAME_MAX) } : null,
                    );
                    clearError('name');
                  }}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby="review-name-error"
                  maxLength={NAME_MAX}
                  placeholder="이름 입력"
                  className={`${FIELD_INPUT} ${errors.name ? 'border-red-600!' : ''}`}
                />
              </FormField>
              <FormField
                label="기수"
                isRequired
                inputId="review-term"
                error={errors.term}
                errorId="review-term-error"
              >
                <input
                  id="review-term"
                  // type="number"의 위아래 화살표를 없애려고 글자 입력칸을 쓴다(아카이빙과 같음).
                  type="text"
                  inputMode="numeric"
                  value={editingReview.term || ''}
                  onChange={(e) => {
                    setEditingReview((prev) =>
                      prev ? { ...prev, term: Number(e.target.value.replace(/\D/g, '')) } : null,
                    );
                    clearError('term');
                  }}
                  aria-invalid={Boolean(errors.term)}
                  aria-describedby="review-term-error"
                  placeholder="기수 입력"
                  className={`${FIELD_INPUT} ${errors.term ? 'border-red-600!' : ''}`}
                />
              </FormField>
            </div>

            <FormField label="부문" isRequired error={errors.track} errorId="review-track-error">
              <SelectDropdown<ReviewTrack | ''>
                id="review-track"
                ariaLabel="부문"
                placeholder="부문 선택"
                isInvalid={Boolean(errors.track)}
                errorId="review-track-error"
                value={editingReview.track}
                options={trackSelectOptions(editingReview.term)}
                onChange={(track) => {
                  setEditingReview((prev) => (prev ? { ...prev, track } : null));
                  clearError('track');
                }}
                disabled={isSaving}
                buttonClassName={`${EDIT_SELECT_BUTTON} ${editingReview.track ? 'text-slate-900!' : 'text-slate-500!'} ${errors.track ? 'border-red-600!' : ''}`}
              />
            </FormField>

            <FormField
              label="후기 내용"
              isRequired
              inputId="review-content"
              error={
                errors.content ??
                (contentLength >= CONTENT_MAX
                  ? `후기 내용은 ${CONTENT_MAX}자까지 입력할 수 있습니다.`
                  : undefined)
              }
              errorId="review-content-error"
            >
              <textarea
                id="review-content"
                value={editingReview.content}
                onChange={(e) => {
                  setEditingReview((prev) =>
                    prev ? { ...prev, content: e.target.value.slice(0, CONTENT_MAX) } : null,
                  );
                  clearError('content');
                }}
                maxLength={CONTENT_MAX}
                aria-invalid={Boolean(errors.content)}
                aria-describedby="review-content-error"
                placeholder="후기 입력"
                rows={5}
                className={`block w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none transition-colors placeholder:text-slate-500 hover:border-slate-300 ${errors.content ? 'border-red-600!' : ''}`}
              />
            </FormField>
          </fieldset>
        </Dialog>
      )}
    </div>
  );
}
