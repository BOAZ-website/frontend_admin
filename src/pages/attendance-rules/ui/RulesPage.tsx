import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Settings, X } from 'lucide-react';

import { createScoreRule, updateScoreRule } from '@/entities/score-rule/api/scoreRuleApi';
import { formatDateRange } from '@/entities/score-rule/model/lib';
import type { ScoreRule } from '@/entities/score-rule/model/types';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { alertApiError } from '@/shared/lib/alertApiError';
import { todayKst } from '@/shared/lib/clock';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { validateCohort } from '@/shared/lib/inputFormat';
import { InlineLoadFailure } from '@/shared/ui/status/InlineLoadFailure';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FieldError } from '@/shared/ui/field/FieldError';
import { MODAL_SURFACE } from '@/shared/ui/modalStyles';
import { PILL_BTN, PILL_OUTLINE } from '@/shared/ui/systemStyles';
import { SplitListItem, SplitView } from '@/shared/ui/SplitView';
import { Tooltip } from '@/shared/ui/Tooltip';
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

interface RulesPageProps {
  /** DB의 점수 규칙(API 응답). */
  rules: ScoreRule[];
  /** 규칙 읽기 오류. */
  error: Error | null;
  isLoading: boolean;
  /** 규칙을 저장하거나 생성한 뒤 목록을 다시 읽게 한다. */
  onRulesChanged: () => void;
}

function ruleIdOf(rule: ScoreRule): string {
  if (!rule.id) throw new Error('규칙 id가 없습니다.');
  return rule.id;
}

type RuleField = 'name' | 'startDate' | 'endDate';
type RuleFieldErrors = Partial<Record<RuleField, string>>;

/** 오류가 났을 때 포커스를 옮길 칸 순서. 칸 id는 창마다 다르다(settings·new). */
const RULE_FIELD_ORDER: readonly RuleField[] = ['name', 'startDate', 'endDate'];
const ruleFieldId = (scope: 'rule-settings' | 'new-rule', field: RuleField) =>
  `${scope}-${field === 'startDate' ? 'start' : field === 'endDate' ? 'end' : 'name'}`;

/** 칸마다 틀린 곳을 모아 돌려준다. 하나도 없으면 빈 객체다. */
function ruleErrorsOf(
  nameError: string,
  name: string,
  startDate: string,
  endDate: string | null | undefined,
): RuleFieldErrors {
  const errors: RuleFieldErrors = {};
  if (!name.trim()) errors.name = nameError;
  if (!startDate) errors.startDate = '적용 시작일을 입력해 주세요.';
  else if (endDate && endDate < startDate) {
    errors.endDate = '적용 종료일은 시작일보다 빠를 수 없습니다.';
  }
  return errors;
}

/** 오류가 있는 첫 칸으로 포커스를 옮긴다. */
function focusFirstRuleError(scope: 'rule-settings' | 'new-rule', errors: RuleFieldErrors) {
  const first = RULE_FIELD_ORDER.find((field) => errors[field]);
  if (first) document.getElementById(ruleFieldId(scope, first))?.focus();
}

/** 규칙 생성 창의 배점 입력값. 지금 보고 있는 규칙의 배점을 그대로 가져와 고친다. */
function scoresOf(rule: ScoreRule | undefined): Record<ScoreField, number> {
  return Object.fromEntries(
    SCORE_FIELDS.map((field) => [field.key, rule ? scoreOf(rule, field.key) : field.default]),
  ) as Record<ScoreField, number>;
}

export function RulesPage({ rules, error, isLoading, onRulesChanged }: RulesPageProps) {
  const todayStr = useMemo(() => todayKst(), []);
  const failure = toLoadFailure(error);

  // 규칙은 DB에서 기수·기간·버전이 모두 채워져 내려온다.
  const safeRules = rules;

  // 고르기 전('')에는 적용 중인 규칙을 보인다.
  const [selectedRuleId, setSelectedRuleId] = useState('');
  // 점수 규칙 표의 열 너비. 모든 절의 표(규칙 생성 창 포함)가 같은 너비를 함께 써서 열이 위아래로 맞는다.
  const columnResize = useColumnResize({
    columnIds: RULE_COLUMNS.map((column) => column.key),
    storageKey: 'boaz_table_columns:score-rules',
  });
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [metadataRule, setMetadataRule] = useState<ScoreRule | null>(null);
  const [metadata, setMetadata] = useState({ name: '', startDate: '', endDate: '' });
  const [isSavingMetadata, setIsSavingMetadata] = useState(false);
  const [metadataErrors, setMetadataErrors] = useState<RuleFieldErrors>({});
  const [newRuleErrors, setNewRuleErrors] = useState<RuleFieldErrors>({});

  // 현재 선택된 버전의 규칙
  const currentRule = useMemo(() => {
    return (
      safeRules.find((r) => r.id === selectedRuleId) ??
      safeRules.find((r) => r.status === 'ACTIVE') ??
      safeRules[0]
    );
  }, [safeRules, selectedRuleId]);

  const handleSaveMetadata = () => {
    if (!metadataRule || isSavingMetadata) return;
    const errors = ruleErrorsOf(
      '규칙 제목을 입력해 주세요.',
      metadata.name,
      metadata.startDate,
      metadata.endDate,
    );
    setMetadataErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstRuleError('rule-settings', errors);
      return;
    }
    if (!window.confirm('규칙 이름과 적용 기간을 바꿀까요?\n배점은 그대로 남습니다.')) return;

    setIsSavingMetadata(true);
    updateScoreRule(ruleIdOf(metadataRule), {
      name: metadata.name.trim(),
      startDate: metadata.startDate,
      endDate: metadataRule.status === 'ACTIVE' ? null : metadata.endDate || null,
    })
      .then(() => {
        setMetadataRule(null);
        onRulesChanged();
      })
      .catch(alertApiError)
      .finally(() => setIsSavingMetadata(false));
  };

  // 신규 규칙 생성 폼 상태. 배점은 지금 보고 있는 규칙의 값에서 시작한다.
  const [newRuleForm, setNewRuleForm] = useState({
    term: currentRule?.term ?? 0,
    name: `Version ${Math.max(0, ...safeRules.map((rule) => rule.version)) + 1}`,
    startDate: todayStr,
    description: '',
    scores: scoresOf(currentRule),
  });

  const handleOpenAddModal = () => {
    const currentTerm = currentRule?.term ?? safeRules[0]?.term ?? 0;
    const nextVersion = Math.max(0, ...safeRules.map((rule) => rule.version)) + 1;

    setNewRuleForm({
      term: currentTerm,
      name: `Version ${nextVersion}`,
      startDate: todayStr,
      description: '',
      scores: scoresOf(currentRule),
    });
    setNewRuleErrors({});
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
    const errors = ruleErrorsOf(
      '규칙명을 입력해 주세요.',
      newRuleForm.name,
      newRuleForm.startDate,
      null,
    );
    setNewRuleErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstRuleError('new-rule', errors);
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
      name: newRuleForm.name.trim(),
      startDate: newRuleForm.startDate,
      endDate: null,
      description: newRuleForm.description,
      ...newRuleForm.scores,
    })
      .then((rule) => {
        onRulesChanged();
        setSelectedRuleId(ruleIdOf(rule));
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
              {safeRules.map((rule) => (
                <SplitListItem
                  key={rule.id}
                  label={rule.name}
                  isSelected={rule.id === currentRule?.id}
                  onSelect={() => setSelectedRuleId(ruleIdOf(rule))}
                  action={
                    // 목록 오른쪽 끝에 붙은 버튼이라 말풍선을 버튼 오른쪽 끝에 맞춘다.
                    <Tooltip label="규칙 정보 수정" align="end">
                      <button
                        type="button"
                        onClick={() => {
                          setMetadataRule(rule);
                          setMetadataErrors({});
                          setMetadata({
                            name: rule.name,
                            startDate: rule.startDate,
                            endDate: rule.status === 'ACTIVE' ? '' : (rule.endDate ?? ''),
                          });
                        }}
                        aria-label={`Version ${rule.version} 규칙 정보 수정`}
                        className="shrink-0 rounded-sm p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                      >
                        <Settings size={14} aria-hidden="true" />
                      </button>
                    </Tooltip>
                  }
                />
              ))}
            </div>
          }
          isOpen={currentRule !== undefined}
          panelTitle={currentRule?.name ?? ''}
        >
          {currentRule && (
            <>
              <p className="text-xs text-slate-500">
                {formatDateRange(currentRule.startDate, currentRule.endDate)}
              </p>
              <ScoreRuleDetail rule={currentRule} columnResize={columnResize} />
            </>
          )}
        </SplitView>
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
                  규칙 설정 변경
                </h3>
                <button
                  type="button"
                  aria-label="규칙 정보 수정 닫기"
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
                    value={metadata.name}
                    onChange={(event) => {
                      setMetadata((prev) => ({ ...prev, name: event.target.value }));
                      setMetadataErrors((prev) => ({ ...prev, name: undefined }));
                    }}
                    aria-invalid={Boolean(metadataErrors.name)}
                    aria-describedby="rule-settings-name-error"
                    className={`mt-1.5 h-10 w-full rounded-sm border bg-white px-3 text-sm text-slate-900 outline-none transition-colors ${metadataErrors.name ? 'border-red-600!' : 'border-slate-200'}`}
                  />
                  <FieldError id="rule-settings-name-error" error={metadataErrors.name} />
                </div>
                <div>
                  <div
                    className={`grid gap-3 ${metadataRule.status === 'ACTIVE' ? 'grid-cols-1' : 'grid-cols-2'}`}
                  >
                    <div>
                      <label
                        htmlFor="rule-settings-start"
                        className="block text-xs font-semibold text-slate-500"
                      >
                        시작일
                      </label>
                      <input
                        id="rule-settings-start"
                        type="date"
                        value={metadata.startDate}
                        onChange={(event) => {
                          setMetadata((prev) => ({ ...prev, startDate: event.target.value }));
                          // 종료일이 시작일보다 빠르다는 오류는 시작일을 고치면 사라진다.
                          setMetadataErrors((prev) => ({
                            ...prev,
                            startDate: undefined,
                            endDate: undefined,
                          }));
                        }}
                        aria-invalid={Boolean(metadataErrors.startDate)}
                        aria-describedby="rule-settings-start-error"
                        className={`mt-1.5 h-10 w-full rounded-sm border bg-white px-2.5 text-sm text-slate-900 outline-none transition-colors ${metadataErrors.startDate ? 'border-red-600!' : 'border-slate-200'}`}
                      />
                      <FieldError id="rule-settings-start-error" error={metadataErrors.startDate} />
                    </div>
                    {metadataRule.status !== 'ACTIVE' && (
                      <div>
                        <label
                          htmlFor="rule-settings-end"
                          className="block text-xs font-semibold text-slate-500"
                        >
                          종료일
                        </label>
                        <input
                          id="rule-settings-end"
                          type="date"
                          value={metadata.endDate}
                          onChange={(event) => {
                            setMetadata((prev) => ({ ...prev, endDate: event.target.value }));
                            setMetadataErrors((prev) => ({ ...prev, endDate: undefined }));
                          }}
                          aria-invalid={Boolean(metadataErrors.endDate)}
                          aria-describedby="rule-settings-end-error"
                          className={`mt-1.5 h-10 w-full rounded-sm border bg-white px-2.5 text-sm text-slate-900 outline-none transition-colors ${metadataErrors.endDate ? 'border-red-600!' : 'border-slate-200'}`}
                        />
                        <FieldError id="rule-settings-end-error" error={metadataErrors.endDate} />
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveMetadata}
                    disabled={
                      isSavingMetadata ||
                      (metadata.name.trim() === metadataRule.name &&
                        metadata.startDate === metadataRule.startDate &&
                        metadata.endDate === (metadataRule.endDate ?? ''))
                    }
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
                <div className="grid grid-cols-2 gap-3">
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
                        setNewRuleErrors((prev) => ({ ...prev, name: undefined }));
                      }}
                      aria-invalid={Boolean(newRuleErrors.name)}
                      aria-describedby="new-rule-name-error"
                      className={`mt-1.5 h-9 w-full rounded-sm border bg-white px-3 text-sm font-normal text-slate-900 outline-none transition-colors ${newRuleErrors.name ? 'border-red-600!' : 'border-slate-200 hover:border-slate-300'}`}
                    />
                    <FieldError id="new-rule-name-error" error={newRuleErrors.name} />
                  </div>
                  <div>
                    <label
                      htmlFor="new-rule-start"
                      className="block text-xs font-semibold text-slate-500"
                    >
                      시작일 <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="new-rule-start"
                      type="date"
                      value={newRuleForm.startDate}
                      onChange={(e) => {
                        setNewRuleForm((prev) => ({ ...prev, startDate: e.target.value }));
                        setNewRuleErrors((prev) => ({ ...prev, startDate: undefined }));
                      }}
                      aria-invalid={Boolean(newRuleErrors.startDate)}
                      aria-describedby="new-rule-start-error"
                      className={`mt-1.5 h-9 w-full rounded-sm border bg-white px-3 text-sm font-normal text-slate-900 outline-none transition-colors ${newRuleErrors.startDate ? 'border-red-600!' : 'border-slate-200 hover:border-slate-300'}`}
                    />
                    <FieldError id="new-rule-start-error" error={newRuleErrors.startDate} />
                  </div>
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
