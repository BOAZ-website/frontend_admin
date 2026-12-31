import type { ScoreRuleSetOption } from '@/entities/cohort/model/season';

export type UsedSeason = ScoreRuleSetOption['usedBySeasons'][number];

/** 규칙이 들어갈 묶음. 여러 반기가 쓰면 진행 중 → 진행 예정 → 종료 순으로 먼저 맞는 것을 고른다. */
export const ruleGroupOf = (seasons: readonly UsedSeason[]): UsedSeason['status'] | null =>
  (['ACTIVE', 'DRAFT', 'ARCHIVED'] as const).find((status) =>
    seasons.some((season) => season.status === status),
  ) ?? null;

/** 제목 옆 태그 글자. 진행 예정 반기만 쓰거나 고른 반기가 없으면 아직 쓴 적이 없어 미진행이다. */
export const ruleTagOf = (seasons: readonly UsedSeason[]): string => {
  if (seasons.some((season) => season.status === 'ACTIVE')) return '진행 중';
  return seasons.some((season) => season.status === 'ARCHIVED') ? '진행 완료' : '미진행';
};
