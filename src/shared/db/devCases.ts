/**
 * 개발용 패널(DevClockPanel)의 "경우 바로가기" 목록. 개발용 시드(db/*-seed-dev.sql)가 만든 경우와 그것이 보이는 곳을 적는다.
 * 화면 안의 선택(반기, 방학·학기, 그룹, 회차)은 각 화면이 저장해 두고 다시 읽는 값(boaz_*)을 미리 써서 맞춘다.
 * 행사 출결은 반기를 저장하지 않아 화면까지만 연다. 그때는 where의 글자를 보고 고른다.
 * 가리키는 그룹과 회원이 시드에 있는지는 tests/devCases.test.ts가 검사한다. 배포 빌드에는 들어가지 않는다.
 */
import type { ActivePage } from '@/shared/config/activePage';
import type { StorageArea } from '@/shared/lib/storage';

import type { DevScenario } from './devScenarios';

type Period = 'VACATION' | 'SEMESTER';

export interface DevCase {
  label: string;
  /** 어디서 보이는지: 그룹이나 회원 이름, 회차나 주차. 회원을 가리키면 그 이름이 들어 있어야 한다. */
  where: string;
  page: Extract<ActivePage, 'att-session' | 'att-adv' | 'att-study' | 'att-events' | 'att-scores'>;
  /** 반기 id(BASE 기수). */
  seasonId: 25 | 26 | 27;
  period?: Period;
  /** 그룹 id(activity_group.id, BASE는 base_tracks.id)나 행사 id, ADV 부문 전체는 TRACK:<부문>이다. 없으면 총점수 집계다. */
  targetId?: string;
  /** 회차나 주차. 없으면 전체다. */
  week?: number;
  /** where에 이름을 적은 회원 id. */
  memberIds?: readonly number[];
  /** 점수 집계에서 고를 활동. */
  term?: 'BASE' | 'ADV';
  /** 업무상 오늘이 이 날짜 이후일 때만 맞는 경우(그 전에는 미래 기록이다). */
  from?: string;
  /** 업무상 오늘이 이 날짜까지일 때만 보이는 경우. */
  until?: string;
  /** 26-2가 진행 중일 때만 보이는 경우. */
  needsActiveSeason?: true;
  /** 이 시나리오에서만 보이는 경우. */
  scenarioId?: string;
}

/** 반기 표기와 그 반기에 ADV를 진행하는 기수. 시드의 activity_season과 같다. */
const SEASONS: Record<DevCase['seasonId'], { name: string; advTerm: number }> = {
  25: { name: '25-2', advTerm: 24 },
  26: { name: '26-1', advTerm: 25 },
  27: { name: '26-2', advTerm: 26 },
};

/** 화면에 보일 이름. 어느 반기를 봐야 하는지 앞에 적는다. */
export const devCaseTitle = (item: DevCase) => `${SEASONS[item.seasonId].name}, ${item.label}`;

const study = (
  seasonId: DevCase['seasonId'],
  period: Period,
  targetId: string,
  label: string,
  where: string,
  rest: Partial<DevCase> = {},
): DevCase => ({
  page: 'att-study',
  seasonId,
  period,
  targetId,
  label: `스터디: ${label}`,
  where,
  ...rest,
});

export const DEV_CASES: readonly DevCase[] = [
  // ── 26-2 스터디 ──
  study(
    27,
    'SEMESTER',
    '39',
    '최소 회차로 끝난 스터디',
    '학기, 데이터 모델링 기초, 10회차 모두 승인',
    { from: '2026-11-16' },
  ),
  study(
    27,
    'SEMESTER',
    '40',
    '13회차 진행 중',
    '학기, 머신러닝 실전, 7회차까지 승인, 8회차 승인 대기',
    { from: '2026-11-02', needsActiveSeason: true },
  ),
  study(27, 'SEMESTER', '41', '모두 승인 전', '학기, 통계 다시 보기, 1~3회차 승인 대기', {
    from: '2026-09-21',
    needsActiveSeason: true,
  }),
  study(27, 'SEMESTER', '41', '판정 전', '학기, 통계 다시 보기, 인정된 회차가 없음', {
    from: '2026-09-21',
    until: '2026-12-13',
  }),
  study(27, 'SEMESTER', '41', '수료 회원이 스터디장', '학기, 통계 다시 보기, 황지유', {
    memberIds: [1008],
    from: '2026-09-07',
  }),
  study(27, 'SEMESTER', '42', '운영진 직접 입력 완료', '학기, 클라우드 실습, 2회차', {
    week: 2,
    from: '2026-10-22',
  }),
  study(27, 'SEMESTER', '42', '운영진 일부만 입력', '학기, 클라우드 실습, 3회차', {
    week: 3,
    from: '2026-10-22',
  }),
  study(27, 'SEMESTER', '42', '제출하지 않은 회차', '학기, 클라우드 실습, 4회차', {
    week: 4,
    from: '2026-10-22',
  }),
  study(27, 'SEMESTER', '42', '지각 제출 승인 대기', '학기, 클라우드 실습, 5회차', {
    week: 5,
    from: '2026-10-22',
    needsActiveSeason: true,
  }),
  study(27, 'SEMESTER', '5', '기록이 없는 스터디', '학기, LLM Agent & RAG 스터디'),
  study(27, 'VACATION', '23', '방학 멘멘 모두 승인', '방학, 분석 부문 B조, 7회차'),
  study(27, 'VACATION', '1', '정정 제출 승인 대기', '방학, 분석 부문 A조, 2회차', {
    week: 2,
    scenarioId: 'study-correction',
  }),
  // ── 26-2 BASE, ADV ──
  {
    page: 'att-session',
    seasonId: 27,
    period: 'VACATION',
    targetId: 'base_27_analysis',
    label: 'BASE: 출결 상태 종류',
    where: '분석, 전체 주차(무단지각, 조퇴, 인정결석, 무단결석)',
  },
  {
    page: 'att-session',
    seasonId: 27,
    period: 'VACATION',
    targetId: 'base_27_analysis',
    memberIds: [48],
    label: 'BASE: 무단지각 3회 누적',
    where: '분석, 전체 주차, 도현진',
  },
  {
    page: 'att-session',
    seasonId: 27,
    period: 'VACATION',
    targetId: 'base_27_eng',
    memberIds: [86],
    label: 'BASE: 병행 포기 감점',
    where: '엔지니어링, 전체 주차, 안서연',
  },
  {
    page: 'att-session',
    seasonId: 27,
    period: 'VACATION',
    targetId: 'base_27_analysis',
    memberIds: [97],
    label: 'BASE: 병행 불가항력(감점 없음)',
    where: '분석, 전체 주차, 최현우',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: '118',
    label: 'ADV: 출결 상태 종류',
    where: '추천 모델 평가, 방학 전체 주차',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: '118',
    week: 6,
    from: '2026-08-17',
    label: 'ADV: 제출하지 않고 끝난 주차',
    where: '추천 모델 평가, 6주차, 모두 무단결석(미제출)',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: '120',
    week: 4,
    needsActiveSeason: true,
    label: 'ADV: 승인 대기',
    where: '피처 스토어 구축, 4주차',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: '119',
    week: 4,
    needsActiveSeason: true,
    label: 'ADV: 지각 제출 승인 대기',
    where: '도시 데이터 지도, 4주차',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: '120',
    week: 5,
    label: 'ADV: 팀장 제출 승인 완료',
    where: '피처 스토어 구축, 5주차',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: '118',
    week: 5,
    memberIds: [36],
    label: 'ADV: 승인 뒤 정정한 출결',
    where: '추천 모델 평가, 5주차, 문유하의 정정 사유',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: 'TRACK:ENGINEERING',
    week: 2,
    label: 'ADV: 사진 없이 직접 입력',
    where: '엔지니어링 출석 현황, 2주차',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'VACATION',
    targetId: 'TRACK:VISUALIZATION',
    week: 2,
    label: 'ADV: 직접 입력 주차에 기록 없음',
    where: '시각화 출석 현황, 2주차, 모두 미정',
  },
  {
    page: 'att-adv',
    seasonId: 27,
    period: 'SEMESTER',
    targetId: '120',
    week: 12,
    label: 'ADV: 휴강 주차',
    where: '피처 스토어 구축, 12주차',
  },
  // ── 26-2 행사, 점수 집계 ──
  {
    page: 'att-events',
    seasonId: 27,
    targetId: 'evt_ex_newcomer',
    memberIds: [74],
    label: '행사: 신입 행사 결석(제명 대상)',
    where: '26-2 반기를 고르고 OT를 누르기, 강태양',
  },
  {
    page: 'att-events',
    seasonId: 27,
    targetId: 'evt_ex_conference',
    label: '행사: 컨퍼런스 외부 참석자',
    where: '26-2 반기를 고르고 BOAZ 24회 컨퍼런스를 누른 뒤 외부 참석자 고르기',
    from: '2026-10-03',
  },
  {
    page: 'att-events',
    seasonId: 27,
    targetId: 'evt_ex_general',
    memberIds: [47],
    label: '행사: ADV 이수 불가',
    where: '26-2 반기를 고르고 일반 행사 점수 집계를 누르기, 남소희',
  },
  {
    page: 'att-scores',
    seasonId: 27,
    period: 'SEMESTER',
    term: 'BASE',
    memberIds: [86],
    label: '점수: 병행 감점',
    where: '학기 탭, BASE, 안서연',
  },
  {
    page: 'att-scores',
    seasonId: 27,
    period: 'VACATION',
    term: 'ADV',
    memberIds: [33],
    label: '점수: ADV 감점',
    where: '방학 탭, ADV, 유하진',
  },
  // ── 26-1: 미이수와 감점이 많은 종료 반기 ──
  study(26, 'SEMESTER', '49', '미이수로 끝난 스터디', '학기, NLP 논문 구현, 전체 회차'),
  study(26, 'SEMESTER', '49', '제출하지 않고 끝난 회차', '학기, NLP 논문 구현, 9회차', { week: 9 }),
  study(26, 'SEMESTER', '49', '승인받지 못하고 끝난 지각 제출', '학기, NLP 논문 구현, 10회차', {
    week: 10,
  }),
  study(26, 'SEMESTER', '8', '기록 없이 끝난 스터디', '학기, 데이터 파이프라인 스터디'),
  study(
    26,
    'VACATION',
    '20',
    '계획 회차가 많은 방학 스터디',
    '방학, LLM 논문 읽기, 8회차 모두 승인',
  ),
  {
    page: 'att-session',
    seasonId: 26,
    period: 'VACATION',
    targetId: 'base_26_analysis',
    memberIds: [1095, 1078],
    label: 'BASE: 무단지각 누적과 결석',
    where: '분석, 전체 주차, 홍여름과 정마루',
  },
  {
    page: 'att-session',
    seasonId: 26,
    period: 'SEMESTER',
    targetId: 'base_26_analysis',
    memberIds: [1094],
    label: 'BASE: 병행 결석 초과 감점',
    where: '분석, 전체 주차, 양초롱',
  },
  {
    page: 'att-adv',
    seasonId: 26,
    period: 'VACATION',
    targetId: '115',
    week: 6,
    label: 'ADV: 제출하지 않고 끝난 주차',
    where: '수요 예측 모델, 6주차',
  },
  {
    page: 'att-events',
    seasonId: 26,
    targetId: 'evt_dev26_newcomer',
    memberIds: [1078],
    label: '행사: 신입 행사 결석(제명 대상)',
    where: '26-1 반기를 고르고 OT를 누르기, 정마루',
  },
  {
    page: 'att-scores',
    seasonId: 26,
    period: 'SEMESTER',
    term: 'BASE',
    memberIds: [1094, 1084],
    label: '점수: 병행 감점과 가점',
    where: '학기 탭, BASE, 양초롱과 신누리',
  },
  {
    page: 'att-scores',
    seasonId: 26,
    period: 'VACATION',
    term: 'BASE',
    memberIds: [1076, 1083, 1078],
    label: '점수: 총점 양수, 0, 음수',
    where: '방학 탭, BASE, 박다솜, 서하람, 정마루',
  },
  // ── 25-2: 대체로 잘 끝난 종료 반기 ──
  study(
    25,
    'SEMESTER',
    '47',
    '13회차로 끝난 스터디',
    '학기, 추천 시스템 심화, 모두 승인, 개근과 이수',
  ),
  study(25, 'SEMESTER', '48', '최소 회차로 끝난 스터디', '학기, MLOps 입문, 10회차 모두 승인'),
  study(25, 'VACATION', '46', '전원 개근', '방학, SQL 기초'),
  study(25, 'VACATION', '45', '제출하지 않고 끝난 멘멘 회차', '방학, 엔지니어링 부문 A조, 7회차', {
    week: 7,
  }),
  {
    page: 'att-study',
    seasonId: 25,
    period: 'VACATION',
    memberIds: [4, 5],
    label: '스터디: 방학 스터디 미참여',
    where: '방학, 총 점수 집계, 마준혁과 변소율',
  },
  {
    page: 'att-session',
    seasonId: 25,
    period: 'VACATION',
    targetId: 'base_25_eng',
    memberIds: [14],
    label: 'BASE: 병행 완료',
    where: '엔지니어링, 전체 주차, 최윤혁',
  },
  {
    page: 'att-adv',
    seasonId: 25,
    period: 'SEMESTER',
    targetId: '111',
    label: 'ADV: 모든 주차 제출 완료',
    where: '고객 이탈 예측, 학기 전체 주차',
  },
  {
    page: 'att-adv',
    seasonId: 25,
    period: 'VACATION',
    targetId: 'TRACK:ENGINEERING',
    week: 2,
    label: 'ADV: 사진 없이 직접 입력',
    where: '엔지니어링 출석 현황, 2주차',
  },
  {
    page: 'att-events',
    seasonId: 25,
    targetId: 'evt_dev25_conference',
    label: '행사: 끝난 컨퍼런스',
    where: '25-2 반기를 고르고 BOAZ 22회 컨퍼런스를 누르기',
  },
  {
    page: 'att-scores',
    seasonId: 25,
    period: 'SEMESTER',
    term: 'BASE',
    memberIds: [14],
    label: '점수: 병행 완료 가점',
    where: '학기 탭, BASE, 최윤혁',
  },
];

/** 고른 시나리오와 업무상 오늘에서 실제로 보이는 경우. 처리 단계가 있는 시나리오(새 반기 시작)는 26-2를 끝낸 뒤다. */
export function devCasesOf(scenario: DevScenario, today: string): DevCase[] {
  return DEV_CASES.filter(
    (item) =>
      (!item.scenarioId || item.scenarioId === scenario.id) &&
      (!item.from || today >= item.from) &&
      (!item.until || today <= item.until) &&
      !(item.needsActiveSeason && scenario.steps.length > 0),
  );
}

const CATEGORY = { 'att-session': 'SESSION', 'att-adv': 'ADV', 'att-study': 'STUDY' } as const;

/** 그 화면이 처음 열릴 때 읽는 저장값. 키와 값은 각 화면이 쓰는 그대로다. */
export function devCaseStorage(item: DevCase): [key: string, value: string, area: StorageArea][] {
  if (item.page === 'att-events') return [];
  if (item.page === 'att-scores')
    return [
      ['boaz_att_scores_cohort', String(item.seasonId), 'session'],
      ['boaz_att_scores_tab', item.period === 'SEMESTER' ? 'FINAL' : 'MID', 'session'],
      ['boaz_att_scores_term', item.term ?? 'BASE', 'session'],
    ];
  const category = CATEGORY[item.page];
  const period = item.period ?? 'VACATION';
  // ADV 화면은 반기를 ADV 기수로 고른다. BASE와 스터디 화면은 반기 id(BASE 기수)다.
  const cohort = category === 'ADV' ? SEASONS[item.seasonId].advTerm : item.seasonId;
  const storage: [key: string, value: string, area: StorageArea][] = [
    [`boaz_${category}_cohort`, String(cohort), 'local'],
    [`boaz_${category}_period`, period, 'session'],
    [`boaz_${category}_selected_team`, item.targetId ?? 'ALL', 'local'],
    [`boaz_${category}_week_${period.toLowerCase()}`, String(item.week ?? 0), 'local'],
  ];
  // 스터디 총 점수 집계는 마지막에 고른 보기(멘멘, 일반)를 기억하므로 전체로 되돌린다.
  return category === 'STUDY' && !item.targetId
    ? [...storage, ['boaz_study_score_view', 'ALL', 'session']]
    : storage;
}
