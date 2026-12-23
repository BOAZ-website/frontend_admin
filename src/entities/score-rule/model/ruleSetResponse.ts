import { ApiError } from '@/shared/api/apiError';
import { RULE_SCOPES, validPoints, type RuleSetDetail, type RuleSetList } from './ruleSet';

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const integer = (value: unknown, min = 0) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
const validScope = (value: unknown) => RULE_SCOPES.some((scope) => scope === value);
function validSet(value: unknown): boolean {
  if (!object(value)) return false;
  return (
    integer(value.id, 1) &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    integer(value.calc_version, 1) &&
    integer(value.unexcused_late_bundle_size, 1) &&
    integer(value.study_complete_max_absences) &&
    typeof value.created_at === 'string' &&
    !Number.isNaN(Date.parse(value.created_at)) &&
    object(value.created_by) &&
    integer(value.created_by.admin_id) &&
    typeof value.created_by.name === 'string' &&
    Array.isArray(value.used_by_seasons) &&
    value.used_by_seasons.every(
      (season) =>
        object(season) &&
        integer(season.season_id, 1) &&
        typeof season.name === 'string' &&
        ['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(String(season.status)),
    )
  );
}
function dataOf(response: unknown): unknown {
  if (
    !object(response) ||
    !integer(response.status, 200) ||
    Number(response.status) >= 300 ||
    !('data' in response)
  )
    return invalid();
  return response.data;
}
function invalid(): never {
  throw new ApiError(
    502,
    'INVALID_RESPONSE',
    '점수 규칙 응답을 확인하지 못했습니다. 목록을 다시 조회해 주세요.',
  );
}
export function readRuleSetList(response: unknown): RuleSetList {
  const data = dataOf(response);
  if (!object(data) || !Array.isArray(data.rule_sets) || !Array.isArray(data.required_rule_keys))
    return invalid();
  const scopes = new Set<string>();
  if (
    !data.rule_sets.every(
      (row) => validSet(row) && object(row) && typeof row.is_used_by_active_season === 'boolean',
    ) ||
    new Set(data.rule_sets.map((row) => row.id)).size !== data.rule_sets.length ||
    !data.required_rule_keys.every((row) => {
      if (
        !object(row) ||
        !validScope(row.scope) ||
        scopes.has(String(row.scope)) ||
        !Array.isArray(row.rule_keys) ||
        !row.rule_keys.length ||
        !row.rule_keys.every((key) => typeof key === 'string' && key.length > 0) ||
        new Set(row.rule_keys).size !== row.rule_keys.length
      )
        return false;
      scopes.add(String(row.scope));
      return true;
    }) ||
    scopes.size !== RULE_SCOPES.length
  )
    return invalid();
  return data as unknown as RuleSetList;
}
export function readRuleSetDetail(response: unknown): RuleSetDetail {
  const data = dataOf(response);
  if (!object(data) || !validSet(data) || !Array.isArray(data.rules)) return invalid();
  const keys = new Set<string>();
  if (
    !data.rules.every((row) => {
      if (
        !object(row) ||
        !integer(row.rule_id, 1) ||
        !validScope(row.scope) ||
        typeof row.rule_key !== 'string' ||
        !row.rule_key ||
        typeof row.points !== 'number' ||
        !validPoints(row.points)
      )
        return false;
      const key = `${row.scope}:${row.rule_key}`;
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    })
  )
    return invalid();
  return data as unknown as RuleSetDetail;
}
