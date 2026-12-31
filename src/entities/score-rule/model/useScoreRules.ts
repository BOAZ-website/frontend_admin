import { isApiError } from '@/shared/api/apiError';
import { useLoaded } from '@/shared/lib/useLoaded';

import { fetchAppliedScoreRule, fetchScoreRules } from '../api/scoreRuleApi';
import type { ScoreRule } from './types';

export interface ScoreRulesState {
  /** 모든 점수 규칙(큰 기수부터). 읽는 중이거나 로그인 전이면 빈 배열. */
  rules: ScoreRule[];
  /** 현재 반기에 적용되는 규칙. 읽는 중이거나 없으면 null. */
  appliedRule: ScoreRule | null;
  /** 다시 읽는 동안에도 앞선 오류는 새 결과가 올 때까지 남는다. */
  error: Error | null;
  isLoading: boolean;
  /** 규칙을 바꾼 뒤 다시 읽는다. */
  reload: () => void;
}

const NO_RULES: ScoreRule[] = [];

function loadScoreRules() {
  // 현재 반기 규칙이 아직 없는 것(SCORE_RULE_NOT_FOUND)은 정상 상태라 null로 두고, 다른 오류는 그대로 알린다.
  const applied = fetchAppliedScoreRule().catch((error: unknown) => {
    if (isApiError(error, { code: 'SCORE_RULE_NOT_FOUND' })) return null;
    throw error;
  });
  return Promise.all([fetchScoreRules(), applied]).then(([rules, appliedRule]) => ({
    rules,
    appliedRule,
  }));
}

/**
 * 점수 규칙을 API에서 읽는다. 규칙의 원본은 DB이며 화면은 이 값을 그대로 쓴다.
 * loginKey는 로그인할 때마다 다른 값이고, null(로그인 전)이면 읽지 않는다.
 */
export function useScoreRules(loginKey: string | null): ScoreRulesState {
  const { data, error, isLoading, reload } = useLoaded(loginKey, loadScoreRules);
  return {
    rules: data?.rules ?? NO_RULES,
    appliedRule: data?.appliedRule ?? null,
    error,
    isLoading,
    reload,
  };
}
