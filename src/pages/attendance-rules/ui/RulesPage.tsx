import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as Popover from '@radix-ui/react-popover';
import { ArrowUpRight, MoreHorizontal, X } from 'lucide-react';

import { createScoreRule, updateScoreRule } from '@/entities/score-rule/api/scoreRuleApi';
import type { ScoreRule } from '@/entities/score-rule/model/types';
import { useScoreRuleSets } from '@/entities/cohort/model/useScoreRuleSets';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { alertApiError } from '@/shared/lib/alertApiError';
import { todayKst } from '@/shared/lib/clock';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { validateCohort } from '@/shared/lib/inputFormat';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FieldError } from '@/shared/ui/field/FieldError';
import { MODAL_SURFACE } from '@/shared/ui/modalStyles';
import {
  CARD_TAG,
  LIST_SECTION_TITLE,
  MENU_ITEM,
  PILL_BTN,
  PILL_OUTLINE,
} from '@/shared/ui/systemStyles';
import { HOVER_CARD_OPEN_DELAY_MS, HOVER_MENU_CLOSE_DELAY_MS } from '@/shared/lib/hoverCard';
import { Dialog } from '@/shared/ui/dialog/Dialog';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { SearchInput } from '@/shared/ui/SearchInput';
import { SplitListItem, SplitView } from '@/shared/ui/SplitView';
import { CreateButton } from '@/shared/ui/CreateButton';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  RULE_COLUMNS,
  ruleSectionsOf,
  SCORE_FIELDS,
  scoreOf,
  type ScoreField,
} from '@/entities/score-rule/model/ruleSections';
import { RuleSectionTable, ScoreRuleDetail } from '@/entities/score-rule/ui/ScoreRuleDetail';

import { ruleGroupOf, ruleTagOf, type UsedSeason } from '../model/ruleStatus';

interface RulesPageProps {
  /** DB의 점수 규칙(API 응답). */
  rules: ScoreRule[];
  /** 규칙 읽기 오류. */
  error: Error | null;
  isLoading: boolean;
  /** 규칙을 저장하거나 생성한 뒤 목록을 다시 읽게 한다. */
  onRulesChanged: () => void;
}

/** 목록 묶음. 미지정을 빼면 반기 관리 목록과 같은 순서다. */
const RULE_GROUPS: readonly { status: UsedSeason['status'] | null; label: string }[] = [
  // 만들었지만 아직 어느 반기도 고르지 않은 규칙. 있을 때만 보인다.
  { status: null, label: '미지정' },
  { status: 'DRAFT', label: '진행 예정' },
  { status: 'ACTIVE', label: '진행' },
  { status: 'ARCHIVED', label: '종료' },
];

function ruleIdOf(rule: ScoreRule): string {
  if (!rule.id) throw new Error('규칙 id가 없습니다.');
  return rule.id;
}

/** 반기 관리의 링크가 주소 '#att-rules/<규칙 id>'로 고른 규칙. 없으면 빈 글자. */
function ruleIdOfHash(): string {
  const [page, id = ''] = window.location.hash.replace(/^#/, '').split('/');
  if (page !== 'att-rules') return '';
  try {
    return decodeURIComponent(id);
  } catch {
    // 주소를 손으로 잘못 고친 경우. 처음 여는 규칙을 보인다.
    return '';
  }
}

/** 규칙 생성 창의 배점 입력값. 지금 보고 있는 규칙의 배점을 그대로 가져와 고친다. */
function scoresOf(rule: ScoreRule | undefined): Record<ScoreField, number> {
  return Object.fromEntries(
    SCORE_FIELDS.map((field) => [field.key, rule ? scoreOf(rule, field.key) : field.default]),
  ) as Record<ScoreField, number>;
}

/** 규칙 목록의 ⋯ 메뉴. 행사 목록의 메뉴와 같은 모양이고, 마우스만 올려도 열린다. 눌러서 연 메뉴는 마우스가 벗어나도 닫지 않는다. */
function RuleMenu({
  name,
  onEditTitle,
  onShowSeasons,
}: {
  name: string;
  onEditTitle: () => void;
  /** 없으면(반기를 읽기 전이거나 못 읽음) 항목을 두지 않는다. */
  onShowSeasons?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const isHoverOpenRef = useRef(false);
  const hoverTimerRef = useRef<number | undefined>(undefined);
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** 고른 항목의 동작. 메뉴가 닫힌 뒤 실행한다. */
  const pendingRef = useRef<(() => void) | null>(null);
  useEffect(() => () => window.clearTimeout(hoverTimerRef.current), []);

  const handleEnter = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(hoverTimerRef.current);
    if (isOpen) return;
    hoverTimerRef.current = window.setTimeout(() => {
      isHoverOpenRef.current = true;
      setIsOpen(true);
    }, HOVER_CARD_OPEN_DELAY_MS);
  };
  const handleLeave = () => {
    window.clearTimeout(hoverTimerRef.current);
    if (!isHoverOpenRef.current) return;
    hoverTimerRef.current = window.setTimeout(() => setIsOpen(false), HOVER_MENU_CLOSE_DELAY_MS);
  };
  // 마우스를 올려 연 메뉴는 다른 칸에 있던 포커스를 가져오지 않는다.
  const keepFocusOnHover = (event: Event) => {
    if (isHoverOpenRef.current) event.preventDefault();
  };
  // 메뉴가 닫히며 ⋯에 포커스를 돌려주므로, 창을 먼저 열면 창의 autoFocus를 뺏는다. 포커스를 돌려준 뒤 연다.
  const handleCloseAutoFocus = (event: Event) => {
    const action = pendingRef.current;
    pendingRef.current = null;
    if (!action) return keepFocusOnHover(event);
    event.preventDefault();
    triggerRef.current?.focus();
    action();
  };

  return (
    <Popover.Root
      open={isOpen}
      onOpenChange={(open) => {
        isHoverOpenRef.current = false;
        setIsOpen(open);
      }}
    >
      <Popover.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`${name} 규칙 관리`}
          onPointerEnter={handleEnter}
          onPointerLeave={handleLeave}
          onClick={(event) => {
            window.clearTimeout(hoverTimerRef.current);
            // 마우스를 올려 이미 열린 메뉴는 누르면 닫지 않고 열어 둔다.
            if (isOpen && isHoverOpenRef.current) event.preventDefault();
            isHoverOpenRef.current = false;
          }}
          className="flex shrink-0 cursor-pointer rounded-sm p-1.5 text-slate-500 transition-colors hover:bg-slate-300/30 hover:text-slate-700 data-[state=open]:bg-slate-200/70 data-[state=open]:text-slate-900"
        >
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={`${name} 규칙 관리`}
          side="right"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          onPointerEnter={handleEnter}
          onPointerLeave={handleLeave}
          onOpenAutoFocus={keepFocusOnHover}
          onCloseAutoFocus={handleCloseAutoFocus}
          className="z-50 w-max rounded-md border border-slate-200 bg-white p-1 shadow-lg"
        >
          <Popover.Close asChild>
            <button
              type="button"
              onClick={() => {
                pendingRef.current = onEditTitle;
              }}
              className={MENU_ITEM}
            >
              제목 수정
            </button>
          </Popover.Close>
          {onShowSeasons && (
            <Popover.Close asChild>
              <button
                type="button"
                onClick={() => {
                  pendingRef.current = onShowSeasons;
                }}
                className={MENU_ITEM}
              >
                적용 반기 조회
              </button>
            </Popover.Close>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** 반기 창의 묶음. 제목 옆 태그와 같은 말을 쓴다. */
const SEASON_GROUPS: readonly { status: UsedSeason['status']; label: string }[] = [
  { status: 'ACTIVE', label: '진행 중' },
  { status: 'DRAFT', label: '진행 예정' },
  { status: 'ARCHIVED', label: '진행 완료' },
];

/** 규칙 하나를 고른 반기를 상태별로 나눠 보이는 창. 반기를 누르면 반기 관리에서 그 반기를 연다. */
function RuleSeasonsDialog({
  seasons,
  onClose,
}: {
  seasons: readonly UsedSeason[];
  onClose: () => void;
}) {
  return (
    <Dialog title="적용 반기" width="sm" onClose={onClose} closeLabel="적용 반기 창 닫기">
      {seasons.length === 0 ? (
        <EmptyState variant="table" title="아직 고른 반기가 없습니다." />
      ) : (
        <dl className="space-y-4 text-sm">
          {SEASON_GROUPS.map((group) => {
            const items = seasons.filter((season) => season.status === group.status);
            return items.length === 0 ? null : (
              <div key={group.status} className="flex gap-6">
                <dt className="w-16 shrink-0 text-slate-500">{group.label}</dt>
                <dd className="flex min-w-0 flex-wrap gap-x-4 gap-y-2">
                  {items.map((season) => (
                    <a
                      key={season.id}
                      href={`#system-semesters/${season.id}`}
                      className="group flex items-center gap-0.5 border-b border-transparent font-semibold text-slate-900 hover:border-slate-900"
                    >
                      {season.name}
                      <span className="sr-only">반기 관리로 이동</span>
                      <ArrowUpRight
                        size={14}
                        aria-hidden="true"
                        // 아이콘 그림 둘레의 빈칸만큼 당겨 밑줄이 화살표 끝에서 끝나게 한다.
                        className="-mr-1 text-slate-400 transition-colors group-hover:text-slate-900"
                      />
                    </a>
                  ))}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </Dialog>
  );
}

export function RulesPage({ rules, error, isLoading, onRulesChanged }: RulesPageProps) {
  const todayStr = useMemo(() => todayKst(), []);
  const failure = toLoadFailure(error);

  // 규칙은 DB에서 기수·기간·버전이 모두 채워져 내려온다.
  const safeRules = rules;

  const [selectedRuleId, setSelectedRuleId] = useState(ruleIdOfHash);
  const handleSelectRule = (id: string) => {
    setSelectedRuleId(id);
    // 주소에 처음 연 규칙 id가 남아 있으면 새로고침할 때 그 규칙으로 되돌아가므로 지운다.
    if (ruleIdOfHash()) window.history.replaceState(null, '', '#att-rules');
  };
  // 점수 규칙 표의 열 너비. 모든 절의 표(규칙 생성 창 포함)가 같은 너비를 함께 써서 열이 위아래로 맞는다.
  const columnResize = useColumnResize({
    columnIds: RULE_COLUMNS.map((column) => column.key),
    storageKey: 'boaz_table_columns:score-rules',
  });
  const [query, setQuery] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [metadataRule, setMetadataRule] = useState<ScoreRule | null>(null);
  const [metadataName, setMetadataName] = useState('');
  const [seasonsRule, setSeasonsRule] = useState<ScoreRule | null>(null);
  const [isSavingMetadata, setIsSavingMetadata] = useState(false);
  const [metadataNameError, setMetadataNameError] = useState<string>();
  const [newRuleNameError, setNewRuleNameError] = useState<string>();

  const { data: ruleSets, reload: reloadRuleSets } = useScoreRuleSets();
  // shortcut: 옛 규칙 API에는 반기 정보가 없어 규칙 이름으로 잇는다. 이 화면을 ATT-12로 옮기면 id로 바로 읽는다.
  const seasonsOf = (rule: ScoreRule): UsedSeason[] =>
    ruleSets?.find((ruleSet) => ruleSet.name === rule.name)?.usedBySeasons ?? [];

  // 고른 규칙. 고르기 전에는 진행 중인 반기가 쓰는 규칙을 연다.
  const currentRule =
    safeRules.find((rule) => rule.id === selectedRuleId) ??
    safeRules.find((rule) => ruleGroupOf(seasonsOf(rule)) === 'ACTIVE') ??
    safeRules.find((rule) => rule.status === 'ACTIVE') ??
    safeRules[0];

  const currentSeasons = currentRule ? seasonsOf(currentRule) : [];

  const handleSaveMetadata = () => {
    if (!metadataRule || isSavingMetadata) return;
    const name = metadataName.trim();
    if (!name) {
      setMetadataNameError('규칙 제목을 입력해 주세요.');
      document.getElementById('rule-settings-name')?.focus();
      return;
    }
    if (!window.confirm('규칙 이름을 바꿀까요?\n배점은 그대로 남습니다.')) return;

    setIsSavingMetadata(true);
    updateScoreRule(ruleIdOf(metadataRule), { name })
      .then(() => {
        setMetadataRule(null);
        onRulesChanged();
        reloadRuleSets();
      })
      .catch(alertApiError)
      .finally(() => setIsSavingMetadata(false));
  };

  // 신규 규칙 생성 폼 상태. 배점은 지금 보고 있는 규칙의 값에서 시작한다.
  const [newRuleForm, setNewRuleForm] = useState({
    term: currentRule?.term ?? 0,
    name: `Version ${Math.max(0, ...safeRules.map((rule) => rule.version)) + 1}`,
    description: '',
    scores: scoresOf(currentRule),
  });

  const handleOpenAddModal = () => {
    const currentTerm = currentRule?.term ?? safeRules[0]?.term ?? 0;
    const nextVersion = Math.max(0, ...safeRules.map((rule) => rule.version)) + 1;

    setNewRuleForm({
      term: currentTerm,
      name: `Version ${nextVersion}`,
      description: '',
      scores: scoresOf(currentRule),
    });
    setNewRuleNameError(undefined);
    setIsAddModalOpen(true);
  };

  const handleCreateNewRule = (e: React.FormEvent) => {
    e.preventDefault();
    const termNum = Number(newRuleForm.term);
    // 기수는 입력칸이 아니라 지금 보는 규칙에서 오는 값이라 칸 아래가 아닌 안내창으로 알린다.
    const termError = validateCohort(String(termNum));
    if (termError) {
      window.alert(
        '기준 규칙의 기수를 알 수 없어 새 규칙을 만들 수 없습니다. 기수가 있는 규칙을 고른 뒤 다시 만들어 주세요.',
      );
      return;
    }
    const name = newRuleForm.name.trim();
    if (!name) {
      setNewRuleNameError('규칙명을 입력해 주세요.');
      document.getElementById('new-rule-name')?.focus();
      return;
    }
    if (
      !window.confirm(
        `새 점수 규칙을 만들고 바로 적용할까요?\n지금 적용 중인 규칙은 적용이 끝나고, 목록에는 그대로 남습니다.`,
      )
    )
      return;
    createScoreRule({
      term: termNum,
      name,
      // shortcut: 적용 시기는 규칙을 고른 반기의 시작일이 정한다. 옛 API가 이 값을 요구해 오늘을 보내며, ATT-13으로 옮기면 뺀다.
      startDate: todayStr,
      endDate: null,
      description: newRuleForm.description,
      ...newRuleForm.scores,
    })
      .then((rule) => {
        onRulesChanged();
        reloadRuleSets();
        handleSelectRule(ruleIdOf(rule));
        setIsAddModalOpen(false);
      })
      .catch(alertApiError);
  };

  return (
    <div className="space-y-6">
      {/* ─── 1. Top Header ─── */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text="출결 점수 규칙" />
        </h1>
        <CreateButton
          label="규칙"
          aria-label="새 규칙"
          disabled={error !== null && safeRules.length === 0}
          onClick={() => handleOpenAddModal()}
        />
      </div>

      {/* ─── 2. 왼쪽: 규칙 목록 / 오른쪽: 고른 규칙의 상세 표 ─── */}
      {failure && safeRules.length > 0 && (
        <InlineLoadFailure
          failure={failure}
          title="점수 규칙을 다시 불러오지 못했습니다."
          onRetry={onRulesChanged}
        />
      )}
      {failure && safeRules.length === 0 ? (
        <LoadFailureNotice
          failure={failure}
          title="점수 규칙을 불러오지 못했습니다."
          isRetrying={isLoading}
          onRetry={onRulesChanged}
        />
      ) : (
        <SplitView
          listLabel="점수 규칙 목록"
          list={
            <div className="space-y-2">
              {/* 반기를 읽기 전이거나 못 읽으면 묶지 않고 규칙만 보인다. */}
              {(ruleSets ? RULE_GROUPS : [{ status: null, label: '' }]).map((group) => {
                const items = safeRules.filter(
                  (rule) => ruleGroupOf(seasonsOf(rule)) === group.status,
                );
                return items.length === 0 ? null : (
                  <div key={group.label} className="space-y-2">
                    {group.label && <p className={LIST_SECTION_TITLE}>{group.label}</p>}
                    {items.map((rule) => (
                      <SplitListItem
                        key={rule.id}
                        label={rule.name}
                        isSelected={rule.id === currentRule?.id}
                        onSelect={() => handleSelectRule(ruleIdOf(rule))}
                        action={
                          <RuleMenu
                            name={rule.name}
                            onEditTitle={() => {
                              setMetadataRule(rule);
                              setMetadataNameError(undefined);
                              setMetadataName(rule.name);
                            }}
                            onShowSeasons={ruleSets ? () => setSeasonsRule(rule) : undefined}
                          />
                        }
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          }
          isOpen={currentRule !== undefined}
          panelTitle={currentRule?.name ?? ''}
          titleTag={
            // 반기를 읽기 전이거나 못 읽으면 상태를 알 수 없어 태그를 두지 않는다.
            currentRule && ruleSets && <span className={CARD_TAG}>{ruleTagOf(currentSeasons)}</span>
          }
        >
          <div className="flex justify-end">
            <SearchInput ariaLabel="규칙 항목 검색" value={query} onChange={setQuery} />
          </div>
          {currentRule && (
            <ScoreRuleDetail rule={currentRule} columnResize={columnResize} query={query} />
          )}
        </SplitView>
      )}

      {seasonsRule && (
        <RuleSeasonsDialog seasons={seasonsOf(seasonsRule)} onClose={() => setSeasonsRule(null)} />
      )}

      {metadataRule &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-rule-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !isSavingMetadata) setMetadataRule(null);
            }}
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
          >
            <div className={`relative w-full max-w-md rounded-lg p-6 space-y-5 ${MODAL_SURFACE}`}>
              <div className="flex items-center justify-between">
                <h3 id="edit-rule-title" className="text-base font-bold text-slate-900">
                  규칙 제목 수정
                </h3>
                <button
                  type="button"
                  aria-label="규칙 제목 수정 닫기"
                  onClick={() => setMetadataRule(null)}
                  disabled={isSavingMetadata}
                  className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 cursor-pointer disabled:opacity-50"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="rule-settings-name"
                    className="text-xs font-semibold text-slate-500"
                  >
                    규칙 제목
                  </label>
                  <input
                    id="rule-settings-name"
                    type="text"
                    autoFocus
                    value={metadataName}
                    onChange={(event) => {
                      setMetadataName(event.target.value);
                      setMetadataNameError(undefined);
                    }}
                    aria-invalid={Boolean(metadataNameError)}
                    aria-describedby="rule-settings-name-error"
                    className={`mt-1.5 h-10 w-full rounded-sm border bg-white px-3 text-sm text-slate-900 outline-none transition-colors ${metadataNameError ? 'border-red-600!' : 'border-slate-200'}`}
                  />
                  <FieldError id="rule-settings-name-error" error={metadataNameError} />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveMetadata}
                    disabled={isSavingMetadata || metadataName.trim() === metadataRule.name}
                    className={PILL_OUTLINE}
                  >
                    적용
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* ─── 4. 점수 규칙 생성 모달 ─── */}
      {isAddModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-rule-title"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setIsAddModalOpen(false);
          }}
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div
            // 바깥 상자는 모서리를 둥글게 자르기만 하고, 스크롤은 가운데 영역에서 한다
            // (바깥에서 스크롤하면 스크롤 막대가 오른쪽 둥근 모서리를 덮는다).
            className={`flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg animate-in fade-in zoom-in-95 duration-150 ${MODAL_SURFACE}`}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 pt-5 pb-3">
              <h3 id="add-rule-title" className="text-base font-bold text-slate-900">
                점수 규칙 생성
              </h3>
              <button
                type="button"
                aria-label="규칙 등록 닫기"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded-sm text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form
              noValidate
              onSubmit={handleCreateNewRule}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
                <div>
                  <label
                    htmlFor="new-rule-name"
                    className="block text-xs font-semibold text-slate-500"
                  >
                    규칙명 <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="new-rule-name"
                    type="text"
                    value={newRuleForm.name}
                    onChange={(event) => {
                      setNewRuleForm((prev) => ({ ...prev, name: event.target.value }));
                      setNewRuleNameError(undefined);
                    }}
                    aria-invalid={Boolean(newRuleNameError)}
                    aria-describedby="new-rule-name-error"
                    className={`mt-1.5 h-9 w-full rounded-sm border bg-white px-3 text-sm font-normal text-slate-900 outline-none transition-colors ${newRuleNameError ? 'border-red-600!' : 'border-slate-200 hover:border-slate-300'}`}
                  />
                  <FieldError id="new-rule-name-error" error={newRuleNameError} />
                </div>

                {/* 상세 화면과 같은 표. 배점(과 횟수) 칸만 입력칸이고, 합산 값 등은 고친 값으로 바로 다시 계산된다. */}
                {ruleSectionsOf({ ...currentRule, ...newRuleForm.scores } as ScoreRule).map(
                  (section) => (
                    <RuleSectionTable
                      key={section.title}
                      section={section}
                      editor={{
                        values: newRuleForm.scores,
                        onChange: (field, value) =>
                          setNewRuleForm((prev) => ({
                            ...prev,
                            scores: { ...prev.scores, [field]: value },
                          })),
                      }}
                      columnResize={columnResize}
                    />
                  ),
                )}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-6 py-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className={`${PILL_BTN} text-slate-600 hover:bg-slate-100 hover:text-slate-900`}
                >
                  취소
                </button>
                <button type="submit" className={PILL_OUTLINE}>
                  등록 완료
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
