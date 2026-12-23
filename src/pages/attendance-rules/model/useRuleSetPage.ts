import { useState } from 'react';
import { fetchMyAccount } from '@/entities/admin-account/api/adminAccountApi';
import {
  createScoreRuleSet,
  fetchScoreRuleSet,
  fetchScoreRuleSets,
  renameScoreRuleSet,
} from '@/entities/score-rule/api/ruleSetApi';
import {
  defaultRulePoints,
  rulePointId,
  validPoints,
  type CreateRuleSet,
  type RuleSetDetail,
  type RuleSetSummary,
} from '@/entities/score-rule/model/ruleSet';
import { ruleLabel } from '@/entities/score-rule/model/ruleSetPresentation';
import { useLoaded } from '@/shared/lib/useLoaded';
import { alertApiError } from '@/shared/lib/alertApiError';
import { isApiError, isResultUnknownError } from '@/shared/api/apiError';

const loadMe = () => fetchMyAccount();
const loadList = () => fetchScoreRuleSets();
const loadDetail = (id: string) => fetchScoreRuleSet(Number(id));
export const nameError = (name: string) =>
  !name.trim() || name.trim().length > 50 ? '규칙 이름은 1~50자로 입력해 주세요.' : '';
interface Draft {
  base: RuleSetDetail | null;
  name: string;
  bundle: string;
  values: Record<string, string>;
  /** 처음 채운 입력의 스냅샷. 닫을 때 바뀐 게 있는지 비교한다. */
  initial: string;
}
const snapshotOf = ({ name, bundle, values }: Omit<Draft, 'base' | 'initial'>) =>
  JSON.stringify({ name, bundle, values });

export function useRuleSetPage() {
  const me = useLoaded('score-rule-account', loadMe);
  const canRead = me.data?.effective_permissions.includes('SCORE_RULE_READ') === true;
  const canWrite = me.data?.effective_permissions.includes('SCORE_RULE_WRITE') === true;
  const list = useLoaded(canRead ? 'score-rule-sets' : null, loadList);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const selectedId =
    pickedId ??
    list.data?.rule_sets.find((rule) => rule.is_used_by_active_season)?.id ??
    list.data?.rule_sets[0]?.id ??
    null;
  const detail = useLoaded(canRead && selectedId !== null ? String(selectedId) : null, loadDetail);
  const [rename, setRename] = useState<{ id: number; name: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const reload = () => {
    list.reload();
    detail.reload();
  };
  const required = list.data?.required_rule_keys ?? [];

  const close = () => {
    if (saving) return;
    if (
      draft &&
      !uncertain &&
      snapshotOf(draft) !== draft.initial &&
      !window.confirm('입력 중인 새 버전을 저장하지 않고 닫을까요?')
    )
      return;
    setDraft(null);
    setRename(null);
    setFieldError('');
    setUncertain(false);
  };
  const openCreate = () => {
    if (
      saving ||
      list.isLoading ||
      list.error ||
      (selectedId !== null && (!detail.data || detail.isLoading || detail.error))
    )
      return;
    const base = selectedId === null ? null : detail.data;
    const stored = new Map(
      base?.rules.map((rule) => [rulePointId(rule.scope, rule.rule_key), String(rule.points)]),
    );
    const values: Record<string, string> = Object.fromEntries(
      required.flatMap(({ scope, rule_keys: keys }) =>
        keys.map((key) => {
          const id = rulePointId(scope, key);
          return [id, stored.get(id) ?? (base ? '' : String(defaultRulePoints(scope, key)))];
        }),
      ),
    );
    for (const [id, value] of stored) values[id] = value;
    const bundle = String(base?.unexcused_late_bundle_size ?? 3);
    setDraft({ base, name: '', bundle, values, initial: snapshotOf({ name: '', bundle, values }) });
    setFieldError('');
    setUncertain(false);
  };
  const saveFailure = (error: unknown) => {
    alertApiError(error);
    if (
      !isApiError(error) ||
      error.status >= 500 ||
      error.code === 'INVALID_RESPONSE' ||
      isResultUnknownError(error)
    ) {
      setUncertain(true);
      reload();
    }
  };
  const saveName = async () => {
    if (!rename || saving || !canWrite || uncertain) return;
    const error = nameError(rename.name);
    setFieldError(error);
    if (error) {
      document.getElementById('rule-name')?.focus();
      return;
    }
    setSaving(true);
    try {
      await renameScoreRuleSet(rename.id, rename.name.trim());
      setRename(null);
      reload();
    } catch (error) {
      saveFailure(error);
    } finally {
      setSaving(false);
    }
  };
  const saveVersion = async () => {
    if (!draft || saving || !canWrite || uncertain) return;
    let error = nameError(draft.name);
    const bundle = Number(draft.bundle);
    if (!error && (!draft.bundle.trim() || !Number.isSafeInteger(bundle) || bundle < 1))
      error = '무단지각 묶음 수는 1 이상의 정수로 입력해 주세요.';
    const original = new Map(
      draft.base?.rules.map((rule) => [rulePointId(rule.scope, rule.rule_key), rule.points]),
    );
    const rules: CreateRuleSet['rules'] = [];
    for (const { scope, rule_keys: keys } of required)
      for (const key of keys) {
        const id = rulePointId(scope, key),
          raw = draft.values[id] ?? '',
          points = Number(raw);
        if (!error && (!raw.trim() || !validPoints(points)))
          error = `${ruleLabel(key)} 점수를 -999.99~999.99, 소수 둘째 자리까지 입력해 주세요.`;
        if (!draft.base || original.get(id) !== points)
          rules.push({ scope, rule_key: key, points });
      }
    if (!error && required.length === 0) error = '필수 점수 항목을 불러온 뒤 다시 시도해 주세요.';
    setFieldError(error);
    if (error) {
      document.querySelector<HTMLInputElement>('#score-rule-form input:invalid')?.focus();
      return;
    }
    if (!window.confirm('새 점수 규칙 버전을 저장할까요? 기존 버전과 반기 설정은 바뀌지 않습니다.'))
      return;
    const request: CreateRuleSet = {
      name: draft.name.trim(),
      rules,
      unexcused_late_bundle_size: bundle,
      ...(draft.base ? { base_rule_set_id: draft.base.id } : { study_complete_max_absences: 2 }),
    };
    setSaving(true);
    try {
      const created = await createScoreRuleSet(request);
      setDraft(null);
      setPickedId(created.id);
      reload();
    } catch (error) {
      saveFailure(error);
    } finally {
      setSaving(false);
    }
  };
  const editName = (rule: RuleSetSummary) => {
    setRename({ id: rule.id, name: rule.name });
    setFieldError('');
    setUncertain(false);
  };

  return {
    me,
    canRead,
    canWrite,
    list,
    selectedId,
    detail,
    rename,
    draft,
    saving,
    fieldError,
    uncertain,
    required,
    close,
    openCreate,
    saveName,
    saveVersion,
    editName,
    setPickedId,
    setRename,
    setDraft,
    setFieldError,
  };
}
