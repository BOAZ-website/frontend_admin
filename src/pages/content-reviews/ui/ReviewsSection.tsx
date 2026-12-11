import { useState } from 'react';
import { Edit3 } from 'lucide-react';
import { TrashIcon } from '@/shared/ui/TrashIcon';

import { getTrackFilterLabel, getTrackFullLabel, type Track } from '@/entities/track/model/track';
import { TRACK_IMAGE } from '@/entities/user/model/trackImage';

import { CreateButton } from '@/shared/ui/CreateButton';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import {
  DIALOG_CANCEL_BTN,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_PRIMARY_BTN,
} from '@/shared/ui/dialog/dialogStyles';
import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { ICON_BTN } from '@/shared/ui/systemStyles';

export type ReviewTrack = Track;

export interface ReviewItem {
  id: string;
  name: string;
  track: ReviewTrack;
  term: number;
  content: string;
  imageUrl?: string;
  createdAt: string;
}

const SAMPLE_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
];

const INITIAL_REVIEWS: ReviewItem[] = [
  {
    id: 'rev1',
    name: '김민지',
    track: 'ANALYSIS',
    term: 20,
    content:
      'BOAZ 활동을 통해 단순한 데이터 분석을 넘어 비즈니스 임팩트를 내는 머신러닝 파이프라인을 구축해 볼 수 있었습니다. 현업 멘토님들의 피드백과 동료들과의 밤샘 프로젝트가 큰 성장의 밑거름이 되었습니다.',
    imageUrl: SAMPLE_AVATARS[0],
    createdAt: '2026-02-15',
  },
  {
    id: 'rev2',
    name: '이준혁',
    track: 'ENGINEERING',
    term: 20,
    content:
      '대용량 스트리밍 데이터를 다루는 Kafka & Spark 파이프라인을 직접 구축하고 Kubernetes 상에 배포하는 실무 경험을 쌓았습니다. 데이터 엔지니어로서의 기초를 단단히 다질 수 있었던 최고의 동아리입니다.',
    imageUrl: SAMPLE_AVATARS[1],
    createdAt: '2026-02-18',
  },
  {
    id: 'rev3',
    name: '박수진',
    track: 'VISUALIZATION',
    term: 19,
    content:
      'D3.js와 인터랙티브 웹 시각화 프로젝트를 진행하며 데이터 저널리즘과 정보 디자인에 대한 깊은 인사이트를 얻었습니다. 컨퍼런스에서 많은 사람들에게 시각화 결과물을 선보인 경험은 잊지 못할 것입니다.',
    imageUrl: SAMPLE_AVATARS[2],
    createdAt: '2025-08-20',
  },
];

const REVIEW_TRACKS = ['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const;

/** 여러 기수의 후기를 함께 거르므로 분석은 기수와 상관없이 "AI"다. */
const TRACK_FILTER_OPTIONS = [
  { value: 'ALL', label: '전체 트랙' },
  ...REVIEW_TRACKS.map((track) => ({ value: track, label: getTrackFilterLabel(track) })),
];

/** 수정 창의 트랙 선택지. 입력한 수료 기수로 이름을 고른다. */
const trackSelectOptions = (term: number): { value: ReviewTrack; label: string }[] =>
  REVIEW_TRACKS.map((track) => ({
    value: track,
    label: getTrackFullLabel(track, term),
  }));

export function ReviewsSection() {
  const [reviews, setReviews] = useState<ReviewItem[]>(INITIAL_REVIEWS);
  const [selectedTrack, setSelectedTrack] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingReview, setEditingReview] = useState<ReviewItem | null>(null);
  const [isNew, setIsNew] = useState(false);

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
      id: 'rev_' + Date.now(),
      name: '',
      track: 'ANALYSIS',
      term: 21,
      content: '',
      imageUrl: SAMPLE_AVATARS[Math.floor(Math.random() * SAMPLE_AVATARS.length)],
      createdAt: new Date().toISOString().slice(0, 10),
    });
  }

  function handleEdit(review: ReviewItem) {
    setIsNew(false);
    setEditingReview({ ...review });
  }

  function handleSave() {
    if (!editingReview) {
      return;
    }
    if (!editingReview.name.trim() || !editingReview.content.trim()) {
      alert('작성자 이름과 후기 내용을 모두 입력해 주세요.');
      return;
    }
    if (isNew) {
      setReviews((prev) => [editingReview, ...prev]);
    } else {
      setReviews((prev) => prev.map((r) => (r.id === editingReview.id ? editingReview : r)));
    }
    setEditingReview(null);
  }

  function handleDelete(id: string) {
    if (confirm('정말 이 수료자 후기를 삭제하시겠습니까?')) {
      setReviews((prev) => prev.filter((r) => r.id !== id));
      if (editingReview?.id === id) {
        setEditingReview(null);
      }
    }
  }

  return (
    <div className="space-y-4">
      {/* ─── Top Filter Bar ─── */}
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

        <CreateButton label="새 후기 등록" onClick={handleAddNew} />
      </div>

      {/* ─── Review Cards Grid ─── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredReviews.map((review) => (
          <div
            key={review.id}
            className="rounded-md border border-slate-200 bg-white p-5 flex flex-col justify-between space-y-4 hover:border-slate-300 transition-all group"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img
                    src={TRACK_IMAGE[review.track]}
                    alt=""
                    className="size-9 shrink-0 rounded-full border border-slate-200 bg-white object-contain p-1.5"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <span>{review.name}</span>
                      <span className="text-xs text-slate-500 font-mono font-normal">
                        ({review.term}기)
                      </span>
                    </p>
                    <span className="text-xs text-slate-500 font-normal">
                      {getTrackFullLabel(review.track, review.term)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => handleEdit(review)} className={ICON_BTN} title="수정">
                    <Edit3 size={13} />
                  </button>
                  <button onClick={() => handleDelete(review.id)} className={ICON_BTN} title="삭제">
                    <TrashIcon size={13} />
                  </button>
                </div>
              </div>

              <div className="relative pl-3 border-l-2 border-slate-200">
                <p className="text-xs text-slate-600 leading-relaxed line-clamp-4">
                  &quot;{review.content}&quot;
                </p>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-2 text-right text-xs text-slate-500 font-mono">
              {review.createdAt}
            </div>
          </div>
        ))}
      </div>

      {/* ─── Modal: Edit / Add Review ─── */}
      {editingReview && (
        <Dialog
          title={isNew ? '새 수료자 후기 등록' : '수료자 후기 수정'}
          onClose={() => setEditingReview(null)}
          width="lg"
          footer={
            <>
              <button
                type="button"
                onClick={() => setEditingReview(null)}
                className={DIALOG_CANCEL_BTN}
              >
                취소
              </button>
              <button type="button" onClick={handleSave} className={DIALOG_PRIMARY_BTN}>
                저장
              </button>
            </>
          }
        >
          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={DIALOG_LABEL}>
                  작성자 이름 *
                  <input
                    value={editingReview.name}
                    onChange={(e) =>
                      setEditingReview((prev) => (prev ? { ...prev, name: e.target.value } : null))
                    }
                    placeholder="예: 홍길동"
                    className={DIALOG_INPUT}
                  />
                </label>
              </div>
              <div>
                <label className={DIALOG_LABEL}>
                  수료 기수 *
                  <input
                    type="number"
                    value={editingReview.term}
                    onChange={(e) =>
                      setEditingReview((prev) =>
                        prev ? { ...prev, term: Number(e.target.value) } : null,
                      )
                    }
                    className={`${DIALOG_INPUT} font-mono`}
                  />
                </label>
              </div>
            </div>

            <div>
              <span className={`${DIALOG_LABEL} mb-1`}>트랙 *</span>
              <SelectDropdown<ReviewTrack>
                ariaLabel="트랙"
                value={editingReview.track}
                options={trackSelectOptions(editingReview.term)}
                onChange={(track) => setEditingReview((prev) => (prev ? { ...prev, track } : null))}
                buttonClassName="h-9 w-full text-left"
              />
            </div>

            <div>
              <label className={DIALOG_LABEL}>
                프로필 이미지 URL (imageUrl, 선택)
                <div className="flex gap-2 items-center">
                  <input
                    value={editingReview.imageUrl ?? ''}
                    onChange={(e) =>
                      setEditingReview((prev) =>
                        prev ? { ...prev, imageUrl: e.target.value } : null,
                      )
                    }
                    placeholder="https://..."
                    className={`${DIALOG_INPUT} flex-1 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setEditingReview((prev) =>
                        prev
                          ? {
                              ...prev,
                              imageUrl:
                                SAMPLE_AVATARS[Math.floor(Math.random() * SAMPLE_AVATARS.length)],
                            }
                          : null,
                      )
                    }
                    className={`${DIALOG_CANCEL_BTN} shrink-0`}
                  >
                    샘플 이미지
                  </button>
                </div>
              </label>
            </div>

            <div>
              <label className={DIALOG_LABEL}>
                후기 내용 *
                <textarea
                  value={editingReview.content}
                  onChange={(e) =>
                    setEditingReview((prev) => (prev ? { ...prev, content: e.target.value } : null))
                  }
                  placeholder="활동 소감 및 성장 경험을 작성하세요."
                  rows={4}
                  className="mt-1 block w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none transition-colors hover:border-slate-300 focus:border-slate-400"
                />
              </label>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
