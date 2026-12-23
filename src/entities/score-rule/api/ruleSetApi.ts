import { api } from '@/shared/api/client';
import type { CreateRuleSet, RuleSetDetail, RuleSetList } from '../model/ruleSet';
import { readRuleSetDetail, readRuleSetList } from '../model/ruleSetResponse';

const BASE = '/api/v1/admin/attendance/score-rule-sets';
export const fetchScoreRuleSets = async (): Promise<RuleSetList> =>
  readRuleSetList(await api.get(BASE));
export const fetchScoreRuleSet = async (id: number): Promise<RuleSetDetail> =>
  readRuleSetDetail(await api.get(`${BASE}/${id}`));
export const createScoreRuleSet = async (input: CreateRuleSet): Promise<RuleSetDetail> =>
  readRuleSetDetail(await api.post(BASE, input));
export const renameScoreRuleSet = async (id: number, name: string): Promise<RuleSetDetail> =>
  readRuleSetDetail(await api.patch(`${BASE}/${id}`, { name }));
