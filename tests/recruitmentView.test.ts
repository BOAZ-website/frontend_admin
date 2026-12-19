import assert from 'node:assert/strict';
import test from 'node:test';

import type { Question } from '../src/entities/recruitment/model/types';
import {
  changedPeriod,
  fillMessageTemplate,
  reorderQuestionChanges,
  nextOrderNum,
  periodUpdateOf,
  scheduleStepsOf,
  stepDatesOf,
  missingBeforeOpenOf,
  EXTRA_STEPS,
  stepDatesErrors,
  invalidDateErrors,
  rangeError,
  buildSchedule,
  recruitmentStatusOf,
  stepPhaseOf,
  isSingleDayStep,
  syncDocumentStep,
  toDateTime,
} from '../src/pages/recruiting-manage/model/recruitmentView';
import { dateTextError, kstDateTime } from '../src/shared/lib/date';

test('날짜에 시작은 0시, 마감은 23시 59분 59초를 붙인다', () => {
  assert.equal(toDateTime('2026-12-01', 'start'), '2026-12-01T00:00:00');
  assert.equal(toDateTime('2026-12-20', 'end'), '2026-12-20T23:59:59');
});

test('전형 일정은 공식 사이트 모양(step·start·sequence, end는 없어도 됨)인 항목만 sequence 순서로 쓴다', () => {
  const steps = scheduleStepsOf([
    { step: '면접', start: '2026-12-27', sequence: 3 },
    { step: '서류 모집', start: '2026-12-01', end: '2026-12-20', sequence: 1 },
    { step: '옛 모양', startDate: '2026-12-01', endDate: '2026-12-20' },
    { step: '순서 없음', start: '2026-12-01' },
    'text',
    null,
  ]);

  assert.deepEqual(steps, [
    { step: '서류 모집', start: '2026-12-01', end: '2026-12-20', sequence: 1 },
    { step: '면접', start: '2026-12-27', sequence: 3 },
  ]);
});

const text = (
  question_id: number,
  category: Question['category'],
  order_num: number,
): Question => ({
  question_id,
  label: `문항${question_id}`,
  category,
  content: '질문',
  order_num,
  is_required: true,
  type: 'TEXT',
  limit_length: 500,
});

const questions = [
  text(1, 'COMMON', 1),
  text(2, 'COMMON', 2),
  text(3, 'COMMON', 5),
  text(4, 'ANALYSIS', 1),
];

test('새 문항의 순서 번호는 같은 분류에서 가장 큰 번호 다음이다', () => {
  assert.equal(nextOrderNum(questions, 'COMMON'), 6);
  assert.equal(nextOrderNum(questions, 'VISUALIZATION'), 1);
});

test('문항을 한 칸 옮기면 빈 번호를 거쳐 이웃 문항과 순서 번호를 바꾼다', () => {
  assert.deepEqual(reorderQuestionChanges(questions, 2, 2), [
    { questionId: 2, request: { order_num: 6 } },
    { questionId: 3, request: { order_num: 2 } },
    { questionId: 2, request: { order_num: 5 } },
  ]);
  assert.deepEqual(reorderQuestionChanges(questions, 2, 0), [
    { questionId: 2, request: { order_num: 6 } },
    { questionId: 1, request: { order_num: 2 } },
    { questionId: 2, request: { order_num: 1 } },
  ]);
});

test('제자리로 옮기면 요청이 없고, 다른 분류 문항과는 바꾸지 않는다', () => {
  assert.deepEqual(reorderQuestionChanges(questions, 1, 0), []);
  assert.deepEqual(reorderQuestionChanges(questions, 3, 2), []);
  assert.deepEqual(reorderQuestionChanges(questions, 4, 0), []);
});

test('문항을 여러 칸 옮기면 맨 끝 번호로 뺀 뒤 사이 문항을 한 칸씩 옮기고 빈 자리에 넣는다', () => {
  // 맨 앞(1번)을 맨 뒤로: 2번·3번 문항이 한 칸씩 당겨진다.
  assert.deepEqual(reorderQuestionChanges(questions, 1, 2), [
    { questionId: 1, request: { order_num: 6 } },
    { questionId: 2, request: { order_num: 1 } },
    { questionId: 3, request: { order_num: 2 } },
    { questionId: 1, request: { order_num: 5 } },
  ]);
  // 맨 뒤(5번)를 맨 앞으로: 2번·1번 문항이 한 칸씩 밀린다.
  assert.deepEqual(reorderQuestionChanges(questions, 3, 0), [
    { questionId: 3, request: { order_num: 6 } },
    { questionId: 2, request: { order_num: 5 } },
    { questionId: 1, request: { order_num: 2 } },
    { questionId: 3, request: { order_num: 1 } },
  ]);
  // 제자리면 요청이 없다.
  assert.deepEqual(reorderQuestionChanges(questions, 2, 1), []);
});

test('메시지 양식의 치환 변수는 모두 바뀌고, 값이 없는 변수는 그대로 남는다', () => {
  const message = fillMessageTemplate('{term}기 {term}기, {start_date}~{end_date} {name}', {
    term: '29',
    start_date: '2026-12-01',
    end_date: '2026-12-20',
  });

  assert.equal(message, '29기 29기, 2026-12-01~2026-12-20 {name}');
});

test('지금 시각은 실행 환경의 시간대와 관계없이 한국 시각으로 쓴다', () => {
  assert.equal(kstDateTime(new Date('2026-11-30T15:00:00Z')), '2026-12-01T00:00:00');
  assert.equal(kstDateTime(new Date('2026-12-01T14:59:59Z')), '2026-12-01T23:59:59');
});

test('공고 수정은 날짜를 바꾼 쪽의 일시만 보내, 그대로 둔 접수 시각을 덮어쓰지 않는다', () => {
  const original = { start_date: '2026-12-01T10:00:00', end_date: '2026-12-20T18:00:00' };

  assert.deepEqual(changedPeriod(original, '2026-12-01', '2026-12-20'), {});
  assert.deepEqual(changedPeriod(original, '2026-12-01', '2026-12-22'), {
    end_date: '2026-12-22T23:59:59',
  });
  assert.deepEqual(changedPeriod(original, '2026-12-02', '2026-12-20'), {
    start_date: '2026-12-02T00:00:00',
  });
});

test('접수 기간을 바꾸면 서류 모집 단계의 날짜만 바뀌고 그 항목의 다른 키는 남는다', () => {
  const schedule = [
    { step: '서류 모집', start: '2027-01-04', end: '2027-01-28', sequence: 1, note: 'a' },
  ];
  assert.deepEqual(syncDocumentStep(schedule, '2027-01-04', '2027-01-29'), [
    { step: '서류 모집', start: '2027-01-04', end: '2027-01-29', sequence: 1, note: 'a' },
  ]);
});

test('서류 모집이 아닌 단계와 모양이 다른 항목은 순서와 내용 그대로 보존한다', () => {
  const interview = { step: '면접', start: '2027-02-01', end: '2027-02-03', sequence: 3 };
  const odd = { title: '모양이 다른 항목' };
  const schedule = [
    odd,
    { step: '서류 모집', start: '2027-01-04', end: '2027-01-28', sequence: 1 },
    'text',
    interview,
  ];
  const result = syncDocumentStep(schedule, '2027-01-05', '2027-01-30');
  assert.equal(result[0], odd);
  assert.equal(result[2], 'text');
  assert.equal(result[3], interview);
  assert.deepEqual(result[1], {
    step: '서류 모집',
    start: '2027-01-05',
    end: '2027-01-30',
    sequence: 1,
  });
});

test('서류 모집 단계가 없으면 만들지 않고, 원본 배열과 항목은 바꾸지 않는다', () => {
  const interview = { step: '면접', start: '2027-02-01', end: '2027-02-03', sequence: 3 };
  assert.deepEqual(syncDocumentStep([interview], '2027-01-04', '2027-01-29'), [interview]);
  assert.deepEqual(syncDocumentStep([], '2027-01-04', '2027-01-29'), []);

  const original = [{ step: '서류 모집', start: '2027-01-04', end: '2027-01-28', sequence: 1 }];
  const result = syncDocumentStep(original, '2027-01-04', '2027-01-29');
  assert.notEqual(result, original);
  assert.equal(original[0].end, '2027-01-28');
});

test('공고 수정은 접수 기간이 바뀐 때만 서류 모집을 맞춘 전형 일정을 함께 보낸다', () => {
  const schedule = [
    { step: '서류 모집', start: '2027-01-04', end: '2027-01-28', sequence: 1 },
    { step: '면접', start: '2027-02-01', end: '2027-02-03', sequence: 3 },
  ];
  const original = { start_date: '2027-01-04T00:00:00', end_date: '2027-01-28T23:59:59', schedule };

  assert.deepEqual(periodUpdateOf(original, '2027-01-04', '2027-01-28'), {});
  assert.deepEqual(periodUpdateOf(original, '2027-01-04', '2027-01-29'), {
    start_date: '2027-01-04T00:00:00',
    end_date: '2027-01-29T23:59:59',
    schedule: [
      { step: '서류 모집', start: '2027-01-04', end: '2027-01-29', sequence: 1 },
      schedule[1],
    ],
  });
  assert.equal(
    Object.hasOwn(periodUpdateOf(undefined, '2027-01-04', '2027-01-29'), 'schedule'),
    false,
  );
});

test('저장된 일정에서 단계별 날짜를 채우고, 하루짜리 단계와 없는 단계의 끝일은 빈 칸이다', () => {
  const dates = stepDatesOf([
    { step: '서류 모집', start: '2027-01-04', end: '2027-01-28', sequence: 1 },
    { step: '면접', start: '2027-02-01', end: '2027-02-03', sequence: 3 },
    { step: 'OT', start: '2027-02-20', end: '2027-02-20', sequence: 5 },
    { step: '컨퍼런스', start: '2027-03-06', sequence: 6 },
  ]);
  assert.deepEqual(dates['면접'], { start: '2027-02-01', end: '2027-02-03' });
  assert.deepEqual(dates.OT, { start: '2027-02-20', end: '' });
  assert.deepEqual(dates['컨퍼런스'], { start: '2027-03-06', end: '' });
  assert.deepEqual(dates['서류 합격 발표'], { start: '', end: '' });
});

test('하루짜리 단계에 저장된 기간은 종료일을 버리고, 면접만 기간으로 남긴다', () => {
  const dates = stepDatesOf([
    { step: '면접', start: '2027-02-01', end: '2027-02-03', sequence: 3 },
    { step: 'OT', start: '2027-02-20', end: '2027-02-21', sequence: 5 },
  ]);
  assert.deepEqual(dates.OT, { start: '2027-02-20', end: '' });
  assert.deepEqual(dates['면접'], { start: '2027-02-01', end: '2027-02-03' });
  assert.equal(isSingleDayStep('서류 합격 발표'), true);
  assert.equal(isSingleDayStep('면접'), false);
});

test('단계 끝일이 시작일보다 빠르거나 시작일 없이 끝일만 있으면 그 단계에 오류를 단다', () => {
  const dates = stepDatesOf([]);
  assert.deepEqual(stepDatesErrors(dates), {});
  assert.deepEqual(
    stepDatesErrors({
      ...dates,
      OT: { start: '', end: '2027-02-20' },
      면접: { start: '2027-02-03', end: '2027-02-01' },
    }),
    {
      면접: { message: '시작일 이후여야 합니다.', target: 'end' },
      OT: { message: '날짜를 입력해 주세요.', target: 'start' },
    },
  );
});

test('필수 기간은 빈 칸을 각각 알리고, 두 칸이 모두 비면 한 문구로 알린다', () => {
  assert.equal(rangeError('2027-01-05', '2027-01-28', true), null);
  assert.equal(rangeError('2027-01-05', '2027-01-05', true), null);
  assert.equal(rangeError('', '', true)?.target, 'both');
  assert.deepEqual(rangeError('', '2027-01-28', true), {
    message: '날짜를 입력해 주세요.',
    target: 'start',
  });
  assert.deepEqual(rangeError('2027-01-05', '', true), {
    message: '날짜를 입력해 주세요.',
    target: 'end',
  });
  assert.equal(rangeError('2027-01-28', '2027-01-05', true)?.target, 'end');
});

test('종료일이 시작일보다 앞서면 마지막으로 고친 칸에 오류를 단다', () => {
  assert.deepEqual(rangeError('2027-01-28', '2027-01-05', true, 'start'), {
    message: '종료일 이전이어야 합니다.',
    target: 'start',
  });
  assert.deepEqual(rangeError('2027-01-28', '2027-01-05', true, 'end'), {
    message: '시작일 이후여야 합니다.',
    target: 'end',
  });
  const dates = stepDatesOf([]);
  assert.equal(
    stepDatesErrors(
      { ...dates, 면접: { start: '2027-02-05', end: '2027-02-02' } },
      { 면접: 'start' },
    ).면접?.target,
    'start',
  );
});

test('필수가 아닌 기간은 비우거나 종료일만 비워도 된다', () => {
  assert.equal(rangeError('', '', false), null);
  assert.equal(rangeError('2027-02-03', '', false), null);
  assert.equal(rangeError('', '2027-02-05', false)?.target, 'start');
});

test('전형 일정은 서류 모집과 날짜를 넣은 단계만 공식 순서로 번호를 매기고, 창이 모르는 항목은 뒤에 남긴다', () => {
  const dates = stepDatesOf([]);
  const odd = { title: '모양이 다른 항목' };
  const original = [
    { step: '서류 모집', start: '2027-01-01', end: '2027-01-02', sequence: 1 },
    { step: '면접', start: '2027-01-10', sequence: 2 },
    { step: '수료식', start: '2027-06-30', sequence: 3 },
    odd,
  ];
  const schedule = buildSchedule(original, '2027-01-04', '2027-01-28', {
    ...dates,
    OT: { start: '2027-02-20', end: '2027-02-20' },
    면접: { start: '2027-02-01', end: '2027-02-03' },
  });
  assert.deepEqual(schedule, [
    { step: '서류 모집', start: '2027-01-04', end: '2027-01-28', sequence: 1 },
    { step: '면접', start: '2027-02-01', end: '2027-02-03', sequence: 2 },
    { step: 'OT', start: '2027-02-20', sequence: 3 },
    { step: '수료식', start: '2027-06-30', sequence: 4 },
    odd,
  ]);
});

test('지원 전 준비 목록에서 빠진 일정·홍보 책자·부문 문항만 이름으로 알려 준다', () => {
  const full = {
    term: 29,
    brochure_url: 'https://example.com/b',
    schedule: ['서류 모집', ...EXTRA_STEPS].map((step, index) => ({
      step,
      start: '2027-01-04',
      sequence: index + 1,
    })),
  };
  const allCategories = [
    text(1, 'COMMON', 1),
    text(2, 'ANALYSIS', 1),
    text(3, 'ENGINEERING', 1),
    text(4, 'VISUALIZATION', 1),
  ];
  assert.deepEqual(missingBeforeOpenOf(full, allCategories), []);

  const partial = { ...full, brochure_url: undefined, schedule: full.schedule.slice(0, 2) };
  assert.deepEqual(
    missingBeforeOpenOf(partial, [text(1, 'COMMON', 1), text(3, 'ENGINEERING', 1)]),
    [
      '면접 일정',
      '최종 합격 발표 일정',
      'OT 일정',
      '컨퍼런스 일정',
      '홍보 책자',
      '지원서 문항(AI·시각화)',
    ],
  );
  // 문항을 못 읽었으면(null) 문항은 따지지 않는다.
  assert.deepEqual(missingBeforeOpenOf(full, null), []);
});

test('공고 상태는 백엔드 is_active와 같게 접수 시작 전이 예정, 시작~마감 일시(양 끝 포함)가 모집 중, 그 뒤가 완료다', () => {
  const recruitment = {
    start_date: '2026-08-01T00:00:00',
    end_date: '2026-08-25T23:59:59',
    schedule: [
      { step: '서류 모집', start: '2026-08-01', end: '2026-08-25', sequence: 1 },
      { step: '최종 합격 발표', start: '2026-09-04', sequence: 2 },
    ],
  };
  assert.equal(recruitmentStatusOf(recruitment, '2026-07-31T23:59:59'), 'UPCOMING');
  assert.equal(recruitmentStatusOf(recruitment, '2026-08-01T00:00:00'), 'ACTIVE');
  assert.equal(recruitmentStatusOf(recruitment, '2026-08-25T23:59:59'), 'ACTIVE');
  // 최종 합격 발표가 남아 있어도 접수가 끝났으면 모집 완료다(공식 사이트, 백엔드와 같다).
  assert.equal(recruitmentStatusOf(recruitment, '2026-08-26T00:00:00'), 'DONE');
  // 마감 시각이 23:59:59가 아니면 그 시각까지만 모집 중이다.
  const closesAt6 = { ...recruitment, end_date: '2026-08-25T18:00:00' };
  assert.equal(recruitmentStatusOf(closesAt6, '2026-08-25T18:00:00'), 'ACTIVE');
  assert.equal(recruitmentStatusOf(closesAt6, '2026-08-25T20:00:00'), 'DONE');
});

test('전형 단계 상태는 끝일이 없거나 비었으면 하루짜리로 보고, 시각이 붙어도 날짜끼리 비교한다', () => {
  const range = { step: '면접', start: '2026-01-14', end: '2026-01-17', sequence: 1 };
  assert.equal(stepPhaseOf(range, '2026-01-13'), 'NEXT');
  assert.equal(stepPhaseOf(range, '2026-01-14'), 'NOW');
  assert.equal(stepPhaseOf(range, '2026-01-17'), 'NOW');
  assert.equal(stepPhaseOf(range, '2026-01-18'), 'DONE');
  for (const end of [undefined, null, '']) {
    const oneDay = { step: '최종 합격 발표', start: '2026-12-25', end, sequence: 2 };
    assert.equal(stepPhaseOf(oneDay, '2026-12-20'), 'NEXT', String(end));
    assert.equal(stepPhaseOf(oneDay, '2026-12-25'), 'NOW', String(end));
    assert.equal(stepPhaseOf(oneDay, '2026-12-26'), 'DONE', String(end));
  }
  const timed = { step: '서류 합격 발표', start: '2026-01-09T10:00:00', sequence: 3 };
  assert.equal(stepPhaseOf(timed, '2026-01-09'), 'NOW');
  // end가 null인 단계도 일정에서 빠지지 않는다.
  assert.equal(
    scheduleStepsOf([{ step: 'OT', start: '2026-02-02', end: null, sequence: 1 }]).length,
    1,
  );
});

test('접수 기간을 그대로 두고 저장하면 저장된 서류 모집 단계 날짜를 바꾸지 않는다', () => {
  const original = [{ step: '서류 모집', start: '2026-05-01', end: '2026-06-30', sequence: 1 }];
  const kept = buildSchedule(original, '2026-06-01', '2026-06-30', stepDatesOf([]), true);
  assert.deepEqual(kept, original);
  const rebuilt = buildSchedule(original, '2026-06-01', '2026-06-30', stepDatesOf([]));
  assert.deepEqual(rebuilt, [
    { step: '서류 모집', start: '2026-06-01', end: '2026-06-30', sequence: 1 },
  ]);
});

test('잘못 친 날짜 칸은 그 칸 이유(미완성·없는 날짜)를 달고, 다시 맞게 고친 칸은 빼고, 두 칸 이유가 같을 때만 both로 단다', () => {
  const partial = '날짜를 끝까지 입력해 주세요.';
  const nonexistent = '존재하지 않는 날짜입니다.';
  assert.deepEqual(
    invalidDateErrors({
      document: { start: partial },
      OT: { start: nonexistent },
      면접: { start: partial, end: partial },
      컨퍼런스: { start: undefined },
    }),
    {
      document: { message: partial, target: 'start' },
      OT: { message: nonexistent, target: 'start' },
      면접: { message: partial, target: 'both' },
    },
  );
  // 이유가 다르면 시작일 이유만, 종료일만 틀리면 종료일 이유를 단다.
  assert.deepEqual(invalidDateErrors({ 면접: { start: partial, end: nonexistent } }), {
    면접: { message: partial, target: 'start' },
  });
  assert.deepEqual(invalidDateErrors({ document: { end: nonexistent } }), {
    document: { message: nonexistent, target: 'end' },
  });
  assert.deepEqual(invalidDateErrors({}), {});
});

test('날짜 칸 상태별 문구: 비면 필수 문구, 미완성·없는 날짜는 글자 이유, 올바르면 오류 없음', () => {
  // 비었음 → 필수 문구(rangeError). 글자 오류는 invalidDates에 없다.
  assert.deepEqual(rangeError('', '', true), { message: '날짜를 입력해 주세요.', target: 'both' });
  // 미완성·없는 날짜 → dateTextError 문구가 invalidDateErrors로 간다.
  const text = (value: string) => dateTextError(value) ?? undefined;
  assert.deepEqual(invalidDateErrors({ document: { start: text('2026-0') } }), {
    document: { message: '날짜를 끝까지 입력해 주세요.', target: 'start' },
  });
  assert.deepEqual(invalidDateErrors({ document: { start: text('2026-02-30') } }), {
    document: { message: '존재하지 않는 날짜입니다.', target: 'start' },
  });
  // 올바른 날짜 → 글자 오류 없음
  assert.deepEqual(invalidDateErrors({ document: { start: text('2026-02-28') } }), {});
});
