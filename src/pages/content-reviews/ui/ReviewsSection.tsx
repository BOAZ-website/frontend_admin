import { useState } from 'react';
import { Pencil } from 'lucide-react';

import {
  getTrackEditLabel,
  getTrackFilterLabel,
  getTrackLabel,
  type Track,
} from '@/entities/track/model/track';

import { CreateButton } from '@/shared/ui/CreateButton';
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

export type ReviewTrack = Track;

/** 편집 창 값. 새 후기는 부문을 고르기 전이라 빈 값('')일 수 있다. */
type ReviewDraft = Omit<ReviewItem, 'track'> & { track: ReviewTrack | '' };

export interface ReviewItem {
  id: string;
  name: string;
  track: ReviewTrack;
  term: number;
  content: string;
}

/** 공식 사이트 후기 카드처럼 성만 보이고 나머지 글자는 *로 가린다. 예: 김민지 → 김** */
// shortcut: 백엔드에 글자 수 검사(@Size)가 없어 화면에서만 막는다. 백엔드·공식 사이트와 값을 정하면 맞춘다.
const NAME_MAX = 20;
// 공식 사이트 후기 카드는 높이가 208px로 고정이고 넘친 글을 자르지 않는다.
// 가장 넓은 화면(본문 폭 약 398px)에서 띄어쓰기가 있는 보통 문장이 카드 안 6줄(약 211자)에 들어가는 길이.
const CONTENT_MAX = 200;

const maskName = (name: string) => name.slice(0, 1) + '*'.repeat(Math.max(name.length - 1, 0));

const INITIAL_REVIEWS: ReviewItem[] = [
  {
    id: 'rev1',
    name: '김민지',
    track: 'ANALYSIS',
    term: 20,
    content:
      'BOAZ 활동을 통해 단순한 데이터 분석을 넘어 비즈니스 임팩트를 내는 머신러닝 파이프라인을 구축해 볼 수 있었습니다. 현업 멘토님들의 피드백과 동료들과의 밤샘 프로젝트가 큰 성장의 밑거름이 되었습니다.',
  },
  {
    id: 'rev2',
    name: '이준혁',
    track: 'ENGINEERING',
    term: 20,
    content:
      '대용량 스트리밍 데이터를 다루는 Kafka & Spark 파이프라인을 직접 구축하고 Kubernetes 상에 배포하는 실무 경험을 쌓았습니다. 데이터 엔지니어로서의 기초를 단단히 다질 수 있었던 최고의 동아리입니다.',
  },
  {
    id: 'rev3',
    name: '박수진',
    track: 'VISUALIZATION',
    term: 19,
    content:
      'D3.js와 인터랙티브 웹 시각화 프로젝트를 진행하며 데이터 저널리즘과 정보 디자인에 대한 깊은 인사이트를 얻었습니다. 컨퍼런스에서 많은 사람들에게 시각화 결과물을 선보인 경험은 잊지 못할 것입니다.',
  },
  {
    id: 'rev4',
    name: '정하은',
    track: 'ANALYSIS',
    term: 28,
    content:
      'AI 부문에서 LLM 기반 추천 서비스를 만들었습니다. 프롬프트 설계부터 평가 지표까지 팀원들과 직접 정해 보면서, 모델 성능보다 문제 정의가 더 중요하다는 걸 배웠습니다.',
  },
  {
    id: 'rev5',
    name: '최도윤',
    track: 'ENGINEERING',
    term: 27,
    content:
      '처음으로 Airflow로 배치 파이프라인을 운영해 봤습니다. 장애가 났을 때 로그를 따라가며 원인을 찾던 경험이 지금 회사 생활에 가장 도움이 되고 있어요.',
  },
  {
    id: 'rev6',
    name: '한서연',
    track: 'VISUALIZATION',
    term: 27,
    content: '대시보드 하나를 만들더라도 보는 사람이 무엇을 결정해야 하는지부터 생각하게 됐습니다.',
  },
  {
    id: 'rev7',
    name: '윤지호',
    track: 'ANALYSIS',
    term: 26,
    content:
      '통계 스터디와 캐글 대회를 병행하며 바쁜 한 학기를 보냈습니다. 매주 발표 준비가 쉽지 않았지만, 덕분에 분석 결과를 설명하는 힘이 많이 늘었습니다. 서로 코드를 리뷰해 주는 문화도 좋았습니다.',
  },
  {
    id: 'rev8',
    name: '오유나',
    track: 'VISUALIZATION',
    term: 25,
    content:
      'Tableau와 Figma를 함께 쓰며 공공데이터 시각화 프로젝트를 진행했습니다. 컨퍼런스에서 받은 질문들이 다음 프로젝트의 출발점이 됐어요.',
  },
  {
    id: 'rev9',
    name: '강태민',
    track: 'ENGINEERING',
    term: 28,
    content:
      'Kafka와 Spark Streaming으로 실시간 지하철 혼잡도 파이프라인을 만들었습니다. 인프라 비용까지 고민하며 설계해 본 경험은 다른 곳에서 얻기 어려웠을 것 같습니다.',
  },
];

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
  const [reviews, setReviews] = useState<ReviewItem[]>(INITIAL_REVIEWS);
  const [selectedTrack, setSelectedTrack] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingReview, setEditingReview] = useState<ReviewDraft | null>(null);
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
      // 기수·부문은 비워 두고 시작한다. 기수가 비어 있으면 부문 목록은 지금 이름(AI)으로 보인다.
      track: '',
      term: 0,
      content: '',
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
    const saved: ReviewItem = { ...editingReview, name: editingReview.name.trim(), track };
    if (isNew) {
      setReviews((prev) => [saved, ...prev]);
    } else {
      setReviews((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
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

  const isContentFull = (editingReview?.content.length ?? 0) >= CONTENT_MAX;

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
          onClose={() => setEditingReview(null)}
          closeLabel="편집 창 닫기"
          width="lg"
          footer={
            <>
              {!isNew && (
                <button
                  type="button"
                  onClick={() => handleDelete(editingReview.id)}
                  className={`mr-auto ${PILL_DANGER}`}
                >
                  삭제
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingReview(null)}
                className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button type="button" onClick={handleSave} className={PILL_OUTLINE}>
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
                isContentFull ? `후기 내용은 ${CONTENT_MAX}자까지 입력할 수 있습니다.` : undefined
              }
              errorId="review-content-error"
            >
              <textarea
                id="review-content"
                value={editingReview.content}
                onChange={(e) =>
                  setEditingReview((prev) =>
                    prev ? { ...prev, content: e.target.value.slice(0, CONTENT_MAX) } : null,
                  )
                }
                maxLength={CONTENT_MAX}
                aria-describedby={isContentFull ? 'review-content-error' : undefined}
                placeholder="후기 입력"
                rows={5}
                className="block w-full resize-none rounded-sm border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none transition-colors placeholder:text-slate-500 hover:border-slate-300"
              />
            </FormField>
          </div>
        </Dialog>
      )}
    </div>
  );
}
