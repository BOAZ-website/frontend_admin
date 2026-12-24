/**
 * 시드가 DB를 만드는 실제 날짜(SQLite date('now'))를 기준으로 잡은 행을 개발용 기준 날짜(todayKst)로 옮긴다.
 * 개발 모드에서 기준 날짜를 바꿔도 "지금 모집 중" 같은 시드 상태가 그 날짜 기준으로 보이게 한다(#259).
 * 기본 시드(db/*-seed.sql)는 테스트가 읽으므로 고치지 않고, 개발 모드에서 시드로 새로 만들 때만 이 함수로 옮긴다.
 */
import type { Database } from 'sql.js';

import { execute, queryAll } from './createDatabase';

/** db/recruiting-seed.sql의 29기 공고(3번). 접수 시작이 DB를 만든 날의 10일 전이다. */
const RELATIVE_RECRUITMENT_ID = 3;
const RELATIVE_START_OFFSET_DAYS = -10;

const DAY_MS = 86_400_000;

function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** 문자열 앞 10자리(YYYY-MM-DD)만 days만큼 옮긴다. 시각 부분은 그대로 둔다. */
const shift = (value: string, days: number) =>
  `${addDays(value.slice(0, 10), days)}${value.slice(10)}`;

type ScheduleStep = { start: string; end: string } & Record<string, unknown>;

/**
 * 29기 공고의 접수 기간과 일정을 today 기준(접수 시작 = today + startOffsetDays, 기본 10일 전)으로 옮긴다.
 * 공고가 없으면 아무것도 하지 않는다.
 */
export function alignSeedDatesToToday(
  db: Database,
  today: string,
  startOffsetDays = RELATIVE_START_OFFSET_DAYS,
): void {
  const row = queryAll<{ start_date: string; end_date: string; schedule: string }>(
    db,
    'SELECT start_date, end_date, schedule FROM recruitment WHERE id = ?',
    [RELATIVE_RECRUITMENT_ID],
  )[0];
  if (!row) return;
  const days = daysBetween(row.start_date.slice(0, 10), addDays(today, startOffsetDays));
  if (days === 0) return;
  const steps = (JSON.parse(row.schedule) as ScheduleStep[]).map((step) => ({
    ...step,
    start: shift(step.start, days),
    end: shift(step.end, days),
  }));
  execute(db, 'UPDATE recruitment SET start_date = ?, end_date = ?, schedule = ? WHERE id = ?', [
    shift(row.start_date, days),
    shift(row.end_date, days),
    JSON.stringify(steps),
    RELATIVE_RECRUITMENT_ID,
  ]);
}
