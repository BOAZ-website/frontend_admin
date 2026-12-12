/**
 * 반기를 새로 만들 때마다 달력이 서버 주차와 같게 그려지는지 여러 해·반기·휴강·요일로 검사한다.
 * 화면과 같은 길: 반기 확정(ATT-03) → 상세(ATT-02)·주차(ATT-08) → formFromSchedule → calendarMarksOf → activityRowsOf.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { getHolidayPreset } from '@hyunbinseo/holidays-kr';
import initSqlJs from 'sql.js';

import type { SemesterActivity } from '../src/entities/cohort/model/dto';
import type {
  CreateSeasonRequest,
  CreateSeasonResult,
  DayOfWeekValue,
  SeasonDetail,
  SeasonWeek,
} from '../src/entities/cohort/model/seasonDto';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';
import { addDaysIso, calendarDaysOf, localDateOfIso } from '../src/shared/lib/calendar';
import {
  activityRowsOf,
  calendarMarksOf,
  initialCalendarMonth,
} from '../src/pages/system-semesters/model/calendarMarks';
import {
  commonWeeksOfForm,
  formFromSchedule,
} from '../src/pages/system-semesters/model/scheduleForm';

const read = (file: string) => readFileSync(new URL(`../db/${file}`, import.meta.url), 'utf8');
const BASE = '/api/v1/admin/attendance';
const KEY_OF: Record<SemesterActivity, keyof SeasonWeek['activity_week_nos']> = {
  BASE: 'base',
  ADV: 'adv',
  STUDY_VACATION: 'vacation_study',
  STUDY_TERM: 'semester_study',
};
const WEEKDAY_OF: Record<DayOfWeekValue, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};
const WEEKDAY_SETS: readonly DayOfWeekValue[][] = [
  ['MONDAY', 'WEDNESDAY', 'THURSDAY'],
  ['FRIDAY', 'SATURDAY', 'SUNDAY'],
  ['TUESDAY', 'TUESDAY', 'SUNDAY'],
];

/** 그 날짜가 든 주의 월요일. */
const mondayOf = (iso: string) => addDaysIso(iso, -((localDateOfIso(iso).getDay() + 6) % 7));

/** 한 반기 확정 요청. 해·반기·길이·시작 주·휴강·요일을 case 번호로 바꿔 가며 만든다. */
function requestOf(year: number, half: 'H1' | 'H2', n: number): CreateSeasonRequest {
  const vacationStart =
    half === 'H1'
      ? mondayOf(`${year - 1}-12-${20 + (n % 7)}`)
      : mondayOf(`${year}-06-${22 + (n % 6)}`);
  const vacationWeeks = 8 + (n % 3);
  const vacationEnd = addDaysIso(vacationStart, vacationWeeks * 7 - 1);
  // 방학과 학기 사이에 쉬는 주를 0~2주 둔다(ATT-03).
  const termStart = addDaysIso(vacationEnd, 1 + (n % 3) * 7);
  const termWeeks = 15 + (n % 3);
  const termEnd = addDaysIso(termStart, termWeeks * 7 - 1);
  const allWeeks = vacationWeeks + termWeeks;
  // 학기 주에서 0~4주를 휴강으로 둔다(공통 주차 번호는 쉬는 주를 세지 않는다).
  const voidCount = n % 5;
  const voidWeekNos = Array.from({ length: voidCount }, (_, i) => vacationWeeks + 3 + i * 3).filter(
    (no) => no <= allWeeks,
  );
  const days = WEEKDAY_SETS[n % WEEKDAY_SETS.length];
  return {
    name: `${String(year).slice(2)}-${half === 'H1' ? 1 : 2}`,
    half,
    base_term: 28,
    adv_term: 27,
    score_rule_set_id: 1,
    periods: [
      { period_type: 'VACATION', start_date: vacationStart, end_date: vacationEnd },
      { period_type: 'SEMESTER', start_date: termStart, end_date: termEnd },
    ],
    // BASE는 방학 첫 주 또는 둘째 주 중간 날짜, ADV는 방학 첫 주, 스터디는 각 기간 첫 주.
    base_start_on: addDaysIso(vacationStart, (n % 2) * 7 + (n % 5)),
    adv_start_on: vacationStart,
    vacation_study_start_on: addDaysIso(vacationStart, n % 7),
    semester_study_start_on: termStart,
    void_week_nos: voidWeekNos,
    base_weekdays: (['VISUALIZATION', 'ENGINEERING', 'ANALYSIS'] as const).map((track, i) => ({
      track,
      day_of_week: days[i],
    })),
  };
}

async function setup() {
  const SQL = await initSqlJs();
  const db = createDatabase(
    SQL,
    `${read('schema.sql')}\n${read('event-schema.sql')}`,
    `${read('seed.sql')}\n${read('event-seed.sql')}`,
  );
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  router.dispatch(db, 'PUT', '/api/v1/mock/admin-session', { accountId: 1 });
  const data = <T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown) =>
    (router.dispatch(db, method, path, body) as { data: T }).data;
  return { data };
}

/** 화면(useSeasonSchedule·seasonApi)이 하는 것과 같게 상세·주차를 달력 입력으로 바꾼다. */
function formOf(detail: SeasonDetail, weeks: SeasonWeek[]) {
  const rangeOf = (type: 'VACATION' | 'SEMESTER') => {
    const period = detail.periods.find((item) => item.period_type === type);
    return period ? { startDate: period.start_date, endDate: period.end_date } : null;
  };
  return formFromSchedule({
    vacation: rangeOf('VACATION'),
    term: rangeOf('SEMESTER'),
    activityStarts: {
      BASE: detail.base_start_on,
      ADV: detail.adv_start_on,
      STUDY_VACATION: detail.vacation_study_start_on,
      STUDY_TERM: detail.semester_study_start_on,
    },
    weeks: weeks.map((week) => ({
      weekNo: week.week_no,
      periodType: week.period_type,
      startDate: week.start_date,
      endDate: week.end_date,
      isVoid: week.is_void,
    })),
  });
}

/** 스터디 주차가 서버와 다른 곳. 스터디는 휴강이 없으므로 달력과 서버 모두 휴강 주도 센다(운영 결정 2026-12-12). */
const studyMismatches: string[] = [];

test('2027~2034년 상·하반기를 만들 때마다 달력 표시가 서버 주차·활동 주차와 같다', async () => {
  const { data } = await setup();
  let checked = 0;
  for (let year = 2027; year <= 2034; year += 1) {
    for (const half of ['H1', 'H2'] as const) {
      const n = (year - 2027) * 2 + (half === 'H1' ? 0 : 1);
      const request = requestOf(year, half, n);
      const label = `${request.name} (case ${n})`;
      const { id } = data<CreateSeasonResult>('POST', `${BASE}/seasons`, request);
      const detail = data<SeasonDetail>('GET', `${BASE}/seasons/${id}`);
      const weeks = data<SeasonWeek[]>('GET', `${BASE}/seasons/${id}/weeks`);
      const baseWeekdays = detail.base_weekdays.map((w) => ({
        track: w.track,
        dayOfWeek: w.day_of_week,
      }));
      const form = formOf(detail, weeks);

      // 1) 달력이 스스로 계산한 공통 주차가 서버 주차와 같다.
      assert.deepEqual(
        commonWeeksOfForm(form).map((w) => [w.weekNo, w.startDate, w.endDate, w.isVoid]),
        weeks.map((w) => [w.week_no, w.start_date, w.end_date, w.is_void]),
        label,
      );
      assert.equal(weeks.filter((w) => w.is_void).length, request.void_week_nos?.length, label);

      // 2) 달력 표시의 활동 주차 번호가 서버의 activity_week_nos와 같다. 휴강 주에는 BASE·ADV가 없다.
      const marks = calendarMarksOf(form, baseWeekdays);
      for (const week of weeks) {
        for (const activity of Object.keys(KEY_OF) as SemesterActivity[]) {
          const expected = week.activity_week_nos[KEY_OF[activity]];
          const isTrack = activity === 'BASE' || activity === 'ADV';
          const inWeek = Object.entries(marks)
            .filter(([date]) => week.start_date <= date && date <= week.end_date)
            .flatMap(([date, list]) =>
              list.filter((m) => m.activity === activity).map((m) => ({ date, ...m })),
            );
          if (!isTrack) {
            const shown = inWeek[0]?.weekNum ?? null;
            if (shown !== expected)
              studyMismatches.push(
                `${label} ${week.week_no}주 ${activity}: 달력 ${shown}, 서버 ${expected}`,
              );
            continue;
          }
          if (expected === null) {
            assert.deepEqual(
              inWeek,
              [],
              `${label} ${week.week_no}주 ${activity}는 표시가 없어야 함`,
            );
            continue;
          }
          // 같은 요일 트랙이 둘이면 그날 표시가 둘이라 날짜 수가 아니라 표시 수(3)를 센다.
          assert.equal(inWeek.length, 3, `${label} ${week.week_no}주 ${activity}`);
          for (const mark of inWeek) {
            assert.equal(mark.weekNum, expected, `${label} ${mark.date} ${activity}`);
            assert.equal(mark.isInvalid, false, `${label} ${mark.date} ${activity}`);
            const day = baseWeekdays.find((d) => d.track === mark.track)?.dayOfWeek;
            const weekday = localDateOfIso(mark.date).getDay();
            assert.ok(day && WEEKDAY_OF[day] === weekday, `${label} ${mark.date} ${mark.track}`);
          }
        }
      }

      // 3) 활동 목록의 주 수가 서버 마지막 활동 주차와 같다.
      for (const row of activityRowsOf(marks)) {
        if (row.activity !== 'BASE' && row.activity !== 'ADV') continue;
        const last = Math.max(...weeks.map((w) => w.activity_week_nos[KEY_OF[row.activity]] ?? 0));
        assert.equal(row.firstWeek, 1, `${label} ${row.activity}`);
        assert.equal(row.lastWeek - row.firstWeek + 1, last, `${label} ${row.activity}`);
      }

      // 4) 반기에 걸친 달마다 달력 42칸이 월요일부터 하루씩 이어진다. 처음 열 달은 반기 안이다.
      const first = weeks[0].start_date;
      const last = weeks[weeks.length - 1].end_date;
      for (let month = first.slice(0, 7); month <= last.slice(0, 7);) {
        const [y, m] = month.split('-').map(Number);
        const days = calendarDaysOf(y, m - 1, 1);
        assert.equal(days.length, 42, `${label} ${month}`);
        assert.equal(localDateOfIso(days[0]).getDay(), 1, `${label} ${month}`);
        days
          .slice(1)
          .forEach((day, i) => assert.equal(day, addDaysIso(days[i], 1), `${label} ${day}`));
        assert.ok(days.includes(`${month}-01`), `${label} ${month}`);
        month = addDaysIso(`${month}-28`, 7).slice(0, 7);
      }
      const opened = initialCalendarMonth(marks, '2026-12-12');
      assert.ok(opened && opened >= first.slice(0, 7) && opened <= last.slice(0, 7), label);

      data('DELETE', `${BASE}/seasons/${id}`);
      checked += 1;
    }
  }
  assert.equal(checked, 16);
});

test('스터디 주차도 서버와 같다: 스터디는 휴강이 없어 휴강 주에도 번호가 이어진다(운영 결정 2026-12-12)', () => {
  assert.deepEqual(studyMismatches, []);
});

test('공휴일은 라이브러리에 있는 해(2018~2027)만 이름을 받고, 없는 해는 RangeError라 달력이 공휴일 없이 보인다', async () => {
  assert.deepEqual((await getHolidayPreset('2026'))['2026-09-25'], ['추석']);
  assert.ok(Object.keys(await getHolidayPreset('2027')).length > 0);
  // SemesterCalendar는 이 오류를 잡아 빈 목록으로 쓴다(.catch(() => ({}))).
  await assert.rejects(getHolidayPreset('2028'), RangeError);
});
