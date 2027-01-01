import assert from 'node:assert/strict';
import test from 'node:test';

import type { ClubMember } from '../src/entities/club-member/model/types';
import type { SemesterScheduleDto } from '../src/entities/cohort/model/dto';
import { rosterCandidates, withCheckedRange } from '../src/pages/system-semesters/model/roster';
import {
  calendarMarksOf,
  activityRowsOf,
  initialCalendarMonth,
} from '../src/pages/system-semesters/model/calendarMarks';
import {
  changedFieldsOf,
  commonWeeksOfForm,
  emptyScheduleForm,
  formFromSchedule,
  requestFromForm,
  firstErrorField,
  periodTextKey,
  scheduleFieldErrors,
  semesterNameError,
  shownFieldErrors,
  type ScheduleForm,
  weekDatesByActivity,
  displayWeekNoOf,
  voidWeekOptionsOf,
  weekRangeText,
  voidChangesOf,
  withVoidWeek,
  withStart,
  advStartNotice,
} from '../src/pages/system-semesters/model/scheduleForm';
import { commonWeeksOf } from '../src/entities/cohort/model/schedule';
import { monthDayOf } from '../src/shared/lib/date';

const VALID: ScheduleForm = {
  vacation: { startDate: '2027-01-01', endDate: '2027-02-28' },
  term: { startDate: '2027-03-02', endDate: '2027-06-30' },
  starts: {
    BASE: '2027-01-05',
    ADV: '',
    STUDY_VACATION: '',
    STUDY_TERM: '2027-03-09',
  },
  // 공통 4주차(2027-01-18~01-24). 방학 1주차는 2027-01-01이 든 주(2026-12-28~)다.
  voidWeekNos: [4],
};

test('입력한 일정을 기간·시작일 저장 요청으로 바꾸면 비운 시작일은 null이고 휴강은 담지 않는다', () => {
  const request = requestFromForm(VALID);

  assert.deepEqual(request.activityStarts, {
    BASE: '2027-01-05',
    ADV: null,
    STUDY_VACATION: null,
    STUDY_TERM: '2027-03-09',
  });
  assert.deepEqual(Object.keys(request).sort(), ['activityStarts', 'term', 'vacation']);
});

test('공통 주차는 방학·학기 기간을 월~일 주로 나눠 이어 세고, 기간 사이 빈 주는 주차가 아니다', () => {
  // 백엔드 명세 예시: 방학 7주 + 학기 15주 = 22주, 08-24~08-30은 주차가 없다.
  const weeks = commonWeeksOf(
    { startDate: '2026-07-06', endDate: '2026-08-23' },
    { startDate: '2026-08-31', endDate: '2026-12-13' },
  );

  assert.equal(weeks.length, 22);
  assert.deepEqual(weeks[0], {
    weekNo: 1,
    periodType: 'VACATION',
    startDate: '2026-07-06',
    endDate: '2026-07-12',
  });
  assert.deepEqual(weeks[7], {
    weekNo: 8,
    periodType: 'SEMESTER',
    startDate: '2026-08-31',
    endDate: '2026-09-06',
  });
  // 기간 시작일이 주 중간이면 그 주 월요일부터 센다(2027-01-01 금 → 2026-12-28 월).
  assert.equal(commonWeeksOfForm(VALID)[0].startDate, '2026-12-28');
  assert.deepEqual(
    commonWeeksOfForm(VALID)
      .filter((week) => week.isVoid)
      .map((week) => week.weekNo),
    [4],
  );
});

test('기간을 다 정하지 않았으면 공통 주차가 없다', () => {
  assert.deepEqual(commonWeeksOfForm(emptyScheduleForm()), []);
});

test('서버 일정을 입력 상태로 바꾸면 휴강 공통 주차 번호를 담는다', () => {
  const schedule: SemesterScheduleDto = {
    vacation: VALID.vacation,
    term: VALID.term,
    activityStarts: {
      BASE: '2027-01-05',
      ADV: null,
      STUDY_VACATION: null,
      STUDY_TERM: null,
    },
    weeks: commonWeeksOf(VALID.vacation, VALID.term).map((week) => ({
      ...week,
      isVoid: week.weekNo === 2 || week.weekNo === 12,
    })),
  };

  const form = formFromSchedule(schedule);

  assert.equal(form.starts.ADV, '');
  assert.deepEqual(form.voidWeekNos, [2, 12]);
});

/** 저장할 수 있는 일정: 기간은 월요일 시작·일요일 끝이고 4개 활동의 1주차 시작일이 모두 있다(백엔드 ATT-03). */
const VALID_INPUT: ScheduleForm = {
  vacation: { startDate: '2026-12-28', endDate: '2027-02-28' },
  term: { startDate: '2027-03-01', endDate: '2027-06-27' },
  starts: {
    BASE: '2027-01-04',
    ADV: '2027-01-04',
    STUDY_VACATION: '2027-01-04',
    STUDY_TERM: '2027-03-01',
  },
  voidWeekNos: [],
};

test('일정 입력 오류는 칸별로 나온다: 비운 기간, 뒤바뀐 날짜, 월~일이 아닌 기간, 겹침, 비운·기간 밖 시작일', () => {
  assert.deepEqual(scheduleFieldErrors(VALID_INPUT), {});
  assert.deepEqual(scheduleFieldErrors(emptyScheduleForm()), {
    vacation: '시작일과 종료일을 입력하세요',
    term: '시작일과 종료일을 입력하세요',
  });
  assert.deepEqual(
    scheduleFieldErrors({
      ...VALID_INPUT,
      term: { startDate: '2027-06-27', endDate: '2027-03-01' },
    }),
    { term: '종료일을 시작일 뒤로 정하세요' },
  );
  assert.deepEqual(
    scheduleFieldErrors({
      ...VALID_INPUT,
      vacation: { startDate: '2026-12-29', endDate: '2027-02-28' },
      term: { startDate: '2027-03-01', endDate: '2027-06-26' },
    }),
    { vacation: '시작일은 월요일로 정하세요', term: '종료일은 일요일로 정하세요' },
  );
  assert.deepEqual(
    scheduleFieldErrors({
      ...VALID_INPUT,
      vacation: { startDate: '2026-12-28', endDate: '2027-03-07' },
    }),
    { term: '학기 시작일을 방학 종료일 뒤로 정하세요' },
  );
  assert.deepEqual(
    scheduleFieldErrors({
      ...VALID_INPUT,
      starts: { ...VALID_INPUT.starts, ADV: '', STUDY_TERM: '2027-02-01' },
    }),
    {
      ADV: '1주차 시작일을 고르세요',
      STUDY_TERM: '학기 기간 안의 날짜를 고르세요',
    },
  );
});

test('날짜 칸 상태별 문구: 비면 기존 문구, 미완성·없는 날짜는 글자 이유, 올바르면 오류 없음', () => {
  const partial = '날짜를 끝까지 입력해 주세요.';
  const nonexistent = '존재하지 않는 날짜입니다.';
  const emptyTerm = { ...VALID_INPUT, term: { startDate: '', endDate: '' } };
  // 비었음(글자 오류 없음) → 기존 필수 문구
  assert.deepEqual(scheduleFieldErrors(emptyTerm), { term: '시작일과 종료일을 입력하세요' });
  // 미완성·없는 날짜 → 글자 이유
  assert.deepEqual(
    scheduleFieldErrors(emptyTerm, { [periodTextKey('term', 'startDate')]: partial }),
    { term: partial },
  );
  assert.deepEqual(
    scheduleFieldErrors(
      { ...emptyTerm, term: { startDate: '2027-03-01', endDate: '' } },
      { [periodTextKey('term', 'endDate')]: nonexistent },
    ),
    { term: nonexistent },
  );
  // 값이 채워지면(부모가 넣은 값 등) 남은 옛 글자 오류는 무시한다.
  assert.deepEqual(
    scheduleFieldErrors(VALID_INPUT, { [periodTextKey('term', 'startDate')]: partial }),
    {},
  );
  // 1주차 시작일 칸: 비었음 → 기존 문구, 미완성 → 글자 이유
  const noAdv = { ...VALID_INPUT, starts: { ...VALID_INPUT.starts, BASE: '' } };
  assert.deepEqual(scheduleFieldErrors(noAdv).BASE, '1주차 시작일을 고르세요');
  assert.deepEqual(scheduleFieldErrors(noAdv, { BASE: partial }).BASE, partial);
  assert.deepEqual(scheduleFieldErrors(VALID_INPUT, { BASE: partial }), {});
});

test('반기 이름 오류: 형식이 틀리면 형식 안내, 이미 있으면 중복 안내, 맞으면 없다', () => {
  assert.equal(semesterNameError('', []), '26-1 또는 26-2 형식으로 입력하세요');
  assert.equal(semesterNameError('26-3', []), '26-1 또는 26-2 형식으로 입력하세요');
  assert.equal(semesterNameError('26-2', ['26-2']), '이미 있는 반기 이름입니다');
  assert.equal(semesterNameError('27-1', ['26-2']), undefined);
});

test('칸 오류는 손댄 칸만 보이고, 버튼을 누른 뒤에는 모두 보인다', () => {
  const errors = {
    name: '26-1 또는 26-2 형식으로 입력하세요',
    vacation: '시작일과 종료일을 입력하세요',
  };

  assert.deepEqual(shownFieldErrors(errors, new Set(), false), {});
  assert.deepEqual(shownFieldErrors(errors, new Set(['vacation']), false), {
    vacation: '시작일과 종료일을 입력하세요',
  });
  assert.deepEqual(shownFieldErrors(errors, new Set(), true), errors);
});

test('첫 오류 칸은 화면 순서로 찾고, 오류가 없으면 null이다', () => {
  const order = ['name', 'vacation', 'term', 'BASE'] as const;

  assert.equal(firstErrorField({ term: 'x', name: 'y' }, order), 'name');
  assert.equal(firstErrorField({ BASE: 'x', term: 'y' }, order), 'term');
  assert.equal(firstErrorField({}, order), null);
});

test('주차 버튼 날짜는 MM-DD이고, 날짜 형식이 아니면 빈 문자열이다', () => {
  assert.equal(monthDayOf('2026-07-07'), '07-07');
  assert.equal(monthDayOf('2026/07/07'), '');
});

test('휴강 주차를 넣으면 번호순으로 들어가고 같은 주차를 다시 넣어도 하나이며, 빼면 빠진다', () => {
  const added = withVoidWeek(withVoidWeek(VALID, 2, true), 2, true);

  assert.deepEqual(added.voidWeekNos, [2, 4]);
  assert.deepEqual(withVoidWeek(added, 4, false).voidWeekNos, [2]);
  assert.equal(weekDatesByActivity(VALID).BASE[2], '2027-01-11');
});

const member = (id: number, term: number, status: ClubMember['status'], name = ''): ClubMember =>
  ({ id, name, term, track: 'ANALYSIS', status }) as ClubMember;

test('명단에 더할 후보: 탈동·이미 명단에 있는 사람은 빼고, 기수와 이름으로 거르며 큰 기수부터 이름순이다', () => {
  const members = [
    member(1, 25, 'ACTIVE', '나'),
    member(2, 27, 'ACTIVE', '가'),
    member(3, 25, 'WITHDRAWN', '다'),
    member(4, 25, 'ACTIVE', '가'),
    member(5, 27, 'ACTIVE', '라'),
  ];
  const ids = (list: ClubMember[]) => list.map((m) => m.id);

  assert.deepEqual(
    ids(rosterCandidates(members, new Set([5]), { term: 'ALL', query: '' })),
    [2, 4, 1],
  );
  assert.deepEqual(ids(rosterCandidates(members, new Set(), { term: 25, query: '' })), [4, 1]);
  assert.deepEqual(
    ids(rosterCandidates(members, new Set(), { term: 'ALL', query: ' 가 ' })),
    [2, 4],
  );
});

test('Shift로 고르면 마지막으로 누른 줄부터 지금 줄까지 지금 줄의 새 상태로 맞춘다', () => {
  const ids = [1, 2, 3, 4];

  assert.deepEqual([...withCheckedRange(new Set([1]), ids, 0, 2)].sort(), [1, 2, 3]);
  assert.deepEqual([...withCheckedRange(new Set([1, 2, 3]), ids, 2, 1)].sort(), [1]);
  assert.deepEqual([...withCheckedRange(new Set(), ids, null, 3)], [4]);
});

test('달력은 시작일이 든 주(월~일)를 1주차로 그 주의 BASE·ADV 트랙 요일과 스터디 월요일에 찍고, 휴강 주는 BASE·ADV만 건너뛴다', () => {
  const form: ScheduleForm = {
    ...emptyScheduleForm(),
    vacation: { startDate: '2026-07-06', endDate: '2026-08-30' },
    term: { startDate: '2026-08-31', endDate: '2026-12-13' },
    // 2026-07-07은 화요일, 2026-07-08은 수요일이다. 둘 다 07-06(월) 주가 1주차다(ATT-03).
    starts: {
      BASE: '2026-07-07',
      ADV: '2026-07-08',
      STUDY_VACATION: '2026-07-07',
      STUDY_TERM: '',
    },
    // 공통 3주차(7/20~7/26)를 휴강으로 둔다.
    voidWeekNos: [3],
  };

  const marks = calendarMarksOf(form);

  // 시작일이 화·수여도 그 주 월요일(7/6) 시각화 세션부터 1주차다. 다음 주로 밀리지 않는다.
  assert.deepEqual(marks['2026-07-06'], [
    { activity: 'BASE', weekNum: 1, isInvalid: false, track: 'VISUALIZATION' },
    { activity: 'ADV', weekNum: 1, isInvalid: false, track: 'VISUALIZATION' },
    { activity: 'STUDY_VACATION', weekNum: 1, isInvalid: false },
  ]);
  assert.deepEqual(marks['2026-07-08'], [
    { activity: 'BASE', weekNum: 1, isInvalid: false, track: 'ENGINEERING' },
    { activity: 'ADV', weekNum: 1, isInvalid: false, track: 'ENGINEERING' },
  ]);
  assert.equal(marks['2026-07-07'], undefined);
  // 휴강 주(7/20~7/26)에는 BASE·ADV를 찍지 않고 그다음 주가 3주차다(ATT-08).
  // 스터디는 휴강이 없어 그 주도 이어 센다(ATT-09, 운영 기준 2026-12-12).
  assert.deepEqual(marks['2026-07-20'], [
    { activity: 'STUDY_VACATION', weekNum: 3, isInvalid: false },
  ]);
  assert.equal(marks['2026-07-22'], undefined);
  assert.equal(marks['2026-07-27'].find((m) => m.activity === 'STUDY_VACATION')?.weekNum, 4);
  assert.equal(marks['2026-07-29'][0].weekNum, 3);
  // BASE는 22주에서 자르지 않고 반기 끝 주(12/7~12/13)까지 센다: 공통 23주에서 휴강 1주를 빼 22주차.
  assert.equal(marks['2026-09-02'][0].weekNum, 8);
  assert.equal(marks['2026-12-10'][0].weekNum, 22);
});

test('저장된 반기는 base_weekdays의 요일에 트랙 세션을 찍는다', () => {
  const marks = calendarMarksOf(
    {
      ...emptyScheduleForm(),
      vacation: { startDate: '2026-07-06', endDate: '2026-08-30' },
      term: { startDate: '2026-08-31', endDate: '2026-12-13' },
      starts: { BASE: '2026-07-06', ADV: '', STUDY_VACATION: '', STUDY_TERM: '' },
    },
    [
      { track: 'ANALYSIS', dayOfWeek: 'TUESDAY' },
      { track: 'ENGINEERING', dayOfWeek: 'TUESDAY' },
      { track: 'VISUALIZATION', dayOfWeek: 'FRIDAY' },
    ],
  );

  assert.deepEqual(
    marks['2026-07-07'].map(({ track }) => track),
    ['ANALYSIS', 'ENGINEERING'],
  );
  assert.equal(marks['2026-07-10'][0].track, 'VISUALIZATION');
  assert.equal(marks['2026-07-06'], undefined);
});

test('달력은 오늘이 활동 범위 안이면 이번 달, 아니면 첫 활동 달에서 시작하고 활동이 없으면 null이다', () => {
  const marks = calendarMarksOf({
    ...emptyScheduleForm(),
    starts: {
      BASE: '2026-07-07',
      ADV: '',
      STUDY_VACATION: '',
      STUDY_TERM: '',
    },
  });

  assert.equal(initialCalendarMonth(marks, '2026-08-10'), '2026-08');
  assert.equal(initialCalendarMonth(marks, '2027-01-07'), '2026-07');
  assert.equal(initialCalendarMonth({}, '2027-01-07'), null);
});

test('요약 표 행: 활동마다 첫·마지막 세션과 주차 범위이고, 시작일이 없는 활동은 빠진다', () => {
  const marks = calendarMarksOf({
    ...emptyScheduleForm(),
    // 2026-07-07은 화요일이다.
    starts: {
      BASE: '2026-07-07',
      ADV: '',
      STUDY_VACATION: '2026-07-07',
      STUDY_TERM: '',
    },
  });

  // 기간을 정하지 않으면 시작일이 든 주(7/6~)부터 미리 보는 주 수만큼이다.
  // BASE 1주차 첫 세션은 월요일(7/6), 22주차(11/30~12/6) 마지막 세션은 목요일(12/3)이다.
  // 방학 스터디는 회차마다 월요일: 7/6 ~ 8/17(7회).
  assert.deepEqual(activityRowsOf(marks), [
    { activity: 'BASE', firstWeek: 1, lastWeek: 22, first: '2026-07-06', last: '2026-12-03' },
    {
      activity: 'STUDY_VACATION',
      firstWeek: 1,
      lastWeek: 7,
      first: '2026-07-06',
      last: '2026-08-17',
    },
  ]);
});

test('요약 표 행에 기간을 주면 그 기간 안의 세션만 보고, 그 기간에 세션이 없는 활동은 빠진다', () => {
  const marks = calendarMarksOf({
    ...emptyScheduleForm(),
    starts: { BASE: '2026-07-07', ADV: '', STUDY_VACATION: '2026-07-07', STUDY_TERM: '' },
  });

  const rows = activityRowsOf(marks, { startDate: '2026-09-01', endDate: '2026-12-31' });

  assert.deepEqual(
    rows.map(({ activity, first, last }) => ({ activity, first, last })),
    [{ activity: 'BASE', first: '2026-09-02', last: '2026-12-03' }],
  );
});

test('방학은 7주, 학기는 10주보다 짧게 정할 수 없다(정확히 7주·10주는 된다)', () => {
  // 2027-01-04(월) ~ 2027-02-21(일)은 7주, 2027-03-01(월) ~ 2027-05-09(일)은 10주.
  const exact: ScheduleForm = {
    ...VALID_INPUT,
    vacation: { startDate: '2027-01-04', endDate: '2027-02-21' },
    term: { startDate: '2027-03-01', endDate: '2027-05-09' },
  };
  assert.deepEqual(scheduleFieldErrors(exact), {});
  assert.deepEqual(
    scheduleFieldErrors({
      ...exact,
      vacation: { startDate: '2027-01-04', endDate: '2027-02-14' },
      term: { startDate: '2027-03-01', endDate: '2027-05-02' },
    }),
    { vacation: '방학은 7주 이상으로 정하세요', term: '학기는 10주 이상으로 정하세요' },
  );
});

test('BASE·ADV는 반기 끝까지, 학기 스터디는 학기 끝까지, 방학 스터디는 학기 스터디 1주차 전 주까지 매주 월요일이 나온다', () => {
  const dates = weekDatesByActivity({
    ...VALID,
    starts: { ...VALID.starts, STUDY_VACATION: '2027-01-05' },
    voidWeekNos: [],
  });
  // 공통 주차는 방학 2026-12-28 주 ~ 02-22 주(9주), 학기 03-01 주 ~ 06-28 주(18주)로 27주. BASE 01-05(화)는 공통 2주차(01-04 주)라 26주다.
  assert.equal(dates.BASE[1], '2027-01-04');
  assert.equal(Object.keys(dates.BASE).length, 26);
  assert.equal(dates.BASE[26], '2027-06-28');
  // 방학 스터디 운영 기간은 학기 스터디 1주차(03-08 주) 전날까지다(ATT-26): 01-04 주 ~ 학기 1주차인 03-01 주 9주.
  // 학기 스터디 03-09(화): 03-08 주 ~ 06-28 주 17주.
  assert.equal(Object.keys(dates.STUDY_VACATION).length, 9);
  assert.equal(dates.STUDY_VACATION[9], '2027-03-01');
  assert.equal(Object.keys(dates.STUDY_TERM).length, 17);
  assert.equal(dates.STUDY_TERM[17], '2027-06-28');
});

test('휴강 공통 주차는 BASE·ADV만 번호 없이 건너뛰고(ATT-08), 스터디는 휴강 없이 이어 센다', () => {
  // 공통 4주차(2027-01-18~01-24)가 휴강이다.
  const dates = weekDatesByActivity({
    ...VALID,
    starts: { ...VALID.starts, STUDY_VACATION: '2027-01-05' },
  });

  assert.equal(dates.BASE[2], '2027-01-11');
  assert.equal(dates.BASE[3], '2027-01-25');
  assert.equal(Object.keys(dates.BASE).length, 25);
  assert.equal(dates.BASE[25], '2027-06-28');
  assert.equal(dates.STUDY_VACATION[3], '2027-01-18');
  assert.equal(Object.keys(dates.STUDY_VACATION).length, 9);
});

test('1주차 시작일이 방학과 학기 사이 쉬는 주면 입력 오류이고, 달력에는 찍지 않는다', () => {
  // 방학 ~02-21, 학기 03-08~. 03-02는 쉬는 주(03-01 주)다.
  const form: ScheduleForm = {
    ...VALID_INPUT,
    vacation: { startDate: '2026-12-28', endDate: '2027-02-21' },
    term: { startDate: '2027-03-08', endDate: '2027-06-27' },
    starts: { ...VALID_INPUT.starts, BASE: '2027-03-02', STUDY_TERM: '2027-03-08' },
  };

  assert.deepEqual(scheduleFieldErrors(form), { BASE: '방학이나 학기 주 안의 날짜를 고르세요' });
  assert.deepEqual(weekDatesByActivity(form).BASE, {});
});

test('휴강 주차 번호는 BASE·ADV 가운데 먼저 시작하는 활동의 1주차가 든 주를 1주차로 센다', () => {
  // 방학 07-01(수) 시작이라 공통 1주차는 06-29 주다. BASE 07-07은 공통 2주차라 그 주가 1주차가 된다.
  const form: ScheduleForm = {
    ...emptyScheduleForm(),
    vacation: { startDate: '2026-07-01', endDate: '2026-08-31' },
    term: { startDate: '2026-09-01', endDate: '2026-12-31' },
    starts: { BASE: '2026-07-07', ADV: '2026-07-08', STUDY_VACATION: '', STUDY_TERM: '' },
  };

  assert.equal(displayWeekNoOf(form, 2), 1);
  assert.equal(displayWeekNoOf(form, 13), 12);
  // BASE·ADV 1주차보다 앞선 공통 1주차는 휴강 목록에 나오지 않는다.
  assert.equal(displayWeekNoOf(form, 1), null);
  const options = voidWeekOptionsOf(form);
  assert.deepEqual(
    options
      .slice(0, 2)
      .map(({ weekNo, displayNo, startDate }) => ({ weekNo, displayNo, startDate })),
    [
      { weekNo: 2, displayNo: 1, startDate: '2026-07-06' },
      { weekNo: 3, displayNo: 2, startDate: '2026-07-13' },
    ],
  );
  // BASE·ADV 시작일이 없으면 공통 주차 번호를 그대로 쓴다.
  assert.equal(displayWeekNoOf({ ...form, starts: { ...form.starts, BASE: '', ADV: '' } }, 13), 13);
});

test('고른 휴강 주차는 이어진 주를 물결표로 묶고, 떨어진 주는 쉼표로 나눠 짧게 쓴다', () => {
  assert.equal(weekRangeText([]), '없음');
  assert.equal(weekRangeText([3]), '3주차');
  assert.equal(weekRangeText([4, 3]), '3, 4주차');
  assert.equal(weekRangeText([3, 7]), '3, 7주차');
  assert.equal(weekRangeText([3, 4, 5, 9]), '3, 4, 5, 9주차');
});

test('BASE·ADV 22주는 공통 주차로 세어 방학과 학기 사이 쉬는 주를 건너뛴다', () => {
  // 방학 7주(1/4~2/21), 쉬는 주(2/22~2/28), 학기 15주(3/1~6/13).
  const dates = weekDatesByActivity({
    ...emptyScheduleForm(),
    vacation: { startDate: '2027-01-04', endDate: '2027-02-21' },
    term: { startDate: '2027-03-01', endDate: '2027-06-13' },
    starts: { BASE: '2027-01-04', ADV: '2027-01-04', STUDY_VACATION: '', STUDY_TERM: '' },
  });

  assert.equal(dates.BASE[7], '2027-02-15');
  assert.equal(dates.BASE[8], '2027-03-01');
  assert.equal(Object.keys(dates.BASE).length, 22);
  assert.equal(dates.BASE[22], '2027-06-07');
});

test('공통 주차는 연도를 넘는 반기와 윤년 2월에도 7일씩 이어진다', () => {
  // 방학 2027-12-27 주 ~ 2028-02-13 주(7주), 학기 2028-02-21 주 ~ 2028-06-11 주(16주). 2028-02-29는 윤일이다.
  const weeks = commonWeeksOf(
    { startDate: '2027-12-27', endDate: '2028-02-13' },
    { startDate: '2028-02-21', endDate: '2028-06-11' },
  );

  assert.equal(weeks.length, 23);
  assert.deepEqual(
    weeks.slice(0, 2).map((week) => [week.startDate, week.endDate]),
    [
      ['2027-12-27', '2028-01-02'],
      ['2028-01-03', '2028-01-09'],
    ],
  );
  const leapWeek = weeks.find(
    (week) => week.startDate <= '2028-02-29' && '2028-02-29' <= week.endDate,
  );
  assert.deepEqual([leapWeek?.startDate, leapWeek?.endDate], ['2028-02-28', '2028-03-05']);
  for (let i = 1; i < weeks.length; i += 1) {
    const gap =
      (Date.parse(`${weeks[i].startDate}T00:00:00Z`) -
        Date.parse(`${weeks[i - 1].startDate}T00:00:00Z`)) /
      86_400_000;
    // 방학과 학기 사이 빈 주(2028-02-14 주) 한 곳만 14일이다.
    assert.equal(gap, weeks[i].startDate === '2028-02-21' ? 14 : 7);
  }
});

test('학기 주가 휴강이면 BASE는 건너뛰지만 학기 스터디는 그 주도 이어 센다', () => {
  // 학기 공통 주차 중 2027-03-15 주를 휴강으로 둔다. 학기 스터디는 03-08 주가 1주차다.
  const voidNo = commonWeeksOfForm(VALID).find((week) => week.startDate === '2027-03-15')!.weekNo;
  const dates = weekDatesByActivity({ ...VALID, voidWeekNos: [voidNo] });

  assert.deepEqual(
    [dates.STUDY_TERM[1], dates.STUDY_TERM[2], dates.STUDY_TERM[3]],
    ['2027-03-08', '2027-03-15', '2027-03-22'],
  );
  assert.equal(Object.values(dates.BASE).includes('2027-03-15'), false);
});

test('방학 스터디는 방학과 학기 사이 쉬는 주와 학기 1주차까지 이어진다', () => {
  // 방학 07-06~08-23, 쉬는 주 08-24 주, 학기 08-31~. 학기 스터디는 학기 2주차(09-07 주)에 시작한다.
  const dates = weekDatesByActivity({
    ...emptyScheduleForm(),
    vacation: { startDate: '2026-07-06', endDate: '2026-08-23' },
    term: { startDate: '2026-08-31', endDate: '2026-12-13' },
    starts: { BASE: '2026-07-06', ADV: '', STUDY_VACATION: '2026-07-13', STUDY_TERM: '2026-09-07' },
  });

  assert.deepEqual(Object.values(dates.STUDY_VACATION).slice(-3), [
    '2026-08-17',
    '2026-08-24',
    '2026-08-31',
  ]);
  assert.equal(dates.STUDY_TERM[1], '2026-09-07');
});

test('시작일: BASE·ADV는 처음 고를 때만 함께 채우고, 그 뒤에는 고른 칸만 바뀐다', () => {
  const empty = emptyScheduleForm().starts;
  const both = { ...empty, BASE: '2027-01-04', ADV: '2027-01-04' };
  assert.deepEqual(withStart(empty, 'BASE', '2027-01-04'), both);
  assert.deepEqual(withStart(empty, 'ADV', '2027-01-04'), both);
  assert.deepEqual(withStart(both, 'BASE', '2027-01-11'), { ...both, BASE: '2027-01-11' });
  assert.deepEqual(withStart(both, 'ADV', '2027-01-11'), { ...both, ADV: '2027-01-11' });
  // 날짜를 고치느라 한 칸을 비워도 다른 칸은 그대로다.
  assert.deepEqual(withStart(both, 'BASE', ''), { ...both, BASE: '' });
  assert.deepEqual(withStart(both, 'STUDY_TERM', '2027-03-03'), {
    ...both,
    STUDY_TERM: '2027-03-03',
  });
});

test('BASE와 ADV 시작일이 다르면 안내만 보이고 입력 오류는 아니다. ADV만 틀리면 ADV 칸 오류다', () => {
  const withAdv = (ADV: string): ScheduleForm => ({
    ...VALID_INPUT,
    starts: { ...VALID_INPUT.starts, ADV },
  });
  assert.equal(advStartNotice(VALID_INPUT), undefined);
  assert.equal(advStartNotice(withAdv('')), undefined);
  assert.equal(advStartNotice(withAdv('2027-01-11')), 'BASE와 ADV 시작일이 다릅니다');
  assert.deepEqual(scheduleFieldErrors(withAdv('2027-01-11')), {});
  assert.deepEqual(scheduleFieldErrors(withAdv('2027-07-05')), {
    ADV: '방학 시작일 ~ 학기 종료일 안의 날짜를 고르세요',
  });
});

test('휴강 목록을 바꾸면 달라진 주만 남긴다', () => {
  assert.deepEqual(
    [...voidChangesOf(['2027-01-04', '2027-01-11'], ['2027-01-11', '2027-01-18'])],
    [
      ['2027-01-04', false],
      ['2027-01-18', true],
    ],
  );
  assert.equal(voidChangesOf(['2027-01-04'], ['2027-01-04']).size, 0);
});

test('설정은 바꾼 칸만 남기고, null로 비운 칸도 바꾼 것으로 본다', () => {
  const saved = { name: '27-1', weekNo: 3 as number | null, weekdays: ['MONDAY'] };
  assert.deepEqual(changedFieldsOf(saved, { ...saved, name: '27-2' }), { name: '27-2' });
  assert.deepEqual(changedFieldsOf(saved, { ...saved, weekNo: null }), { weekNo: null });
  assert.deepEqual(changedFieldsOf(saved, { ...saved, weekdays: ['MONDAY'] }), {});
});
