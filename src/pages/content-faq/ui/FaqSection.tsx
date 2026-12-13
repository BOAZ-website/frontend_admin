import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MoreHorizontal,
  Plus,
  Search,
} from 'lucide-react';
import { TrashIcon } from '@/shared/ui/TrashIcon';

import { FilterDropdown } from '@/shared/ui/FilterDropdown';
import { Tooltip } from '@/shared/ui/Tooltip';
import { SearchInput } from '@/shared/ui/SearchInput';
import { FIELD_INPUT, PILL_BTN, PILL_OUTLINE } from '@/shared/ui/systemStyles';
import { registerLeaveGuard } from '@/shared/lib/leaveGuard';

import { createFaq, deleteFaq, fetchAllFaqs, updateFaq } from '@/entities/faq/api/faqApi';
import { FAQ_CATEGORIES, type Faq, type FaqCategory } from '@/entities/faq/model/types';
import { alertApiError } from '@/shared/lib/alertApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';

import {
  changesOf,
  dropIndexOf,
  moveToIndex,
  saveStepsOf,
  type FaqSaveStep,
} from '../model/faqOrder';

type CategoryFilter = 'ALL' | FaqCategory;

/** 화면에서 다루는 FAQ. id는 서버 id를 글자로 바꾼 것이고, 아직 저장하지 않은 새 FAQ는 `new_`로 시작한다. */
export interface FaqItem {
  id: string;
  category: FaqCategory;
  question: string;
  answer: string;
  orderNum: number;
}

const itemOf = (faq: Faq): FaqItem => ({
  id: String(faq.id),
  category: faq.category,
  question: faq.question,
  answer: faq.answer,
  orderNum: faq.order_num,
});

/** useLoaded에 넘기는 읽기 함수는 모듈 최상위에 둔다. */
const loadFaqs = async () => (await fetchAllFaqs()).map(itemOf);

const CATEGORIES = FAQ_CATEGORIES;
const CATEGORY_LABELS: Record<FaqCategory, string> = {
  RECRUITMENT: '지원',
  ACTIVITY: '활동',
  ETC: '기타',
};
const CATEGORY_OPTIONS = (['ALL', ...CATEGORIES] as CategoryFilter[]).map((category) => ({
  value: category,
  label: category === 'ALL' ? '전체 카테고리' : CATEGORY_LABELS[category],
}));

const QUESTION_MAX = 120;
const ANSWER_MAX = 1200;

/** 이 화면 버튼만 누를 때 살짝 작아진다. */
const PRESS = 'transition! active:scale-[0.98] motion-reduce:active:scale-100';
/** 여러 줄 입력칸. FIELD_INPUT과 같은 테두리이고, 글 길이만큼 높이가 늘어난다. field-sizing은 rows를 무시해 3줄 높이를 min-h로 둔다. */
const FIELD_TEXTAREA =
  'block w-full resize-none field-sizing-content min-h-[calc(5.75rem+2px)] rounded-sm border border-slate-200 bg-white px-3 py-2.5 text-sm leading-6 text-slate-900 outline-none transition-colors placeholder:text-slate-500 hover:border-slate-300';

/** 표에서 같은 카테고리의 FAQ를 묶는 왼쪽 칸(보기·편집 공통). */
const CATEGORY_CELL =
  'px-4 pt-3 text-sm font-normal text-[#4b4d52] lg:flex lg:items-center lg:justify-center lg:border-r lg:border-slate-200 lg:px-2 lg:py-3.5';

/** 카테고리 안 순서대로 정렬한 항목. */
function itemsOf(items: readonly FaqItem[], category: FaqCategory) {
  return items.filter((item) => item.category === category).sort((a, b) => a.orderNum - b.orderNum);
}

/** 카테고리마다 순서 번호를 1부터 빈틈없이 다시 매긴다. */
function renumberAll(items: FaqItem[]) {
  return CATEGORIES.flatMap((category) =>
    itemsOf(items, category).map((item, index) => ({ ...item, orderNum: index + 1 })),
  );
}

/**
 * 편집 중인 목록을 저장하면 남을 결과. 질문·답변을 모두 비운 새 FAQ는 추가하지 않은 것으로 보고,
 * 앞뒤 공백을 지운 뒤 카테고리마다 1부터 번호를 다시 매긴다.
 */
function resultOf(saved: FaqItem[], draft: FaqItem[]) {
  const kept = draft.filter(
    (item) => saved.some((faq) => faq.id === item.id) || item.question.trim() || item.answer.trim(),
  );
  return renumberAll(
    kept.map((item) => ({ ...item, question: item.question.trim(), answer: item.answer.trim() })),
  );
}

/**
 * FAQ 목록. 평소에는 질문을 누르면 답변이 펼쳐지고, "편집"을 누르면 모든 FAQ가 입력칸으로 열린다.
 * 편집 중에는 순서 이동·삭제·카테고리별 추가를 하고 "저장"을 누를 때 한 번에 반영한다(커리큘럼 화면과 같은 흐름).
 */
export function FaqSection() {
  const loaded = useLoaded('faqs', loadFaqs);
  /** 저장 뒤 서버에서 다시 읽은 목록. 있으면 처음 읽은 목록 대신 이것을 쓴다. */
  const [saved, setSaved] = useState<FaqItem[] | null>(null);
  const faqs = useMemo(
    () => saved ?? (loaded.error ? null : loaded.data) ?? [],
    [saved, loaded.data, loaded.error],
  );
  // 읽는 중이거나 읽지 못했으면 서버 목록을 모르므로 편집을 열지 않는다.
  const isReady = saved !== null || (!loaded.isLoading && !loaded.error);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  /** 펼친 FAQ. 공식 사이트처럼 여러 개를 함께 펼칠 수 있다. */
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set());
  /** 편집 중인 목록. null이면 보기 상태다. */
  const [draft, setDraft] = useState<FaqItem[] | null>(null);
  // id는 같은 문구를 다시 띄울 때도 표시 시간을 새로 세게 한다.
  // undo가 있으면 "되돌리기" 단추를 보이고, 누르면 그 FAQ를 편집 목록에 되돌린다.
  const [toast, setToast] = useState<{ id: number; message: string; undo?: FaqItem } | null>(null);
  /** 저장을 눌렀는데 빈 칸이 있었으면 true. 빈 칸마다 빨간 테두리와 안내 문구를 보인다. */
  const [showErrors, setShowErrors] = useState(false);
  /** 방금 추가한 FAQ. 그 줄만 나타나는 움직임을 준다. */
  const [addedId, setAddedId] = useState<string | null>(null);
  /** 손잡이로 끄는 중인 FAQ. dy는 위아래로 움직인 거리, toIndex는 놓으면 들어갈 자리(끄는 줄을 뺀 목록 기준). */
  const [drag, setDrag] = useState<{ id: string; dy: number; toIndex: number } | null>(null);
  /** 끌기 시작할 때 잰 값: 시작 높이, 나머지 줄들의 가운데 높이, 카테고리 안에 머무는 이동 범위. */
  const dragStart = useRef({
    y: 0,
    rows: [] as { top: number; height: number }[],
    from: 0,
    top: 0,
    offsetTop: 0,
    height: 0,
    minDy: 0,
    maxDy: 0,
  });

  const isEditing = draft !== null;
  const pending = draft ? changesOf(faqs, resultOf(faqs, draft)) : null;
  const isDirty = Boolean(
    pending && pending.created.length + pending.updated.length + pending.deleted.length > 0,
  );

  // 저장하지 않은 수정이 있으면 새로고침·탭 닫기 전에 브라우저가 한 번 묻는다(문구는 브라우저가 정한다).
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  // 사이드바로 다른 메뉴에 갈 때도 묻는다(R12-14).
  useEffect(
    () =>
      isDirty
        ? registerLeaveGuard(() => window.confirm('FAQ의 저장하지 않은 변경을 버리고 나갈까요?'))
        : undefined,
    [isDirty],
  );

  useEffect(() => {
    if (!toast) return;
    // 되돌리기 단추가 있는 알림은 누를 시간을 주려고 더 오래 둔다.
    const timer = window.setTimeout(() => setToast(null), toast.undo ? 5000 : 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const filteredFaqs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return faqs
      .filter((faq) => selectedCategory === 'ALL' || faq.category === selectedCategory)
      .filter(
        (faq) =>
          !query ||
          faq.question.toLowerCase().includes(query) ||
          faq.answer.toLowerCase().includes(query),
      )
      .sort(
        (a, b) =>
          CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) ||
          a.orderNum - b.orderNum,
      );
  }, [faqs, searchQuery, selectedCategory]);

  const hasFilters = selectedCategory !== 'ALL' || Boolean(searchQuery.trim());
  const editCategories = selectedCategory === 'ALL' ? CATEGORIES : [selectedCategory];

  function toggleExpanded(id: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function resetFilters() {
    setSelectedCategory('ALL');
    setSearchQuery('');
  }

  function patchItem(id: string, patch: Partial<FaqItem>) {
    setDraft(
      (current) => current?.map((item) => (item.id === id ? { ...item, ...patch } : item)) ?? null,
    );
  }

  /** 카테고리 끝의 추가 칸을 누르면 새 FAQ를 만들고, 그 FAQ의 질문 칸으로 포커스를 옮긴다. */
  function addItem(category: FaqCategory) {
    const id = `new_${Date.now()}`;
    setAddedId(id);
    setDraft((current) => {
      const items = current ?? [];
      const last = Math.max(0, ...itemsOf(items, category).map((item) => item.orderNum));
      const created = { id, category, question: '', answer: '', orderNum: last + 1 };
      return [...items, created];
    });
    window.setTimeout(() => document.getElementById(`faq-question-${id}`)?.focus(), 0);
  }

  /** 줄을 0.2초 동안 접은 뒤 편집 목록에서 빼고, 포커스를 옆 줄(없으면 추가 칸)로 옮긴다. */
  function removeItem(id: string, label: string) {
    const removed = draft?.find((item) => item.id === id);
    if (!draft || !removed) return;
    const siblings = itemsOf(draft, removed.category);
    const at = siblings.findIndex((item) => item.id === id);
    const neighbor = siblings[at + 1] ?? siblings[at - 1];
    const finish = () => {
      setDraft((current) => current?.filter((item) => item.id !== id) ?? null);
      setToast({
        id: Date.now(),
        message: `${label} FAQ를 삭제했습니다. 저장하면 반영됩니다.`,
        undo: removed,
      });
      window.setTimeout(
        () =>
          document
            .getElementById(
              neighbor ? `faq-question-${neighbor.id}` : `faq-add-${removed.category}`,
            )
            ?.focus(),
        0,
      );
    };
    const row = rowOf(id);
    if (!row || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    row.style.overflow = 'hidden';
    row.animate(
      [
        { height: `${row.getBoundingClientRect().height}px`, opacity: 1 },
        { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 },
      ],
      { duration: 200, easing: 'ease-out', fill: 'forwards' },
    );
    // 탭이 가려져 있으면 움직임이 끝나지 않아 onfinish가 오지 않으므로 시간으로 지운다.
    window.setTimeout(finish, 200);
  }

  /** 삭제 알림의 "되돌리기": 지운 FAQ를 원래 순서 번호 그대로 편집 목록에 되돌린다. */
  function undoRemove(item: FaqItem) {
    setDraft((current) =>
      current && !current.some((other) => other.id === item.id) ? [...current, item] : current,
    );
    setToast(null);
    window.setTimeout(() => document.getElementById(`faq-question-${item.id}`)?.focus(), 0);
  }

  /** 같은 카테고리 안에서 id 항목을 나머지 목록의 toIndex 자리로 옮긴다(끌기·키보드 공통). */
  function reorder(id: string, toIndex: number) {
    if (!draft) return;
    const moving = draft.find((item) => item.id === id);
    if (!moving) return;
    const moved = moveToIndex(itemsOf(draft, moving.category), id, toIndex);
    setDraft(draft.map((item) => moved.find((next) => next.id === item.id) ?? item));
  }

  /** 손잡이에 포커스가 있을 때 위·아래 화살표 키로 한 칸씩 옮긴다. */
  function moveByKey(faq: FaqItem, offset: -1 | 1) {
    if (!draft) return;
    const items = itemsOf(draft, faq.category);
    const index = items.findIndex((item) => item.id === faq.id);
    if (!items[index + offset]) return;
    const from = rowOf(faq.id)?.getBoundingClientRect().top;
    reorder(faq.id, index + offset);
    settleRow(faq.id, from);
    // 줄이 옮겨지면서 포커스가 빠질 수 있어 손잡이에 다시 둔다.
    requestAnimationFrame(() => document.getElementById(`faq-grip-${faq.id}`)?.focus());
  }

  /** 손잡이를 누르면 끌기를 시작한다. 줄은 위아래로만 움직이고 같은 카테고리 안에만 놓인다. */
  function startDrag(event: React.PointerEvent<HTMLButtonElement>, faq: FaqItem, index: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const list = event.currentTarget.closest('ol');
    const row = event.currentTarget.closest('li');
    const rows = list?.querySelectorAll<HTMLElement>(':scope > li');
    const listRect = list?.getBoundingClientRect();
    const rowRect = row?.getBoundingClientRect();
    dragStart.current = {
      y: event.clientY,
      from: index,
      offsetTop: row?.offsetTop ?? 0,
      top: rowRect?.top ?? 0,
      height: rowRect?.height ?? 0,
      minDy: listRect && rowRect ? listRect.top - rowRect.top : 0,
      maxDy: listRect && rowRect ? listRect.bottom - rowRect.bottom : 0,
      rows: [...(rows ?? [])]
        .filter((other) => other.dataset.faqId !== faq.id)
        .map((other) => {
          const rect = other.getBoundingClientRect();
          return { top: rect.top, height: rect.height };
        }),
    };
    setDrag({ id: faq.id, dy: 0, toIndex: index });
  }

  function moveDrag(event: React.PointerEvent) {
    if (!drag) return;
    // 버튼을 뗀 뒤인데 pointerup을 놓쳤으면(창 밖에서 뗌 등) 여기서 끝낸다.
    if (event.buttons === 0) {
      endDrag(true);
      return;
    }
    const start = dragStart.current;
    const dy = Math.min(Math.max(event.clientY - start.y, start.minDy), start.maxDy);
    const top = start.top + dy;
    const toIndex = dropIndexOf(start.rows, start.from, top, top + start.height);
    // 이전 렌더의 drag를 펼치면 이미 끝난 끌기를 되살릴 수 있어, 지금 값이 있을 때만 고친다.
    setDrag((current) => current && { ...current, dy, toIndex });
  }

  function endDrag(apply: boolean) {
    if (!drag) return;
    // 놓은 자리(끌던 위치)를 재 두었다가, 새 자리 또는 제자리까지 미끄러지듯 옮겨 보여 준다.
    const from = rowOf(drag.id)?.getBoundingClientRect().top;
    if (apply && drag.toIndex !== dragStart.current.from) reorder(drag.id, drag.toIndex);
    setDrag(null);
    settleRow(drag.id, from);
  }

  function rowOf(id: string) {
    return document.querySelector<HTMLElement>(`li[data-faq-id="${CSS.escape(id)}"]`);
  }

  /** 줄이 화면 높이 fromTop에 있던 것처럼 시작해 지금 자리까지 0.2초 동안 움직인다. */
  function settleRow(id: string, fromTop: number | undefined) {
    if (fromTop === undefined || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    requestAnimationFrame(() => {
      const row = rowOf(id);
      if (!row) return;
      const offset = fromTop - row.getBoundingClientRect().top;
      if (Math.abs(offset) < 1) return;
      row.animate([{ transform: `translateY(${offset}px)` }, { transform: 'translateY(0)' }], {
        duration: 200,
        easing: 'ease-out',
      });
    });
  }

  const tableHeader = (
    <div className="hidden grid-cols-[112px_1fr] border-b border-slate-200 bg-slate-50 text-sm font-semibold text-[#4b4d52] lg:grid">
      <span className="border-r border-slate-200 py-3 text-center">카테고리</span>
      <span className="py-3 pl-3">질문</span>
    </div>
  );

  function cancel() {
    if (isDirty && !window.confirm('고친 내용이 사라집니다. 취소할까요?')) return;
    setDraft(null);
    setShowErrors(false);
    setToast(null);
  }

  function save() {
    if (!draft) return;
    const next = resultOf(faqs, draft);
    // 백엔드는 공백만 있는 글을 @NotBlank로 거절하므로 공백만 있어도 빈 칸으로 본다.
    const blank = next.find((item) => !item.question.trim() || !item.answer.trim());
    if (blank) {
      // 빈 칸마다 빨간 테두리와 안내 문구를 보이고, 첫 빈 칸으로 포커스를 옮긴다.
      setShowErrors(true);
      // 빈 항목이 필터로 가려진 카테고리에 있을 수 있어 전체를 보여 준 뒤 포커스한다.
      setSelectedCategory('ALL');
      const field = blank.question.trim() ? 'answer' : 'question';
      window.setTimeout(() => document.getElementById(`faq-${field}-${blank.id}`)?.focus(), 0);
      return;
    }
    setShowErrors(false);
    const { created, updated, deleted } = changesOf(faqs, next);
    if (created.length + updated.length + deleted.length === 0) {
      setDraft(null);
      return;
    }
    if (!window.confirm('FAQ를 저장할까요?')) return;
    void send(next);
  }

  /**
   * 바뀐 FAQ마다 등록·수정·삭제 요청을 차례로 보낸 뒤 서버에서 다시 읽는다(백엔드에 한꺼번에 저장하는 API가 없다).
   * 중간에 실패하면 앞 요청은 이미 반영됐으므로, 서버 목록을 다시 읽고 편집은 그대로 둔다.
   * 이미 등록된 새 FAQ는 서버 id로 바꿔 두어 다시 저장할 때 두 번 등록하지 않는다.
   */
  async function send(next: FaqItem[]) {
    setIsSaving(true);
    const createdIds = new Map<string, string>();
    try {
      for (const step of saveStepsOf(faqs, next)) await sendStep(step, createdIds);
      setSaved(await loadFaqs());
      setDraft(null);
      setToast({ id: Date.now(), message: 'FAQ가 저장되었습니다.' });
    } catch (error) {
      alertApiError(error);
      setDraft(
        (current) =>
          current?.map((item) => {
            const id = createdIds.get(item.id);
            return id ? { ...item, id } : item;
          }) ?? null,
      );
      // 다시 읽기도 실패하면 다음 저장이 409·404로 거절되고 그때 다시 읽는다.
      setSaved(await loadFaqs().catch(() => saved));
    } finally {
      setIsSaving(false);
    }
  }

  async function sendStep(step: FaqSaveStep<FaqItem>, createdIds: Map<string, string>) {
    if (step.kind === 'delete') return deleteFaq(Number(step.id));
    if (step.kind === 'create') {
      const { category, question, answer, orderNum } = step.item;
      const faq = await createFaq({ category, question, answer, order_num: orderNum });
      createdIds.set(step.item.id, String(faq.id));
      return;
    }
    const { orderNum, category, ...text } = step.changes;
    await updateFaq(Number(step.id), {
      ...text,
      // 바뀐 카테고리는 편집 목록에서 온 값이라 FaqCategory다.
      ...(category !== undefined && { category: category as FaqCategory }),
      ...(orderNum !== undefined && { order_num: orderNum }),
    });
  }

  return (
    <div className="space-y-5">
      {/* 화면 제목: 커리큘럼과 같은 모양(제목 줄과 아래 선, 오른쪽 알약 버튼). */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">FAQ</h2>
        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={cancel}
                disabled={isSaving}
                className={`${PILL_BTN} ${PRESS} text-slate-500 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button
                type="button"
                onClick={save}
                disabled={isSaving}
                className={`${PILL_OUTLINE} ${PRESS}`}
              >
                {isSaving ? '저장 중…' : '저장'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setDraft(faqs)}
              disabled={!isReady}
              className={`${PILL_OUTLINE} ${PRESS}`}
            >
              편집
            </button>
          )}
        </div>
      </div>

      <section className="space-y-3">
        {/* 도구 줄: 서류 평가 목록과 같이 필터와 검색칸을 오른쪽에 둔다. 편집 중에는 카테고리만 고른다. */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <FilterDropdown<CategoryFilter>
            ariaLabel="카테고리 필터"
            title="전체 카테고리"
            value={selectedCategory}
            options={CATEGORY_OPTIONS}
            onChange={setSelectedCategory}
          />
          {!isEditing && (
            <SearchInput
              ariaLabel="질문 또는 답변 검색"
              value={searchQuery}
              onChange={setSearchQuery}
            />
          )}
        </div>

        {!saved && loaded.error && (
          <LoadFailureNotice
            error={loaded.error}
            title="FAQ를 불러오지 못했습니다."
            isRetrying={loaded.isLoading}
            onRetry={() => {
              setSaved(null);
              loaded.reload();
            }}
          />
        )}
        {draft ? (
          // 편집 중에도 보기 표와 같은 틀(카테고리 칸 + Q./A. 줄)을 쓴다.
          <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
            {tableHeader}
            <div className="divide-y divide-slate-200">
              {editCategories.map((category) => {
                const items = itemsOf(draft, category);
                // 끄는 줄이 지나간 줄들은 끄는 줄 높이만큼 반대쪽으로 밀어 들어갈 자리를 비운다.
                // 밀기 애니메이션은 끄는 동안에만 건다. 놓을 때 순서가 바뀌면서 밀기 값이 0으로 돌아가는 것까지
                // 애니메이션하면, 이미 제자리에 온 줄이 위로 튀었다가 내려오는 것처럼 보인다.
                const rest = items.filter((item) => item.id !== drag?.id);
                const dragFrom = items.findIndex((item) => item.id === drag?.id);
                // 들어갈 자리의 위 끝: 원래 자리에서 지나간 줄들의 높이만큼 위·아래로 옮긴 곳.
                const passed = (from: number, to: number) =>
                  dragStart.current.rows.slice(from, to).reduce((sum, row) => sum + row.height, 0);
                const slotTop =
                  drag === null
                    ? 0
                    : dragStart.current.offsetTop +
                      (drag.toIndex > dragFrom
                        ? passed(dragFrom, drag.toIndex)
                        : -passed(drag.toIndex, dragFrom));
                const shiftOf = (id: string) => {
                  if (!drag || dragFrom < 0) return 0;
                  const at = rest.findIndex((item) => item.id === id);
                  if (drag.toIndex > dragFrom && at >= dragFrom && at < drag.toIndex)
                    return -dragStart.current.height;
                  if (drag.toIndex < dragFrom && at >= drag.toIndex && at < dragFrom)
                    return dragStart.current.height;
                  return 0;
                };
                return (
                  <section
                    key={category}
                    aria-label={CATEGORY_LABELS[category]}
                    className="lg:grid lg:grid-cols-[112px_1fr]"
                  >
                    <h3 className={CATEGORY_CELL}>{CATEGORY_LABELS[category]}</h3>
                    <div className="min-w-0 divide-y divide-slate-200">
                      <ol className="relative divide-y divide-slate-200">
                        {/* 놓으면 들어갈 자리를 끄는 줄 뒤에 옅은 둥근 칸으로 보여 준다. */}
                        {drag && dragFrom >= 0 && (
                          <li
                            aria-hidden
                            className="pointer-events-none absolute inset-x-2 rounded-xl bg-slate-100 ring-1 ring-inset ring-slate-200 transition-[top] duration-150 ease-out motion-reduce:transition-none"
                            style={{
                              top: slotTop + 4,
                              borderWidth: 0,
                              height: dragStart.current.height - 8,
                            }}
                          />
                        )}
                        {items.map((faq, index) => {
                          const label = `${CATEGORY_LABELS[category]} ${index + 1}번`;
                          const isDragged = drag?.id === faq.id;
                          // 질문·답변을 모두 비운 새 FAQ는 저장 때 빠지므로 빈 칸 오류로 보지 않는다.
                          const isKept =
                            faqs.some((saved) => saved.id === faq.id) ||
                            Boolean(faq.question.trim() || faq.answer.trim());
                          const isQuestionMissing = showErrors && isKept && !faq.question.trim();
                          const isAnswerMissing = showErrors && isKept && !faq.answer.trim();
                          return (
                            <li
                              key={faq.id}
                              data-faq-id={faq.id}
                              style={
                                drag
                                  ? {
                                      transform: `translateY(${isDragged ? drag.dy : shiftOf(faq.id)}px)`,
                                    }
                                  : undefined
                              }
                              className={`relative grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-start gap-x-5 gap-y-2 bg-white py-3 pl-4 pr-4 lg:pl-3 ${
                                faq.id === addedId
                                  ? 'animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none'
                                  : ''
                              } ${
                                isDragged
                                  ? 'z-10 scale-[1.01] rounded-xl shadow-[0_8px_24px_rgba(15,23,42,0.12)] ring-1 ring-slate-200'
                                  : drag
                                    ? 'transition-transform duration-150 ease-out motion-reduce:transition-none'
                                    : ''
                              }`}
                            >
                              {/* 누르는 폭을 32px로 넓히되, 늘어난 만큼 양옆을 당겨 다른 칸 자리는 그대로 둔다. */}
                              <div className="row-span-2 -mx-2">
                                <Tooltip label="드래그해서 옮기기">
                                  <button
                                    id={`faq-grip-${faq.id}`}
                                    type="button"
                                    onPointerDown={(event) => startDrag(event, faq, index)}
                                    onPointerMove={moveDrag}
                                    onPointerUp={() => endDrag(true)}
                                    onPointerCancel={() => endDrag(false)}
                                    onLostPointerCapture={() => setDrag(null)}
                                    onKeyDown={(event) => {
                                      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')
                                        return;
                                      event.preventDefault();
                                      moveByKey(faq, event.key === 'ArrowUp' ? -1 : 1);
                                    }}
                                    aria-label={`${label} 순서 바꾸기. 위·아래 화살표 키로도 옮길 수 있습니다`}
                                    className={`flex h-10 w-8 touch-none items-center justify-center rounded-sm text-slate-400 transition-colors hover:text-slate-600 ${isDragged ? 'cursor-grabbing' : 'cursor-grab'}`}
                                  >
                                    <GripVertical size={16} aria-hidden="true" />
                                  </button>
                                </Tooltip>
                              </div>
                              <span
                                aria-hidden
                                className="flex h-10 items-center text-sm font-semibold text-slate-900"
                              >
                                Q.
                              </span>
                              <div>
                                <input
                                  id={`faq-question-${faq.id}`}
                                  value={faq.question}
                                  maxLength={QUESTION_MAX}
                                  onChange={(event) =>
                                    // 한글 조합 중에는 브라우저가 maxLength를 지키지 않아 직접 자른다.
                                    patchItem(faq.id, {
                                      question: event.target.value.slice(0, QUESTION_MAX),
                                    })
                                  }
                                  placeholder="질문 입력"
                                  aria-label={`${label} 질문`}
                                  aria-describedby={`faq-question-${isQuestionMissing ? 'error' : 'count'}-${faq.id}`}
                                  aria-invalid={
                                    isQuestionMissing ||
                                    faq.question.length >= QUESTION_MAX ||
                                    undefined
                                  }
                                  className={`${FIELD_INPUT} ${isQuestionMissing || faq.question.length >= QUESTION_MAX ? FULL_BORDER : ''}`}
                                />
                                {isQuestionMissing && (
                                  <FieldError id={`faq-question-error-${faq.id}`}>
                                    질문을 입력해 주세요.
                                  </FieldError>
                                )}
                                <CharCount
                                  id={`faq-question-count-${faq.id}`}
                                  length={faq.question.length}
                                  max={QUESTION_MAX}
                                />
                              </div>
                              <div className="row-span-2 flex items-center pt-1">
                                <RowMenu label={label} onDelete={() => removeItem(faq.id, label)} />
                              </div>
                              <span
                                aria-hidden
                                className="pt-2.5 text-sm font-semibold leading-6 text-[#4b4d52]"
                              >
                                A.
                              </span>
                              <AnswerField
                                id={`faq-answer-${faq.id}`}
                                value={faq.answer}
                                label={label}
                                isMissing={isAnswerMissing}
                                onChange={(answer) => patchItem(faq.id, { answer })}
                              />
                            </li>
                          );
                        })}
                      </ol>
                      {/* 카테고리 맨 아래의 추가 칸. 마지막 FAQ의 답변 칸에 딸린 것으로 보이지 않게 구분선 아래 따로 두고 줄 전체 너비로 그린다. */}
                      <div className="py-3 pl-4 pr-4 lg:pl-3">
                        <button
                          type="button"
                          onClick={() => addItem(category)}
                          id={`faq-add-${category}`}
                          aria-label={`${CATEGORY_LABELS[category]} FAQ 추가`}
                          className="flex h-7 w-full cursor-pointer items-center justify-center rounded-sm bg-slate-100 text-slate-400 transition hover:bg-slate-200 hover:text-slate-600 active:scale-[0.98] motion-reduce:active:scale-100"
                        >
                          <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
            {tableHeader}
            {filteredFaqs.length === 0 ? (
              // 읽기에 실패했으면 빈 상태 대신 위의 실패 안내만 보인다(실패 → 빈 상태 → 목록).
              isReady && <EmptyState reset={resetFilters} showReset={hasFilters} />
            ) : (
              <div className="divide-y divide-slate-200">
                {/* 같은 카테고리는 카테고리 칸 하나로 합치고, 그 오른쪽에서 FAQ마다 행을 나눈다. */}
                {CATEGORIES.map((category) => {
                  const items = filteredFaqs.filter((faq) => faq.category === category);
                  if (items.length === 0) return null;
                  return (
                    <section
                      key={category}
                      aria-label={CATEGORY_LABELS[category]}
                      className="lg:grid lg:grid-cols-[112px_1fr]"
                    >
                      <h3 className={CATEGORY_CELL}>{CATEGORY_LABELS[category]}</h3>
                      <div className="min-w-0 divide-y divide-slate-200">
                        {items.map((faq) => {
                          const expanded = expandedIds.has(faq.id);
                          return (
                            <article key={faq.id} className="bg-white">
                              <div
                                // 두 번 눌러 열고 닫을 때의 낱말 선택만 막고, 끌어서 고른 글자는 남긴다.
                                onMouseDown={(event) => {
                                  if (event.detail > 1) event.preventDefault();
                                }}
                                onClick={() => {
                                  if (window.getSelection()?.isCollapsed === false) return;
                                  toggleExpanded(faq.id);
                                }}
                                className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_40px] items-center gap-5 py-3.5 pl-4 pr-4 transition-colors hover:bg-slate-50/50 lg:pl-3"
                              >
                                <span aria-hidden className="text-sm font-semibold text-slate-900">
                                  Q.
                                </span>
                                <p className="truncate text-sm font-semibold text-slate-900">
                                  {faq.question}
                                </p>
                                <div
                                  className="flex justify-end"
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  <IconButton
                                    label={expanded ? '답변 접기' : '답변 펼치기'}
                                    onClick={() => toggleExpanded(faq.id)}
                                  >
                                    {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                  </IconButton>
                                </div>
                              </div>
                              {/* 0fr→1fr 높이 전환으로 답변을 펼친다. 닫힌 답변은 inert로 포커스·읽기에서 뺀다. */}
                              <div
                                className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                                inert={!expanded}
                              >
                                <div className="overflow-hidden">
                                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-5 bg-slate-50 py-4 pl-4 pr-16 lg:pl-3">
                                    <span
                                      aria-hidden
                                      className="text-sm font-semibold leading-6 text-[#4b4d52]"
                                    >
                                      A.
                                    </span>
                                    <p className="min-w-0 whitespace-pre-wrap text-sm leading-6 text-[#4b4d52]">
                                      {faq.answer}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-md bg-slate-800 px-4 py-3 text-xs font-semibold text-white shadow-xl"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500">
            <Check size={12} />
          </span>
          {toast.message}
          {toast.undo && (
            <button
              type="button"
              onClick={() => toast.undo && undoRemove(toast.undo)}
              className="cursor-pointer rounded-sm px-2 py-1 text-xs font-semibold text-white underline underline-offset-2 hover:bg-white/10"
            >
              되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 줄 끝 "더보기" 메뉴. 지금은 삭제 하나뿐이며, 바깥을 누르거나 Esc를 누르면 닫힌다. */
function RowMenu({ label, onDelete }: { label: string; onDelete: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [isOpen]);

  return (
    <div
      ref={rootRef}
      className="relative"
      // Tab으로 메뉴를 지나쳐 포커스가 다른 곳으로 가면 닫는다. 옮겨 간 곳을 모르는 경우(창 전환 등)는 그대로 둔다.
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (isOpen && next instanceof Node && !event.currentTarget.contains(next)) setIsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isOpen) return;
        event.stopPropagation();
        setIsOpen(false);
        // 닫히면 단추가 말풍선으로 감싼 새 단추로 바뀌므로, 다시 그린 뒤에 포커스를 준다.
        requestAnimationFrame(() => triggerRef.current?.focus());
      }}
    >
      {/* 메뉴가 열려 있을 때는 말풍선이 메뉴를 가리지 않게 감춘다. */}
      {isOpen ? (
        <button
          ref={triggerRef}
          type="button"
          aria-label={`${label} 더보기`}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((open) => !open)}
          className={`cursor-pointer rounded-sm p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 ${isOpen ? 'bg-slate-100 text-slate-600' : ''}`}
        >
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      ) : (
        <Tooltip label="삭제" align="end">
          <button
            ref={triggerRef}
            type="button"
            aria-label={`${label} 더보기`}
            aria-haspopup="menu"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((open) => !open)}
            className={`cursor-pointer rounded-sm p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 ${isOpen ? 'bg-slate-100 text-slate-600' : ''}`}
          >
            <MoreHorizontal size={16} aria-hidden="true" />
          </button>
        </Tooltip>
      )}
      {isOpen && (
        <div
          role="menu"
          aria-label={`${label} 메뉴`}
          className="absolute right-0 top-full z-30 mt-1.5 w-max overflow-hidden rounded-sm border border-slate-200 bg-white shadow-[0_12px_32px_-14px_rgba(15,23,42,0.28)] animate-in fade-in slide-in-from-top-1 duration-150"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsOpen(false);
              onDelete();
            }}
            className="flex w-full cursor-pointer items-center gap-2 rounded-[calc(var(--radius-sm)-1px)] px-4 py-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50 focus:bg-red-50 focus:outline-none"
          >
            <TrashIcon size={14} aria-hidden="true" />
            삭제
          </button>
        </div>
      )}
    </div>
  );
}

/** 최대 글자 수에 닿았을 때만 입력칸 밖 아래 오른쪽에 빨간 글자 수(지금/최대)를 보인다. 백엔드는 길이 제한이 없어 화면에서만 막는다. */
function CharCount({ id, length, max }: { id: string; length: number; max: number }) {
  if (length < max) return null;
  return (
    <p id={id} className="mt-1.5 text-right text-xs tabular-nums text-red-600">
      {length}/{max}
    </p>
  );
}

/** 입력칸 바로 아래의 빨간 오류 문구. */
function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="mt-1.5 text-xs text-red-600">
      {children}
    </p>
  );
}

/** 최대 글자 수에 닿았거나 비어 있어 저장할 수 없는 입력칸의 빨간 테두리. 포커스 중 전역 테두리 색(!important)보다 앞서도록 !를 붙인다. */
const FULL_BORDER = 'border-red-600!';

/** 답변 칸. 최대 글자 수에 닿으면 글자 수를 칸 밖 아래 오른쪽에 보여, 스크롤·크기 조절과 상관없이 글과 겹치지 않는다. */
function AnswerField({
  id,
  value,
  label,
  isMissing,
  onChange,
}: {
  id: string;
  value: string;
  label: string;
  /** 저장을 눌렀는데 이 칸이 비어 있었으면 true. */
  isMissing: boolean;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const isFull = value.length >= ANSWER_MAX;
  // shortcut: field-sizing을 모르는 브라우저(Firefox)는 글이 바뀔 때만 높이를 다시 잰다. 창 너비가 바뀌면 다음 입력 때 맞춰진다.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || CSS.supports('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <div>
      <textarea
        ref={ref}
        id={id}
        value={value}
        maxLength={ANSWER_MAX}
        rows={3}
        // 한글 조합 중에는 브라우저가 maxLength를 지키지 않아 직접 자른다.
        onChange={(event) => onChange(event.target.value.slice(0, ANSWER_MAX))}
        placeholder="답변 입력"
        aria-label={`${label} 답변`}
        aria-describedby={`${id}-${isMissing ? 'error' : 'count'}`}
        aria-invalid={isMissing || isFull || undefined}
        className={`${FIELD_TEXTAREA} ${isMissing || isFull ? FULL_BORDER : ''}`}
      />
      {isMissing && <FieldError id={`${id}-error`}>답변을 입력해 주세요.</FieldError>}
      <CharCount id={`${id}-count`} length={value.length} max={ANSWER_MAX} />
    </div>
  );
}

function IconButton({
  children,
  label,
  title,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="rounded-sm p-2 disabled:cursor-not-allowed disabled:opacity-25 cursor-pointer text-slate-500 hover:bg-slate-100"
    >
      {children}
    </button>
  );
}

function EmptyState({ reset, showReset }: { reset: () => void; showReset: boolean }) {
  return (
    <div className="flex flex-col items-center py-14 text-center">
      <Search size={28} className="text-slate-300" />
      <p className="mt-3 text-sm font-semibold text-slate-700">조건에 맞는 FAQ가 없습니다.</p>
      <p className="mt-1 text-xs text-slate-500">검색어나 필터 조건을 변경해 보세요.</p>
      {showReset && (
        <button
          onClick={reset}
          className="mt-4 rounded-sm border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          검색 조건 초기화
        </button>
      )}
    </div>
  );
}
