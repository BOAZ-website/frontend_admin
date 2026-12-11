import { useEffect, useMemo, useRef, useState } from 'react';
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
import { FIELD_INPUT } from '@/shared/ui/systemStyles';
import { registerLeaveGuard } from '@/shared/lib/leaveGuard';

import { changesOf, dropIndexOf, moveToIndex } from '../model/faqOrder';

export type FaqCategory = 'RECRUITMENT' | 'ACTIVITY' | 'ETC';
type CategoryFilter = 'ALL' | FaqCategory;

export interface FaqItem {
  id: string;
  category: FaqCategory;
  question: string;
  answer: string;
  orderNum: number;
}

const INITIAL_FAQ_DATA: FaqItem[] = [
  {
    id: 'f1',
    category: 'RECRUITMENT',
    question: '비전공자도 지원 가능한가요?',
    answer:
      '네, 전공과 무관하게 데이터에 대한 열정과 기초적인 학습 의지가 있다면 누구나 지원 가능합니다. 각 트랙별 기초 지식(Python, 기초 통계 등)에 대한 이해도가 있다면 서류 및 면접에서 좋은 평가를 받을 수 있습니다.',
    orderNum: 1,
  },
  {
    id: 'f2',
    category: 'RECRUITMENT',
    question: '서류 평가 기준과 면접 진행 방식이 궁금합니다.',
    answer:
      '서류 평가는 지원 동기, 문제 해결 경험, 트랙 적합성을 종합적으로 검토합니다. 면접은 지원서 기반의 개별 인터뷰로 진행되며 실무적인 지식뿐만 아니라 협업 태도와 성장 잠재력을 중점적으로 평가합니다.',
    orderNum: 2,
  },
  {
    id: 'f3',
    category: 'ACTIVITY',
    question: '정규 세션 일정 및 활동 시간은 어떻게 되나요?',
    answer:
      '정규 세션은 매주 토요일 오후 2시부터 6시까지 진행됩니다. 방학 중에는 온/오프라인 병행 스터디가 추가로 진행될 수 있습니다.',
    orderNum: 1,
  },
  {
    id: 'f4',
    category: 'ACTIVITY',
    question: '출석 인정 기준과 점수 제도는 어떻게 운영되나요?',
    answer:
      '출석 시 +1점, 지각 시 +0.5점, 결석 시 0점이 부여됩니다. 스터디장이 매주 출결을 입력하고 운영지원팀에서 승인하며, 총 활동 점수가 수료 기준에 반영됩니다.',
    orderNum: 2,
  },
  {
    id: 'f5',
    category: 'ETC',
    question: '활동 증명서 및 수료증 발급 기준은 무엇인가요?',
    answer:
      '정규 활동 기간(2학기) 동안 출석률 80% 이상 및 최종 프로젝트 컨퍼런스 발표를 완료한 부원에게 정식 수료증이 발급됩니다.',
    orderNum: 1,
  },
];

const CATEGORIES: FaqCategory[] = ['RECRUITMENT', 'ACTIVITY', 'ETC'];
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

/** 제목 줄 버튼. 커리큘럼 화면과 같은 알약 모양이다. */
const PILL_BTN =
  'inline-flex h-9 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-xs font-normal transition-colors disabled:cursor-not-allowed disabled:opacity-40';
const PILL_OUTLINE = `${PILL_BTN} border border-slate-300 bg-white text-slate-900 hover:border-slate-400 hover:bg-slate-50`;
/** 표에서 같은 카테고리의 FAQ를 묶는 왼쪽 칸(보기·편집 공통). */
const CATEGORY_CELL =
  'px-4 pt-3 text-sm font-normal text-[#4b4d52] lg:flex lg:items-center lg:justify-center lg:border-r lg:border-slate-200 lg:px-2 lg:py-3.5';
/** 여러 줄 입력칸. FIELD_INPUT과 같은 테두리에 높이만 늘린다. */
const FIELD_TEXTAREA =
  'block w-full resize-y rounded-sm border border-slate-200 bg-white px-3 py-2.5 text-sm leading-6 text-slate-900 outline-none transition-colors placeholder:text-slate-500 hover:border-slate-300';

/** 카테고리 안 순서대로 정렬한 항목. */
function itemsOf(items: FaqItem[], category: FaqCategory) {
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
  const [faqs, setFaqs] = useState(INITIAL_FAQ_DATA);
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  /** 펼친 FAQ. 공식 사이트처럼 여러 개를 함께 펼칠 수 있다. */
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set(['f1']));
  /** 편집 중인 목록. null이면 보기 상태다. */
  const [draft, setDraft] = useState<FaqItem[] | null>(null);
  // id는 같은 문구를 다시 띄울 때도 표시 시간을 새로 세게 한다.
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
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
    const timer = window.setTimeout(() => setToast(null), 2500);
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
    setDraft((current) => {
      const items = current ?? [];
      const last = Math.max(0, ...itemsOf(items, category).map((item) => item.orderNum));
      const created = { id, category, question: '', answer: '', orderNum: last + 1 };
      return [...items, created];
    });
    window.setTimeout(() => document.getElementById(`faq-question-${id}`)?.focus(), 0);
  }

  function removeItem(id: string, label: string) {
    setToast({ id: Date.now(), message: `${label} FAQ를 삭제했습니다. 저장하면 반영됩니다.` });
    setDraft((current) => current?.filter((item) => item.id !== id) ?? null);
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
  }

  function save() {
    if (!draft) return;
    const next = resultOf(faqs, draft);
    const blank = next.find((item) => !item.question || !item.answer);
    if (blank) {
      const position = blank.orderNum;
      window.alert(
        `${CATEGORY_LABELS[blank.category]} ${position}번 FAQ의 질문과 답변을 모두 입력해 주세요.`,
      );
      // 빈 항목이 필터로 가려진 카테고리에 있을 수 있어 전체를 보여 준 뒤 포커스한다.
      setSelectedCategory('ALL');
      requestAnimationFrame(() => document.getElementById(`faq-question-${blank.id}`)?.focus());
      return;
    }
    const { created, updated, deleted } = changesOf(faqs, next);
    if (created.length + updated.length + deleted.length === 0) {
      setDraft(null);
      return;
    }
    if (!window.confirm('FAQ를 저장할까요?')) return;
    // shortcut: 임시 API가 없어 화면 상태만 바꾼다. #159에서 FAQ마다 등록·수정·삭제 요청으로 바꾼다.
    setFaqs(next);
    setDraft(null);
    setToast({ id: Date.now(), message: 'FAQ가 저장되었습니다.' });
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
                className={`${PILL_BTN} text-slate-500 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button type="button" onClick={save} className={PILL_OUTLINE}>
                저장
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setDraft(faqs)} className={PILL_OUTLINE}>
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
                                isDragged
                                  ? 'z-10 scale-[1.01] rounded-xl shadow-[0_8px_24px_rgba(15,23,42,0.12)] ring-1 ring-slate-200'
                                  : drag
                                    ? 'transition-transform duration-150 ease-out motion-reduce:transition-none'
                                    : ''
                              }`}
                            >
                              <button
                                id={`faq-grip-${faq.id}`}
                                type="button"
                                onPointerDown={(event) => startDrag(event, faq, index)}
                                onPointerMove={moveDrag}
                                onPointerUp={() => endDrag(true)}
                                onPointerCancel={() => endDrag(false)}
                                onLostPointerCapture={() => setDrag(null)}
                                onKeyDown={(event) => {
                                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                                  event.preventDefault();
                                  moveByKey(faq, event.key === 'ArrowUp' ? -1 : 1);
                                }}
                                aria-label={`${label} 순서 바꾸기`}
                                title="끌어서 순서 바꾸기 (위·아래 화살표 키로도 옮김)"
                                className={`row-span-2 flex h-10 touch-none items-center rounded-sm text-slate-400 transition-colors hover:text-slate-600 ${isDragged ? 'cursor-grabbing' : 'cursor-grab'}`}
                              >
                                <GripVertical size={16} aria-hidden="true" />
                              </button>
                              <span
                                aria-hidden
                                className="flex h-10 items-center text-sm font-semibold text-slate-900"
                              >
                                Q.
                              </span>
                              <input
                                id={`faq-question-${faq.id}`}
                                value={faq.question}
                                maxLength={QUESTION_MAX}
                                onChange={(event) =>
                                  patchItem(faq.id, { question: event.target.value })
                                }
                                placeholder="질문 입력"
                                aria-label={`${label} 질문`}
                                className={FIELD_INPUT}
                              />
                              <div className="row-span-2 flex items-center pt-1">
                                <RowMenu label={label} onDelete={() => removeItem(faq.id, label)} />
                              </div>
                              <span
                                aria-hidden
                                className="pt-2.5 text-sm font-semibold leading-6 text-[#4b4d52]"
                              >
                                A.
                              </span>
                              <textarea
                                id={`faq-answer-${faq.id}`}
                                value={faq.answer}
                                maxLength={ANSWER_MAX}
                                rows={3}
                                onChange={(event) =>
                                  patchItem(faq.id, { answer: event.target.value })
                                }
                                placeholder="답변 입력"
                                aria-label={`${label} 답변`}
                                className={FIELD_TEXTAREA}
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
                          aria-label={`${CATEGORY_LABELS[category]} FAQ 추가`}
                          className="flex h-7 w-full cursor-pointer items-center justify-center rounded-sm bg-slate-100 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600"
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
              <EmptyState reset={resetFilters} showReset={hasFilters} />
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
            className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-50 focus:bg-red-50 focus:outline-none"
          >
            <TrashIcon size={14} aria-hidden="true" />
            삭제
          </button>
        </div>
      )}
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
