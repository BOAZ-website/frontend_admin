import type { SeasonScoreKind, SeasonScoreRow } from './seasonScoreDto';

/**
 * ATT-72 한 행을 실점수(가점 제외), 총 점수(가점 포함), 가점으로 나눈다(ATT-79 `rows[].score`와 같은 식).
 * 가점은 스터디장 가점(STUDY_LEADER)과 친바 가점(STUDY_CHINBA_PRESENT)이다.
 */
export function seasonScoreParts(row: Pick<SeasonScoreRow, 'scores' | 'total_score'>) {
  const subtotalOf = (kind: SeasonScoreKind) =>
    row.scores.find((score) => score.kind === kind)?.subtotal ?? 0;
  const studyDetailOf = (ruleKey: string) =>
    (row.scores.find((score) => score.kind === 'STUDY')?.details ?? [])
      .filter((detail) => detail.rule_key === ruleKey)
      .reduce((sum, detail) => sum + detail.subtotal, 0);
  const study_leader_bonus = studyDetailOf('STUDY_LEADER');
  const chinba_bonus = studyDetailOf('STUDY_CHINBA_PRESENT');
  const bonus = study_leader_bonus + chinba_bonus;
  return {
    session_score: subtotalOf('SESSION'),
    event_score: subtotalOf('EVENT'),
    study_score: subtotalOf('STUDY') - bonus,
    real_score: row.total_score - bonus,
    total_score: row.total_score,
    study_leader_bonus,
    chinba_bonus,
  };
}
