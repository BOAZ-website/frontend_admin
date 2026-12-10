/**
 * 리크루팅 관리 화면의 계산 함수. 화면 코드에서 떼어 내 테스트한다(tests/recruitmentView.test.ts).
 */
import type { QuestionChange } from '@/entities/recruitment/model/useQuestions';
import type { Question, QuestionCategory, Recruitment } from '@/entities/recruitment/model/types';
import { getTrackFullLabel } from '@/entities/track/model/track';

/** 문항 분류 이름. 공고 기수로 부문 이름을 고른다(28기부터 분석은 AI). */
export const categoryLabelOf = (category: QuestionCategory, term: number | null): string =>
  category === 'COMMON' ? '전체 공통' : getTrackFullLabel(category, term);

/** 문항 분류가 화면에 보이는 순서. */
export const CATEGORY_ORDER: readonly QuestionCategory[] = [
  'COMMON',
  'ANALYSIS',
  'ENGINEERING',
  'VISUALIZATION',
];

/** 모집 예정 · 모집 진행 중 · 모집 마감. API에 값이 없어 접수 기간으로 계산한다. */
export type RecruitmentStatus = 'UPCOMING' | 'ACTIVE' | 'CLOSED';

/** now는 한국 시각 'YYYY-MM-DDTHH:mm:ss'(shared/lib/date.ts의 kstDateTime). 같은 형식끼리라 문자열로 비교한다. */
export function recruitmentStatusOf(
  recruitment: Pick<Recruitment, 'start_date' | 'end_date'>,
  now: string,
): RecruitmentStatus {
  if (now < recruitment.start_date) return 'UPCOMING';
  return now <= recruitment.end_date ? 'ACTIVE' : 'CLOSED';
}

/** 날짜 입력값('YYYY-MM-DD')을 접수 시작(0시) 또는 마감(23시 59분 59초) 일시로 바꾼다. */
export function toDateTime(date: string, edge: 'start' | 'end'): string {
  return `${date}T${edge === 'start' ? '00:00:00' : '23:59:59'}`;
}

/**
 * 공고 수정 요청에 넣을 접수 일시. 날짜를 바꾸지 않은 쪽은 뺀다.
 * 화면은 날짜만 고치므로, 그대로 둔 날짜까지 보내면 0시·23시 59분이 아닌 기존 시각을 덮어쓴다.
 */
export function changedPeriod(
  original: Pick<Recruitment, 'start_date' | 'end_date'> | undefined,
  startDate: string,
  endDate: string,
): { start_date?: string; end_date?: string } {
  return {
    ...(original?.start_date.slice(0, 10) === startDate
      ? {}
      : { start_date: toDateTime(startDate, 'start') }),
    ...(original?.end_date.slice(0, 10) === endDate
      ? {}
      : { end_date: toDateTime(endDate, 'end') }),
  };
}

/** 전형 일정 한 단계. 서버는 이 모양을 검사하지 않으므로 화면이 정한 키 이름이다. */
export interface ScheduleStep {
  step: string;
  startDate: string;
  endDate: string;
}

const isScheduleStep = (value: unknown): value is ScheduleStep =>
  typeof value === 'object' &&
  value !== null &&
  ['step', 'startDate', 'endDate'].every((key) => typeof Reflect.get(value, key) === 'string');

/**
 * 공고 등록 때 접수 기간으로 만드는 전형 단계 이름. 접수 기간 수정 때 이 이름으로 단계를 찾는다.
 * 전형 일정 편집(POST-06)에서 단계 이름 변경이나 삭제를 허용하면 식별 방식을 다시 정한다.
 */
export const DOCUMENT_STEP = '서류 접수';

/**
 * 접수 기간을 바꿀 때 전형 일정의 '서류 접수' 단계 날짜도 맞춘다. 서버가 schedule 배열을 통째로 교체하므로
 * 다른 단계와 화면이 모르는 항목은 그대로 두고, 없는 단계는 만들지 않는다. 원본은 바꾸지 않는다.
 */
export function syncDocumentStep(
  schedule: readonly unknown[],
  startDate: string,
  endDate: string,
): unknown[] {
  return schedule.map((item) =>
    isScheduleStep(item) && item.step === DOCUMENT_STEP ? { ...item, startDate, endDate } : item,
  );
}

/**
 * 공고 수정 요청에 넣을 접수 기간과 전형 일정. 서버가 schedule을 통째로 교체하므로 접수 기간이 바뀐 때만
 * 기존 일정에 맞춰 넣는다. 기존 공고를 모르면(목록을 아직 못 읽음) schedule은 넣지 않는다.
 * 이때 바꾸지 않은 쪽 일시도 기존 값 그대로 함께 보낸다. 한쪽만 보내면, 그사이 다른 사람이 반대쪽을 바꿨을 때
 * 서버의 접수 기간과 보낸 서류 접수 일정이 어긋난다. 서버에 버전 검사가 없어 나중에 저장한 쪽이 남는다.
 */
export function periodUpdateOf(
  original: Pick<Recruitment, 'start_date' | 'end_date' | 'schedule'> | undefined,
  startDate: string,
  endDate: string,
): { start_date?: string; end_date?: string; schedule?: unknown[] } {
  const changed = changedPeriod(original, startDate, endDate);
  const periodChanged = changed.start_date !== undefined || changed.end_date !== undefined;
  if (!original || !periodChanged) return changed;
  return {
    start_date: changed.start_date ?? original.start_date,
    end_date: changed.end_date ?? original.end_date,
    schedule: syncDocumentStep(original.schedule, startDate, endDate),
  };
}

/** 서버가 준 전형 일정 중 화면에 그릴 수 있는 항목만 고른다. */
export function scheduleStepsOf(schedule: readonly unknown[]): ScheduleStep[] {
  return schedule.filter(isScheduleStep);
}

/** 같은 분류에서 가장 큰 순서 번호 다음 번호. 중간에 빈 번호가 있어도 겹치지 않는다. */
export function nextOrderNum(questions: readonly Question[], category: QuestionCategory): number {
  return (
    Math.max(0, ...questions.filter((q) => q.category === category).map((q) => q.order_num)) + 1
  );
}

/**
 * 문항을 같은 분류 안에서 한 칸 옮기는 수정 요청 목록. 옮길 수 없으면 빈 목록이다.
 * 서버가 같은 분류의 순서 번호 중복을 막으므로, 빈 번호로 먼저 옮긴 뒤 두 번호를 바꾼다(차례로 보내야 한다).
 */
export function moveQuestionChanges(
  questions: readonly Question[],
  questionId: number,
  direction: 'UP' | 'DOWN',
): QuestionChange[] {
  const target = questions.find((q) => q.question_id === questionId);
  if (!target) return [];
  const siblings = questions
    .filter((q) => q.category === target.category)
    .sort((a, b) => a.order_num - b.order_num);
  const neighbor = siblings[siblings.indexOf(target) + (direction === 'UP' ? -1 : 1)];
  if (!neighbor) return [];
  // 한계: 서버가 (공고, 분류, 순서 번호) 중복을 막고 교환 API가 없어 요청 3개로 나눈다.
  // 중간에 실패하면 대상 문항이 맨 끝에 남을 수 있다(호출부가 목록을 다시 읽고 오류를 띄움).
  // 실제 API 연동 때 백엔드에 순서 일괄 변경 API(트랜잭션)를 요청해 바꾼다.
  return [
    { questionId, request: { order_num: nextOrderNum(questions, target.category) } },
    { questionId: neighbor.question_id, request: { order_num: target.order_num } },
    { questionId, request: { order_num: neighbor.order_num } },
  ];
}

/** 양식의 {이름} 자리를 값으로 바꾼다. 값을 주지 않은 변수는 그대로 둔다. */
export function fillMessageTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? values[key] : match,
  );
}
