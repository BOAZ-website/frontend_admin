import { rulePointId, type RequiredRuleKeys, type RulePoints, type RuleScope } from './ruleSet';

const LABELS: Record<string, [string, string]> = {
  PRESENT: ['출석', '해당 활동 출석'],
  LATE: ['지각', '시작 후 15분 이내 입실'],
  EARLY_LEAVE: ['조퇴', '시작 1시간 이후부터 종료 전 퇴실'],
  EXCUSED_ABSENCE: ['사유결석', '사전 연락한 결석'],
  APPROVED_ABSENCE: ['인정결석', '인정 사유와 증빙 충족'],
  REMOTE: ['비대면 출석', '비대면 출석 인정'],
  UNEXCUSED_LATE: ['무단지각', '사전 연락 없는 지각·조퇴'],
  UNEXCUSED_ABSENCE: ['무단결석', '사전 연락 없는 결석'],
  FIRST_JOIN_BONUS: ['기본 활동점수', '부문별 최초 BASE 등록 시 한 번'],
  ADV_DUTY_UNMET: ['ADV 방학 의무 미이행', '멘멘 멘토와 BASE 세션 발표 모두 미참여'],
  PARALLEL_COMPLETE: ['병행 완료', '병행 활동을 끝까지 마침'],
  PARALLEL_QUIT: ['병행 포기', '불가항력 외 사유로 병행 포기'],
  PARALLEL_ABSENCE: ['병행 결석 초과', '연속 4주 또는 총 6회 이상 결석'],
  EXCUSED: ['인정 사유 지각·조퇴', '운영진이 인정한 지각·조퇴'],
  FORCE_MAJEURE: ['불가항력', '운영진이 불가항력 사유 인정'],
  FIRST_ONLY: ['온라인 1차만 출석', '온라인 컨퍼런스에서 1차만 출석'],
  SECOND_ONLY: ['온라인 2차만 출석', '온라인 컨퍼런스에서 2차만 출석'],
  STUDY_PERFECT: ['개근', '계획 회차 기준 출석률 100% · 최소 회차 충족'],
  STUDY_COMPLETE: ['이수', '계획 회차 기준 출석률 70% 이상 100% 미만 · 최소 회차 충족'],
  STUDY_FAIL: ['미이수', '출석률 70% 미만 또는 운영 종료 후 최소 회차 미달'],
  STUDY_NONE_COMPLETED: ['방학 스터디 미이수', '방학 스터디를 하나도 이수하지 못하면 한 번'],
  STUDY_LEADER: ['스터디 팀장', '최소 회차를 충족한 스터디마다'],
  STUDY_CHINBA_PRESENT: ['친바', '인정 출석 한 건마다'],
};
export const ruleLabel = (key: string) => LABELS[key]?.[0] ?? key;
export interface RuleSetRow {
  id: string;
  label: string;
  condition: string;
  value: number | null;
  fixed?: boolean;
}
export interface RuleSetSection {
  id: string;
  title: string;
  rows: RuleSetRow[];
  conference?: boolean;
}

/** 차수 열은 같은 scope/key를 참조한다. 차수별 점수 키를 새로 만들지 않는다. */
export function ruleSetSectionsOf(
  rules: readonly RulePoints[],
  required: readonly RequiredRuleKeys[] = [],
): RuleSetSection[] {
  const values = new Map(rules.map((r) => [rulePointId(r.scope, r.rule_key), r.points]));
  const keysOf = (scope: RuleScope) => [
    ...new Set([
      ...(required.find((r) => r.scope === scope)?.rule_keys ?? []),
      ...rules.filter((r) => r.scope === scope).map((r) => r.rule_key),
    ]),
  ];
  const rowsOf = (scope: RuleScope): RuleSetRow[] =>
    keysOf(scope).map((key) => {
      const id = rulePointId(scope, key);
      let condition = LABELS[key]?.[1] ?? '점수 규칙';
      if (scope === 'EVENT_NEWBIE' && key === 'EXCUSED_ABSENCE') condition = '운영진이 인정한 결석';
      if (scope === 'EVENT_NEWBIE' && key === 'UNEXCUSED_ABSENCE')
        condition = '선발 취소는 운영진이 별도 처리';
      return { id, label: ruleLabel(key), condition, value: values.get(id) ?? null };
    });
  const newbie = rowsOf('EVENT_NEWBIE');
  return [
    {
      id: 'session',
      title: '출결 및 기본 감점',
      rows: rowsOf('SESSION'),
    },
    {
      id: 'general',
      title: '일반 행사',
      rows: rowsOf('EVENT_GENERAL'),
    },
    {
      id: 'newbie',
      title: '신입 특칙형 행사 · BASE',
      rows: newbie,
    },
    {
      id: 'conference-base',
      title: '컨퍼런스 · 신입 BASE',
      conference: true,
      rows: newbie
        .filter((r) => !r.id.endsWith(':FIRST_ONLY') && !r.id.endsWith(':SECOND_ONLY'))
        .map((r) => (r.id.endsWith(':PRESENT') ? { ...r, value: 0, fixed: true } : r)),
    },
    {
      id: 'conference-adv',
      title: '컨퍼런스 · ADV',
      conference: true,
      rows: rowsOf('EVENT_CHECK'),
    },
    {
      id: 'conference-online',
      title: '온라인 컨퍼런스 특칙',
      rows: newbie.filter((r) => r.id.endsWith(':FIRST_ONLY') || r.id.endsWith(':SECOND_ONLY')),
    },
    {
      id: 'study',
      title: '스터디',
      rows: rowsOf('STUDY'),
    },
  ].filter((section) => section.rows.length > 0);
}
