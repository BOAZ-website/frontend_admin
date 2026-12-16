import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calendarDaysOf,
  isoOfLocalDate,
  isWithinRange,
  localDateOfIso,
} from '../src/shared/lib/calendar';

test('달력은 그달 1일이 있는 주의 일요일부터 42칸이다', () => {
  const days = calendarDaysOf(2026, 10);

  assert.equal(days.length, 42);
  assert.equal(days[0], '2026-11-01');
  assert.equal(days[41], '2026-12-12');
  // 1일이 토요일인 달은 앞달 날짜로 시작한다.
  assert.equal(calendarDaysOf(2026, 7)[0], '2026-07-26');
});

test('날짜 문자열과 로컬 날짜는 서로 바꿔도 같은 값이다(윤년 포함)', () => {
  for (const iso of ['2028-02-29', '2026-12-31', '2027-01-01']) {
    assert.equal(isoOfLocalDate(localDateOfIso(iso)), iso);
  }
});

test('범위 검사는 비어 있는 쪽 제한을 두지 않고 경계 날짜를 포함한다', () => {
  assert.ok(isWithinRange('2027-01-01', '2027-01-01', '2027-06-30'));
  assert.ok(isWithinRange('2027-06-30', '2027-01-01', '2027-06-30'));
  assert.ok(!isWithinRange('2026-12-31', '2027-01-01'));
  assert.ok(isWithinRange('2030-01-01', undefined, undefined));
});

test('달력 첫 요일을 월요일로 주면 그달 1일이 있는 주의 월요일부터 42칸이다', () => {
  // 2026-07-01은 수요일이다.
  const days = calendarDaysOf(2026, 6, 1);

  assert.equal(days.length, 42);
  assert.equal(days[0], '2026-06-29');
  assert.equal(days[2], '2026-07-01');
});

test('달력 42칸은 연도가 바뀌는 달과 서머타임이 바뀌는 날에도 하루씩 이어진다', () => {
  // 서머타임이 있는 시간대에서도 하루를 건너뛰거나 두 번 세지 않는지 본다(2026-03-08, 2026-11-01이 뉴욕 서머타임 경계).
  const savedTz = process.env.TZ;
  try {
    for (const tz of ['Asia/Seoul', 'UTC', 'America/New_York']) {
      process.env.TZ = tz;
      for (const [year, month] of [
        [2026, 11],
        [2027, 0],
        [2026, 2],
        [2026, 10],
        [2028, 1],
      ]) {
        const days = calendarDaysOf(year, month, 1);
        for (let i = 1; i < days.length; i += 1) {
          const gap =
            (Date.parse(`${days[i]}T00:00:00Z`) - Date.parse(`${days[i - 1]}T00:00:00Z`)) /
            86_400_000;
          assert.equal(gap, 1, `${tz} ${year}-${month + 1}: ${days[i - 1]} → ${days[i]}`);
        }
      }
    }
    process.env.TZ = 'America/New_York';
    // 2026-12월 달력은 11-30(월)부터 2027-01-10(일)까지, 2028-02월은 윤일 29일을 담는다.
    assert.equal(calendarDaysOf(2026, 11, 1)[0], '2026-11-30');
    assert.equal(calendarDaysOf(2026, 11, 1)[41], '2027-01-10');
    assert.ok(calendarDaysOf(2028, 1, 1).includes('2028-02-29'));
  } finally {
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
  }
});
