/**
 * 리크루팅 관리 화면의 계산 함수. 화면 코드에서 떼어 내 테스트한다(tests/recruitmentView.test.ts).
 */
import type { QuestionChange } from '@/entities/recruitment/model/useQuestions';
import type { Question, QuestionCategory, Recruitment } from '@/entities/recruitment/model/types';
import { getTrackLabel, TRACKS } from '@/entities/track/model/track';

/**
 * 문항 분류 이름. 다른 화면(서류 평가 메뉴 등)과 같은 짧은 부문 이름(시각화, 엔지니어링)을 쓰고,
 * 공고 기수로 분석 부문 이름을 고른다(28기부터 AI, 27기 이전 분석. 공용 부문 설정 track.ts).
 */
export const categoryLabelOf = (category: QuestionCategory, term: number | null): string =>
  category === 'COMMON' ? '전체 공통' : getTrackLabel(category, term);

/** 문항 분류가 화면에 보이는 순서. 공통 다음은 공용 부문 순서(AI·분석 → 시각화 → 엔지니어링)를 따른다. */
export const CATEGORY_ORDER: readonly QuestionCategory[] = ['COMMON', ...TRACKS];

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

/**
 * 전형 일정 한 단계. 서버는 이 모양을 검사하지 않으므로, 공식 사이트(frontend entities/recruitment ScheduleStep)와
 * 백엔드 예시 데이터(data.sql)가 쓰는 모양에 맞춘다. 날짜는 'YYYY-MM-DD', 하루짜리 단계는 end가 없어도 된다.
 * 다른 곳에서 저장한 값은 end가 null·''이거나 날짜에 시각이 붙을 수 있어, 날짜를 비교할 때는 앞 10자리만 쓴다.
 */
export interface ScheduleStep {
  step: string;
  start: string;
  end?: string | null;
  sequence: number;
}

const isScheduleStep = (value: unknown): value is ScheduleStep => {
  if (typeof value !== 'object' || value === null) return false;
  const end: unknown = Reflect.get(value, 'end');
  return (
    typeof Reflect.get(value, 'step') === 'string' &&
    typeof Reflect.get(value, 'start') === 'string' &&
    (end === undefined || end === null || typeof end === 'string') &&
    typeof Reflect.get(value, 'sequence') === 'number'
  );
};

/**
 * 공고 등록 때 접수 기간으로 만드는 전형 단계 이름. 접수 기간 수정 때 이 이름으로 단계를 찾는다.
 * 전형 일정 편집(POST-06)에서 단계 이름 변경이나 삭제를 허용하면 식별 방식을 다시 정한다.
 */
export const DOCUMENT_STEP = '서류 모집';

/**
 * 접수 기간을 바꿀 때 전형 일정의 '서류 모집' 단계 날짜도 맞춘다. 서버가 schedule 배열을 통째로 교체하므로
 * 다른 단계와 화면이 모르는 항목은 그대로 두고, 없는 단계는 만들지 않는다. 원본은 바꾸지 않는다.
 */
export function syncDocumentStep(
  schedule: readonly unknown[],
  startDate: string,
  endDate: string,
): unknown[] {
  return schedule.map((item) =>
    isScheduleStep(item) && item.step === DOCUMENT_STEP
      ? { ...item, start: startDate, end: endDate }
      : item,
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

/**
 * 등록·수정 창에서 날짜를 받는 전형 단계. 공식 사이트 모집 일정 순서다. 서류 모집은 접수 기간으로 정하고,
 * 나머지는 시작일을 비우면 일정에서 뺀다.
 * shortcut: 단계 이름이 고정이다. REC-API-2에서 단계를 운영진이 정하기로 하면 단계 추가·삭제 입력으로 바꾼다.
 */
export const RECRUIT_STEPS = ['서류 합격 발표', '면접', '최종 합격 발표'] as const;
/** 합격 뒤 활동 일정. 백엔드는 모집 단계와 같은 schedule 배열에 이어서 저장한다. */
export const EVENT_STEPS = ['OT', '컨퍼런스'] as const;
export const EXTRA_STEPS = [...RECRUIT_STEPS, ...EVENT_STEPS] as const;
export type ExtraStep = (typeof EXTRA_STEPS)[number];
/** 날짜 하나만 받는 단계. 지금까지 이틀 이상 열린 적이 없다. 나머지(면접)는 기간으로 받는다. */
const SINGLE_DAY_STEPS: readonly ExtraStep[] = [
  '서류 합격 발표',
  '최종 합격 발표',
  'OT',
  '컨퍼런스',
];
export const isSingleDayStep = (name: ExtraStep): boolean => SINGLE_DAY_STEPS.includes(name);

/** 단계 하나의 입력값. 'YYYY-MM-DD' 또는 빈 문자열. 끝일이 비면 하루짜리 단계다. */
export interface StepDates {
  start: string;
  end: string;
}

const isExtraStep = (step: string): step is ExtraStep => EXTRA_STEPS.some((name) => name === step);

/** 저장된 일정에서 창에 채울 단계별 날짜. 없는 단계는 빈 칸이다. */
export function stepDatesOf(schedule: readonly unknown[]): Record<ExtraStep, StepDates> {
  const dates = Object.fromEntries(EXTRA_STEPS.map((name) => [name, { start: '', end: '' }]));
  for (const step of scheduleStepsOf(schedule)) {
    if (!isExtraStep(step.step)) continue;
    dates[step.step] = {
      start: step.start,
      // 하루짜리 단계는 종료일 칸이 없으므로 저장된 종료일을 버린다(다음 저장에서 end가 빠진다).
      end: step.end && step.end !== step.start && !isSingleDayStep(step.step) ? step.end : '',
    };
  }
  return dates as Record<ExtraStep, StepDates>;
}

/** 기간(시작일 ~ 종료일) 입력 오류. target은 빨간 테두리를 그릴 칸이다. */
export interface RangeError {
  message: string;
  target: 'start' | 'end' | 'both';
}

const DATE_EMPTY_ERROR = '날짜를 입력해 주세요.';

/** 기간의 두 칸. */
export type RangePart = 'start' | 'end';

/**
 * 기간 한 칸의 오류. 없으면 null. 문구는 target 칸 바로 아래(칸 너비 10rem)에 보이므로 짧게 쓴다.
 * 필수가 아닌 기간은 두 날짜를 모두 비울 수 있고, 종료일만 비우면 하루짜리로 저장한다.
 * 종료일이 시작일보다 앞서면 마지막으로 고친 칸(lastEdited)에 오류를 단다. 모르면 종료일에 단다.
 */
export function rangeError(
  start: string,
  end: string,
  isRequired: boolean,
  lastEdited: RangePart = 'end',
): RangeError | null {
  if (isRequired) {
    if (!start && !end) return { message: DATE_EMPTY_ERROR, target: 'both' };
    if (!end) return { message: DATE_EMPTY_ERROR, target: 'end' };
  }
  if (!start && (isRequired || end)) return { message: DATE_EMPTY_ERROR, target: 'start' };
  if (end && end < start) {
    return lastEdited === 'start'
      ? { message: '종료일 이전이어야 합니다.', target: 'start' }
      : { message: '시작일 이후여야 합니다.', target: 'end' };
  }
  return null;
}

/** 단계별 날짜 입력 오류. 오류 없는 단계는 키가 없다. lastEdited는 단계마다 마지막으로 고친 칸이다. */
export function stepDatesErrors(
  dates: Record<ExtraStep, StepDates>,
  lastEdited: Partial<Record<ExtraStep, RangePart>> = {},
): Partial<Record<ExtraStep, RangeError>> {
  const errors: Partial<Record<ExtraStep, RangeError>> = {};
  for (const name of EXTRA_STEPS) {
    const error = rangeError(dates[name].start, dates[name].end, false, lastEdited[name]);
    if (error) errors[name] = error;
  }
  return errors;
}

/**
 * 글자가 날짜로 맞지 않는 칸(document는 서류 모집 기간)과 그 이유 문구(끝까지 입력·없는 날짜, dateTextError).
 * 날짜 칸은 잘못 친 글자를 ''로 넘기므로 화면이 따로 들고 있다가 저장을 막는다.
 * 막지 않으면 그 단계가 빈 값으로 저장돼 일정에서 빠진다.
 */
export type InvalidDates = Partial<
  Record<'document' | ExtraStep, Partial<Record<RangePart, string>>>
>;

/**
 * 잘못 친 날짜 칸의 오류. 문구는 칸마다 이유가 달라 그 칸 이유를 쓴다.
 * 두 칸이 모두 틀렸고 이유가 같으면 두 칸 모두(both)에 달고, 다르면 시작일만 단다(종료일은 시작일을 고친 뒤 알린다).
 */
export function invalidDateErrors(
  invalidDates: InvalidDates,
): Partial<Record<'document' | ExtraStep, RangeError>> {
  const errors: Partial<Record<'document' | ExtraStep, RangeError>> = {};
  for (const [field, parts] of Object.entries(invalidDates) as [
    keyof InvalidDates,
    InvalidDates['document'],
  ][]) {
    if (!parts?.start && !parts?.end) continue;
    const message = parts.start ?? parts.end ?? '';
    const target = !parts.start ? 'end' : parts.end === parts.start ? 'both' : 'start';
    errors[field] = { message, target };
  }
  return errors;
}

/**
 * 저장할 전형 일정. 서버가 schedule을 통째로 교체하므로, 창이 모르는 단계와 모양이 다른 항목은
 * 기존 일정에서 그대로 뒤에 붙인다(창이 아는 단계 다음 순서 번호로).
 */
export function buildSchedule(
  original: readonly unknown[],
  startDate: string,
  endDate: string,
  dates: Record<ExtraStep, StepDates>,
  keepDocumentStep = false,
): unknown[] {
  // 접수 기간을 바꾸지 않았으면 저장된 서류 모집 단계를 그대로 둔다.
  // 그 단계 날짜가 접수 기간과 다르게 들어 있어도(백엔드 예시 데이터 27기) 다른 칸만 고친 저장이 몰래 바꾸지 않게 한다.
  const savedDocument = keepDocumentStep
    ? original.find(
        (item): item is ScheduleStep => isScheduleStep(item) && item.step === DOCUMENT_STEP,
      )
    : undefined;
  const known: ScheduleStep[] = [
    savedDocument
      ? { ...savedDocument, sequence: 1 }
      : { step: DOCUMENT_STEP, start: startDate, end: endDate, sequence: 1 },
    ...EXTRA_STEPS.filter((name) => dates[name].start).map((name) => {
      const { start, end } = dates[name];
      return { step: name, start, ...(end && end !== start ? { end } : {}), sequence: 0 };
    }),
  ].map((step, index) => ({ ...step, sequence: index + 1 }));
  const others = original.filter(
    (item) => !(isScheduleStep(item) && (item.step === DOCUMENT_STEP || isExtraStep(item.step))),
  );
  return [
    ...known,
    ...others.map((item, index) =>
      isScheduleStep(item) ? { ...item, sequence: known.length + index + 1 } : item,
    ),
  ];
}

/** 서버가 준 전형 일정 중 화면에 그릴 수 있는 항목만 골라 sequence 순서로 둔다(공식 사이트와 같은 순서). */
export function scheduleStepsOf(schedule: readonly unknown[]): ScheduleStep[] {
  return schedule.filter(isScheduleStep).sort((a, b) => a.sequence - b.sequence);
}

/** 모집 공고 카드 상태: 모집 예정, 모집 중, 모집 완료. */
export type RecruitmentStatus = 'UPCOMING' | 'ACTIVE' | 'DONE';

/**
 * 모집 공고 카드 상태. 백엔드 is_active와 같은 규칙이다(Recruitment.isActive):
 * 접수 시작 일시 전이면 모집 예정, 시작~마감 일시(양 끝 포함)면 모집 중, 그 뒤면 모집 완료.
 * 목록을 읽은 때의 is_active 값 대신 now로 다시 계산한다(화면을 열어 둔 채 마감이 지나도 바뀌게).
 * now는 KST 'YYYY-MM-DDTHH:mm:ss'이고, 서버 일시도 같은 형식이라 글자 비교가 시각 비교다.
 */
export function recruitmentStatusOf(
  recruitment: Pick<Recruitment, 'start_date' | 'end_date'>,
  now: string,
): RecruitmentStatus {
  if (now < recruitment.start_date) return 'UPCOMING';
  return now <= recruitment.end_date ? 'ACTIVE' : 'DONE';
}

/** 전형 단계가 오늘 기준으로 끝났는지(DONE), 진행 중인지(NOW), 남았는지(NEXT). */
export type StepPhase = 'DONE' | 'NOW' | 'NEXT';

/**
 * 전형 단계의 진행 상태. day는 KST 'YYYY-MM-DD'. 끝일이 없거나 비었으면 하루짜리 단계다.
 * 저장값에 시각이 붙어 있어도 날짜(앞 10자리)끼리 비교한다.
 */
export function stepPhaseOf(step: ScheduleStep, day: string): StepPhase {
  const start = step.start.slice(0, 10);
  const end = (step.end || step.start).slice(0, 10);
  if (end < day) return 'DONE';
  return start <= day ? 'NOW' : 'NEXT';
}

/** 같은 분류에서 가장 큰 순서 번호 다음 번호. 중간에 빈 번호가 있어도 겹치지 않는다. */
export function nextOrderNum(questions: readonly Question[], category: QuestionCategory): number {
  return (
    Math.max(0, ...questions.filter((q) => q.category === category).map((q) => q.order_num)) + 1
  );
}

/**
 * 같은 분류 안에서 문항을 toIndex 자리(분류 안 순서, 0부터)로 옮기는 수정 요청들.
 * 서버가 (공고, 분류, 순서 번호) 중복을 막고 순서 일괄 변경 API가 없어, 요청을 차례로 보내 번호를 비워 가며 옮긴다:
 * 옮길 문항을 맨 끝 번호로 빼고, 사이 문항을 한 칸씩 당기거나 밀고, 옮길 문항을 빈 자리에 넣는다(옮긴 칸 수 + 2개).
 * 중간에 실패하면 대상 문항이 맨 끝에 남을 수 있다(호출부가 목록을 다시 읽고 오류를 띄움).
 * 실제 API 연동 때 백엔드에 순서 일괄 변경 API(트랜잭션)를 요청해 바꾼다.
 */
export function reorderQuestionChanges(
  questions: readonly Question[],
  questionId: number,
  toIndex: number,
): QuestionChange[] {
  const target = questions.find((q) => q.question_id === questionId);
  if (!target) return [];
  const siblings = questions
    .filter((q) => q.category === target.category)
    .sort((a, b) => a.order_num - b.order_num);
  const from = siblings.indexOf(target);
  const to = Math.max(0, Math.min(toIndex, siblings.length - 1));
  if (from === to) return [];
  const changes: QuestionChange[] = [
    { questionId, request: { order_num: nextOrderNum(questions, target.category) } },
  ];
  // 비운 번호 쪽부터 한 칸씩 옮겨야 번호가 겹치지 않는다.
  if (to > from) {
    for (let i = from + 1; i <= to; i += 1) {
      changes.push({
        questionId: siblings[i].question_id,
        request: { order_num: siblings[i - 1].order_num },
      });
    }
  } else {
    for (let i = from - 1; i >= to; i -= 1) {
      changes.push({
        questionId: siblings[i].question_id,
        request: { order_num: siblings[i + 1].order_num },
      });
    }
  }
  changes.push({ questionId, request: { order_num: siblings[to].order_num } });
  return changes;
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

/**
 * 지원 시작 전에 채워야 하는데 빠진 항목 이름(운영진 준비 목록: 전체 일정, 홍보 책자, 부문별 지원서 문항).
 * 서버는 비어 있어도 저장을 받으므로 막지 않고 알리기만 한다. questions가 null이면(못 읽음) 문항은 따지지 않는다.
 */
export function missingBeforeOpenOf(
  recruitment: Pick<Recruitment, 'term' | 'schedule' | 'brochure_url'>,
  questions: readonly Question[] | null,
): string[] {
  const saved = new Set(scheduleStepsOf(recruitment.schedule).map((step) => step.step));
  const missingCategories = CATEGORY_ORDER.filter(
    (category) => !questions?.some((question) => question.category === category),
  );
  return [
    ...[DOCUMENT_STEP, ...EXTRA_STEPS]
      .filter((name) => !saved.has(name))
      .map((name) => `${name} 일정`),
    ...(recruitment.brochure_url ? [] : ['홍보 책자']),
    ...(questions === null || missingCategories.length === 0
      ? []
      : [
          `지원서 문항(${missingCategories.map((category) => (category === 'COMMON' ? '공통' : getTrackLabel(category, recruitment.term))).join('·')})`,
        ]),
  ];
}
